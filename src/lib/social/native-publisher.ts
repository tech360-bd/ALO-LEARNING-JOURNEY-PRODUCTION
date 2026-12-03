/**
 * Native social publisher — per-platform dispatch through the tenant's verified
 * OAuth connection, with no Postiz dependency.
 *
 * Why this exists
 * ---------------
 * `postiz-adapter.ts` fan-out is the only path the publish routes used. When
 * Postiz is not configured the route correctly refused to claim publication, but
 * that also meant the platform adapters in `src/lib/social/` (Meta Pages +
 * Instagram Reels, YouTube resumable upload, TikTok) were unreachable from any
 * publish button. The dashboard then had no way to publish natively even with a
 * fully verified connection.
 *
 * This module resolves the tenant's *verified* connection, decrypts the access
 * token, reads the *selected* resource, and calls the platform adapter. It is
 * deliberately strict:
 *
 *   - It never publishes from an unverified connection. `verified` in the ledger
 *     means the provider confirmed identity + core scopes + a selected resource.
 *   - It never invents a token or a resource id.
 *   - It refuses a platform whose adapter does not exist (LinkedIn, X, Pinterest,
 *     Threads, Telegram) with `unsupported` rather than reporting success.
 *   - It refuses a platform that needs a local media file when the caller passed
 *     only a URL, instead of uploading a placeholder.
 *
 * Outcome classification mirrors the Postiz adapter so the publish routes can
 * treat both transports identically:
 *
 *   accepted  — the provider returned a post/upload id. Only this may be recorded
 *               as `published`.
 *   rejected  — an explicit provider refusal. Retryable.
 *   unknown   — timeout / 5xx / ambiguous body / missing id after a request that
 *               may have reached the provider. MUST NOT be automatically resent;
 *               the route records `outcome_unknown` and an operator reconciles.
 *   unsupported — no adapter, or a required input (media file) is unavailable.
 *               Nothing was sent.
 */
import { db } from '@/lib/db';
import { decryptSecret } from '@/lib/vault';
import { missingCoreScopes } from '@/lib/social/scope-verification';
import { refreshOAuthConnectionToken } from '@/lib/oauth-lifecycle';
import {
  publishFacebookPageVideo,
  publishInstagramReel,
} from '@/lib/social/facebook-adapter';
import { uploadYouTubeVideo } from '@/lib/social/youtube-adapter';
import { publishTikTokVideo, type TikTokPrivacyLevel } from '@/lib/social/tiktok-adapter';

/** Platforms with a native adapter in this module. */
export const NATIVE_PLATFORMS = ['facebook', 'instagram', 'youtube', 'tiktok'] as const;
export type NativePlatform = (typeof NATIVE_PLATFORMS)[number];

/** Platforms the dashboard advertises but that have no publish adapter. */
export const PLATFORMS_WITHOUT_ADAPTER = ['linkedin', 'x', 'pinterest', 'threads', 'telegram'] as const;

export type NativePublishOutcome = 'accepted' | 'rejected' | 'unknown' | 'unsupported';

export interface NativePublishInput {
  companyId: string;
  platform: string;
  contentId: string;
  title: string;
  body: string;
  /** Publicly fetchable media URL (required by the Meta/Instagram container APIs). */
  mediaUrl?: string | null;
  /** Local path on the server, required by the YouTube and Facebook video uploads. */
  filePath?: string | null;
  privacy?: TikTokPrivacyLevel | 'private' | 'unlisted' | 'public';
}

export interface NativePublishResult {
  outcome: NativePublishOutcome;
  providerName: string;
  /** Provider post/video id — present only when `outcome === 'accepted'`. */
  providerPostId?: string;
  providerUrl?: string;
  httpStatus: number;
  error?: string;
  /** Why nothing was sent. Present for `unsupported`. */
  reason?: string;
  /** Human-readable note the UI must show verbatim (e.g. TikTok audit notice). */
  operatorNote?: string;
}

function fail(
  outcome: NativePublishOutcome,
  providerName: string,
  httpStatus: number,
  error: string,
  extra: Partial<NativePublishResult> = {},
): NativePublishResult {
  return { outcome, providerName, httpStatus, error: error.slice(0, 300), ...extra };
}

/** Maps a platform key to the integration providers that can serve it. */
function providerSlugsFor(platform: NativePlatform): string[] {
  switch (platform) {
    case 'facebook':
    case 'instagram':
      // Instagram is reached through the same Meta app + linked Facebook Page,
      // but it is a distinct resource that must be selected separately.
      return ['meta'];
    case 'youtube':
      return ['youtube', 'google'];
    case 'tiktok':
      return ['tiktok'];
  }
}

/** The selected resource type that a platform publishes through. */
function resourceTypeFor(platform: NativePlatform): string[] {
  switch (platform) {
    case 'facebook':
      return ['fb_page'];
    case 'instagram':
      return ['ig_account'];
    case 'youtube':
      return ['youtube_channel'];
    case 'tiktok':
      return ['tiktok_creator'];
  }
}

interface ResolvedConnection {
  integrationId: string;
  accessToken: string;
  resource: { id: string; type: string; name: string | null };
}

/**
 * Resolve a verified connection for the platform, refreshing an expiring token
 * first. Returns a discriminated error so the caller can report precisely why
 * nothing was published.
 */
async function resolveConnection(
  platform: NativePlatform,
  companyId: string,
): Promise<{ ok: true; value: ResolvedConnection } | { ok: false; result: NativePublishResult }> {
  const providerSlugs = providerSlugsFor(platform);
  const integration = await db.integration.findFirst({
    where: { companyId, provider: { in: providerSlugs } },
    include: {
      secrets: { select: { kind: true, ciphertext: true } },
      resources: { where: { selected: true } },
    },
  });

  if (!integration) {
    return {
      ok: false,
      result: fail(
        'unsupported',
        platform,
        0,
        `No ${platform} connection exists for this tenant. Connect the account first.`,
        { reason: 'not_connected' },
      ),
    };
  }

  // A connection that is not `connected` has not passed provider verification
  // (identity + core scopes + selected resource). Publishing through it is the
  // exact false-success this codebase works to prevent.
  if (integration.status !== 'connected') {
    return {
      ok: false,
      result: fail(
        'unsupported',
        platform,
        0,
        `The ${platform} connection is "${integration.status}", not verified. Run discovery, select a resource, and verify the connection before publishing.`,
        { reason: `connection_${integration.status}` },
      ),
    };
  }

  const grantedScopes = (() => {
    try {
      const parsed = JSON.parse(integration.grantedScopes || '[]');
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  })();
  const missing = missingCoreScopes(integration.provider, grantedScopes);
  if (missing.length > 0) {
    return {
      ok: false,
      result: fail(
        'unsupported',
        platform,
        0,
        `The provider did not grant: ${missing.join(', ')}. Reconnect with those permissions before publishing.`,
        { reason: 'missing_core_scopes' },
      ),
    };
  }

  const tokenRow = integration.secrets.find((s) => s.kind === 'access_token');
  if (!tokenRow) {
    return {
      ok: false,
      result: fail('unsupported', platform, 0, 'No stored access token for this connection.', {
        reason: 'no_stored_credential',
      }),
    };
  }

  // Refresh proactively when the token is about to expire. A failed refresh is
  // reported, never silently ignored — the adapter would otherwise fail with an
  // opaque 401 mid-publish.
  if (integration.refreshSupported && integration.tokenExpiresAt && integration.tokenExpiresAt.getTime() < Date.now() + 120_000) {
    const refresh = await refreshOAuthConnectionToken({
      integrationId: integration.id,
      companyId: integration.companyId,
    }).catch(() => null);
    if (!refresh || !refresh.refreshed) {
      return {
        ok: false,
        result: fail(
          'rejected',
          platform,
          401,
          `Access token expired and could not be refreshed (${refresh?.detail ?? 'network error'}). Re-authorize the connection.`,
          { reason: 'token_refresh_failed' },
        ),
      };
    }
  }

  // Re-read the token: a successful refresh rotated it.
  const freshTokenRow = await db.integrationSecret.findUnique({
    where: { integrationId_kind: { integrationId: integration.id, kind: 'access_token' } },
  });
  const sealed = freshTokenRow?.ciphertext ?? tokenRow.ciphertext;

  let accessToken: string;
  try {
    accessToken = decryptSecret(sealed);
  } catch {
    return {
      ok: false,
      result: fail('unsupported', platform, 0, 'The stored token could not be decrypted.', {
        reason: 'decrypt_failed',
      }),
    };
  }

  const wantedTypes = resourceTypeFor(platform);
  const resource =
    integration.resources.find((r) => wantedTypes.includes(r.type) && r.selected) ??
    integration.resources.find((r) => wantedTypes.includes(r.type));

  if (!resource) {
    return {
      ok: false,
      result: fail(
        'unsupported',
        platform,
        0,
        `No ${wantedTypes.join(' / ')} resource is selected for the ${platform} connection. Run discovery and select one.`,
        { reason: 'no_resource_selected' },
      ),
    };
  }

  return {
    ok: true,
    value: {
      integrationId: integration.id,
      accessToken,
      resource: { id: resource.resourceId, type: resource.type, name: resource.name },
    },
  };
}

/**
 * Publish one piece of content to one platform through the tenant's verified
 * connection.
 *
 * This function performs the network call. The caller (publish route) owns the
 * atomic lease and must pass a plain object — we never write to the database from
 * here so lease ownership stays in one place.
 */
export async function publishNatively(input: NativePublishInput): Promise<NativePublishResult> {
  const platform = input.platform as NativePlatform;
  if (!(NATIVE_PLATFORMS as readonly string[]).includes(platform)) {
    return fail('unsupported', input.platform, 0, `No native publishing adapter exists for "${input.platform}".`, {
      reason: (PLATFORMS_WITHOUT_ADAPTER as readonly string[]).includes(input.platform)
        ? 'adapter_not_implemented'
        : 'unknown_platform',
    });
  }

  const resolved = await resolveConnection(platform, input.companyId);
  if (!resolved.ok) return resolved.result;
  const { accessToken, resource } = resolved.value;

  switch (platform) {
    case 'facebook': {
      // Page *video* publishing needs a local file. The Page feed text post was
      // never implemented, so refuse rather than silently posting nothing.
      if (!input.filePath) {
        return fail(
          'unsupported',
          'facebook',
          0,
          'Facebook publishing in this build requires a local video file (filePath). No text-only Page post adapter exists.',
          { reason: 'media_file_required' },
        );
      }
      const res = await publishFacebookPageVideo({
        pageAccessToken: accessToken,
        pageId: resource.id,
        filePath: input.filePath,
        title: input.title.slice(0, 200),
        description: input.body.slice(0, 5000),
      });
      if (res.ok && res.videoId) {
        return {
          outcome: 'accepted',
          providerName: 'facebook',
          providerPostId: res.videoId,
          providerUrl: res.publishedUrl,
          httpStatus: res.httpStatus,
        };
      }
      return classifyAdapterFailure('facebook', res.httpStatus, res.error, Boolean(res.ok));
    }

    case 'instagram': {
      // The Instagram container API fetches the media itself, so it needs a
      // publicly reachable HTTPS URL — not a local path.
      if (!input.mediaUrl || !/^https:\/\//.test(input.mediaUrl)) {
        return fail(
          'unsupported',
          'instagram',
          0,
          'Instagram publishing requires a public HTTPS mediaUrl; the container API fetches the media server-side.',
          { reason: 'public_media_url_required' },
        );
      }
      const res = await publishInstagramReel({
        pageAccessToken: accessToken,
        igUserId: resource.id,
        publicVideoUrl: input.mediaUrl,
        caption: input.body.slice(0, 2200),
      });
      if (res.ok && res.videoId) {
        return {
          outcome: 'accepted',
          providerName: 'instagram',
          providerPostId: res.videoId,
          providerUrl: res.publishedUrl,
          httpStatus: res.httpStatus,
        };
      }
      return classifyAdapterFailure('instagram', res.httpStatus, res.error, Boolean(res.ok));
    }

    case 'youtube': {
      if (!input.filePath) {
        return fail(
          'unsupported',
          'youtube',
          0,
          'YouTube upload requires a local video file (filePath).',
          { reason: 'media_file_required' },
        );
      }
      // Never default to `public`: an unaudited Google project uploads privately
      // and a silent `public` request would misreport reachability.
      const privacy = input.privacy === 'public' || input.privacy === 'unlisted' ? input.privacy : 'private';
      const res = await uploadYouTubeVideo({
        accessToken,
        filePath: input.filePath,
        title: input.title,
        description: input.body,
        privacyStatus: privacy,
        selfDeclaredMadeForKids: false,
      });
      if (res.ok && res.videoId) {
        return {
          outcome: 'accepted',
          providerName: 'youtube',
          providerPostId: res.videoId,
          providerUrl: res.publishedUrl,
          httpStatus: res.httpStatus,
          operatorNote: res.manualStudioNote,
        };
      }
      return classifyAdapterFailure('youtube', res.httpStatus, res.error, Boolean(res.ok));
    }

    case 'tiktok': {
      // TikTok requires an explicit operator-chosen privacy level; the adapter
      // refuses to silently default, and an unaudited client is restricted to
      // SELF_ONLY. Pass the caller's choice through untouched.
      if (!input.privacy) {
        return fail(
          'unsupported',
          'tiktok',
          0,
          'TikTok requires an explicit privacy level (SELF_ONLY, PUBLIC_TO_EVERYONE, …). None was supplied.',
          { reason: 'privacy_level_required' },
        );
      }
      // The TikTok adapter streams from disk (`fs.readFile`), so a remote URL is
      // not an acceptable substitute — passing one would fail with ENOENT.
      if (!input.filePath) {
        return fail(
          'unsupported',
          'tiktok',
          0,
          'TikTok publishing requires a local video file (filePath); the adapter uploads from disk.',
          { reason: 'media_file_required' },
        );
      }
      const res = await publishTikTokVideo({
        accessToken,
        filePath: input.filePath,
        title: input.title.slice(0, 150),
        privacyLevel: input.privacy as TikTokPrivacyLevel,
      });
      if (res.ok && res.publishId) {
        return {
          outcome: 'accepted',
          providerName: 'tiktok',
          providerPostId: res.publishId,
          httpStatus: res.httpStatus,
          operatorNote: res.effectivePrivacyLevel
            ? `TikTok accepted the post with privacy ${res.effectivePrivacyLevel}.`
            : undefined,
        };
      }
      return classifyAdapterFailure('tiktok', res.httpStatus, res.error, Boolean(res.ok));
    }
  }

  // Unreachable: every NATIVE_PLATFORMS member is handled above.
  return fail('unsupported', input.platform, 0, 'Unhandled platform.');
}

/**
 * Classify a failed adapter response.
 *
 * This is the distinction that keeps `published` honest:
 *   - an explicit 4xx is a rejection the operator can fix and retry;
 *   - a timeout (httpStatus 0), a 5xx, or an apparently-ok response that carried
 *     no provider id is AMBIGUOUS — the request may have reached the provider, so
 *     it becomes `unknown` and must not be resent automatically.
 */
function classifyAdapterFailure(
  providerName: string,
  httpStatus: number,
  error: string | undefined,
  adapterReportedOk: boolean,
): NativePublishResult {
  const message = error || (adapterReportedOk ? 'Adapter reported success but returned no provider id' : 'Provider request failed');
  if (adapterReportedOk) {
    // ok === true with no id: treat as ambiguous, never as published.
    return fail('unknown', providerName, httpStatus, message);
  }
  if (httpStatus === 0) {
    // Network error / timeout — the request may or may not have landed.
    return fail('unknown', providerName, 0, `Ambiguous provider outcome: ${message}`);
  }
  if (httpStatus >= 400 && httpStatus < 500) {
    return fail('rejected', providerName, httpStatus, message);
  }
  return fail('unknown', providerName, httpStatus, `Provider returned ${httpStatus}: ${message}`);
}

/** True when this build can publish to the platform natively. */
export function hasNativeAdapter(platform: string): boolean {
  return (NATIVE_PLATFORMS as readonly string[]).includes(platform);
}
