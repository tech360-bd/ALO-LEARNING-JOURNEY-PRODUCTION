/** Manual and scheduled post dispatch share the same atomic content lease. */
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { getSessionContext, unauthorized, badRequest, notFound, ok } from '@/lib/v1-middleware';
import { isPostizConfigured, publishPost } from '@/lib/postiz-adapter';
import { emitEvent } from '@/lib/events';
import { claimContentForPublish, finalizeClaim, markClaimSending, parsePublishMetadata } from '@/lib/social-publish-claims';
import { hasNativeAdapter, publishNatively } from '@/lib/social/native-publisher';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();

  const body = await request.json().catch(() => null);
  if (!body || !body.contentId) return badRequest('contentId is required');
  if (!Array.isArray(body.platforms) || body.platforms.length === 0) {
    return badRequest('platforms array is required (e.g. ["facebook", "instagram"])');
  }

  const content = await db.content.findFirst({ where: { id: body.contentId, companyId: ctx.companyId } });
  if (!content) return notFound('content not found');

  // Decide the transport BEFORE taking a lease. A request that cannot be sent
  // must not consume the content's publish lease.
  //
  // Postiz is the fan-out transport when configured. Otherwise a single-platform
  // request is served by the native per-platform adapter through the tenant's
  // verified connection — but only for platforms that actually have one.
  const platforms: string[] = body.platforms.filter((p: unknown): p is string => typeof p === 'string');
  const postizReady = isPostizConfigured();
  const nativeEligible = !postizReady && platforms.length === 1 && hasNativeAdapter(platforms[0]);

  if (!postizReady && !nativeEligible) {
    if (platforms.length > 1 && platforms.some(hasNativeAdapter)) {
      // Native publishing is one platform per attempt; a fan-out needs Postiz.
      return Response.json(
        {
          ok: false,
          error: 'fanout_requires_postiz',
          contentId: content.id,
          retryAllowed: true,
          warning:
            'Native publishing sends to one platform per attempt. Publishing to several platforms at once requires Postiz to be configured.',
        },
        { status: 400 },
      );
    }
    // Persist a local schedule without implying a provider request was made.
    await db.content.update({
      where: { id: content.id },
      data: { status: 'scheduled', scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : new Date() },
    });
    return ok({
      contentId: content.id,
      status: 'scheduled_local',
      providerStatus: 'not_configured',
      published: false,
      warning:
        'Saved locally only. No external provider was contacted. Configure Postiz for multi-platform fan-out, or connect an account for a platform that has a native adapter (facebook, instagram, youtube, tiktok).',
    });
  }

  const claimed = await claimContentForPublish(db, content, new Date(), undefined, ['draft', 'scheduled']);
  if (claimed.kind === 'unknown') {
    return Response.json({ ok: false, error: 'publish_outcome_unknown', contentId: content.id, retryAllowed: false }, { status: 202 });
  }
  if (claimed.kind !== 'claimed') {
    return Response.json({ ok: false, error: 'content_publish_busy', contentId: content.id }, { status: 409 });
  }
  const sending = await markClaimSending(db, claimed.claim);
  if (!sending?.sendingEngagement) return Response.json({ ok: false, error: 'content_publish_busy', contentId: content.id }, { status: 409 });

  // Transport dispatch. Both transports are normalised to one shape so the
  // outcome handling below cannot diverge between them.
  let result: {
    outcome: 'accepted' | 'rejected' | 'unknown';
    postizPostId?: string;
    platformPostIds?: Array<{ platform: string; id: string | null; status: string }>;
    httpStatus: number;
    error?: string;
    providerName: string;
    transport: 'postiz' | 'native';
    operatorNote?: string;
  };

  if (nativeEligible) {
    const native = await publishNatively({
      companyId: ctx.companyId,
      platform: platforms[0],
      contentId: content.id,
      title: content.title,
      body: content.body || content.title,
      mediaUrl: body.mediaUrl ?? content.mediaUrl ?? null,
      filePath: body.filePath ?? null,
      privacy: body.privacy,
    });
    result =
      native.outcome === 'unsupported'
        ? {
            // Nothing left the server. Treat as a rejection the operator can fix
            // (connect/verify/select), never as a publication.
            outcome: 'rejected',
            httpStatus: 400,
            error: `${native.reason ?? 'unsupported'}: ${native.error ?? 'native publishing is not available for this request'}`,
            providerName: native.providerName,
            transport: 'native',
          }
        : {
            outcome: native.outcome,
            postizPostId: native.providerPostId,
            platformPostIds: native.providerPostId
              ? [{ platform: platforms[0], id: native.providerPostId, status: native.outcome }]
              : undefined,
            httpStatus: native.httpStatus,
            error: native.error,
            providerName: native.providerName,
            transport: 'native',
            operatorNote: native.operatorNote,
          };
  } else {
    const posted = await publishPost({
      contentId: content.id,
      text: content.body || content.title,
      platforms: body.platforms,
      scheduledAt: body.scheduledAt,
      mediaUrls: body.mediaUrls || [],
      attemptKey: claimed.claim.attemptKey,
    });
    result = {
      outcome: posted.outcome === 'simulated' ? 'unknown' : posted.outcome,
      postizPostId: posted.postizPostId,
      platformPostIds: posted.platformPostIds,
      httpStatus: posted.httpStatus,
      error: posted.error,
      providerName: posted.providerName,
      transport: 'postiz',
    };
  }

  const previous = parsePublishMetadata(sending.sendingEngagement);
  const finishedAt = new Date();

  if (result.outcome === 'accepted' && result.postizPostId) {
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
    const isImmediate = !scheduledAt || scheduledAt.getTime() <= Date.now() + 60_000;
    const evidence: Record<string, any> = {
      ...previous, publishingState: 'published',
      // `providerPostId` is the transport-neutral field; `postizPostId` is kept
      // for rows published before the native transport existed.
      providerPostId: result.postizPostId,
      providerName: result.providerName,
      ...(result.transport === 'postiz' ? { postizPostId: result.postizPostId } : {}),
      platformPostIds: result.platformPostIds || [],
      publishedVia: result.transport,
      ...(result.operatorNote ? { operatorNote: result.operatorNote } : {}),
      publishedAt: finishedAt.toISOString(),
    };
    delete evidence.retryCount;
    delete evidence.lastError;
    const saved = await finalizeClaim(db, sending, sending.sendingEngagement, {
      status: isImmediate ? 'published' : 'scheduled', scheduledAt,
      publishedAt: isImmediate ? finishedAt : null, engagement: JSON.stringify(evidence),
    }, finishedAt);
    if (!saved) return Response.json({ ok: false, error: 'publish_lease_expired', contentId: content.id, retryAllowed: false }, { status: 202 });

    await emitEvent({
      type: 'social.post_published', companyId: ctx.companyId, userId: ctx.userId,
      resource: 'content', resourceId: content.id,
      metadata: {
        platforms: body.platforms,
        providerPostId: result.postizPostId,
        providerName: result.providerName,
        transport: result.transport,
        platformPostIds: result.platformPostIds,
        simulated: false,
      },
    });
    return ok({
      contentId: content.id,
      status: isImmediate ? 'published' : 'scheduled',
      simulated: false,
      transport: result.transport,
      providerName: result.providerName,
      providerPostId: result.postizPostId,
      platformPostIds: result.platformPostIds,
      ...(result.operatorNote ? { operatorNote: result.operatorNote } : {}),
      publishedAt: isImmediate ? finishedAt.toISOString() : null,
      scheduledAt: scheduledAt?.toISOString() || null,
    });
  }

  if (result.outcome === 'rejected') {
    const retryCount = Number(previous.retryCount || 0) + 1;
    const saved = await finalizeClaim(db, sending, sending.sendingEngagement, {
      engagement: JSON.stringify({ ...previous, publishingState: 'retryable', retryCount, lastError: result.error?.slice(0, 200) }),
    }, finishedAt);
    if (!saved) return Response.json({ ok: false, error: 'publish_lease_expired', contentId: content.id }, { status: 409 });
    return Response.json({ ok: false, error: 'publish_failed', httpStatus: result.httpStatus }, { status: 502 });
  }

  const saved = await finalizeClaim(db, sending, sending.sendingEngagement, {
    engagement: JSON.stringify({
      ...previous, publishingState: 'unknown',
      unknownReason: result.error?.slice(0, 200) || 'provider_outcome_not_confirmed', unknownAt: finishedAt.toISOString(),
    }),
  }, finishedAt);
  return Response.json({ ok: false, error: 'publish_outcome_unknown', contentId: content.id, retryAllowed: false, saved }, { status: 202 });
}
