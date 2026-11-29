/**
 * Project provider-access grants.
 *
 * GET    /api/v1/marketplace/projects/[projectId]/access        list grants
 * POST   /api/v1/marketplace/projects/[projectId]/access        grant provider access
 *
 * Granting access makes a global-catalog provider appear in THIS project's
 * marketplace. The provider must exist in the global catalog. One grant
 * per (project, provider) — enforced by the unique constraint.
 */
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import {
  getSessionContext,
  unauthorized,
  forbidden,
  badRequest,
  ok,
  notFound,
} from '@/lib/v1-middleware';
import { resolveProjectAccess } from '@/lib/marketplace/marketplace-access';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  const { projectId } = await params;
  const access = await resolveProjectAccess(ctx, projectId);
  if (!access.ok) {
    return access.status === 404 ? notFound(access.reason) : forbidden(access.reason);
  }

  const grants = await db.marketplaceProjectAccess.findMany({
    where: { projectId },
    include: { provider: true },
    orderBy: { createdAt: 'asc' },
  });

  return ok({
    grants: grants.map((g) => ({
      id: g.id,
      providerId: g.providerId,
      slug: g.provider.slug,
      name: g.provider.name,
      category: g.provider.category,
      freeStatus: g.provider.freeStatus,
      priority: g.priority ?? g.provider.priority,
      enabled: g.enabled,
      notes: g.notes,
      approvedBy: g.approvedBy,
      createdAt: g.createdAt.toISOString(),
    })),
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  const { projectId } = await params;
  const access = await resolveProjectAccess(ctx, projectId);
  if (!access.ok) {
    return access.status === 404 ? notFound(access.reason) : forbidden(access.reason);
  }

  const body = await request.json().catch(() => null);
  if (!body || !body.providerId) return badRequest('providerId is required');

  const provider = await db.marketplaceProvider.findUnique({ where: { id: body.providerId } });
  if (!provider) return notFound('provider not found in global catalog');

  // Idempotent: if a grant exists, update it; else create.
  const existing = await db.marketplaceProjectAccess.findUnique({
    where: { projectId_providerId: { projectId, providerId: body.providerId } },
  });

  const grant = existing
    ? await db.marketplaceProjectAccess.update({
        where: { id: existing.id },
        data: {
          enabled: body.enabled ?? true,
          priority: body.priority ?? existing.priority,
          notes: body.notes ?? existing.notes,
          approvedBy: ctx.userId,
        },
      })
    : await db.marketplaceProjectAccess.create({
        data: {
          companyId: ctx.companyId,
          projectId,
          providerId: body.providerId,
          enabled: body.enabled ?? true,
          priority: body.priority ?? null,
          notes: body.notes || null,
          approvedBy: ctx.userId,
        },
      });

  await db.marketplaceAuditLog.create({
    data: {
      companyId: ctx.companyId,
      projectId,
      providerId: body.providerId,
      action: 'access_grant',
      outcome: 'success',
      message: existing ? 'access updated' : 'access granted',
      actorUserId: ctx.userId,
      actorRole: ctx.role,
    },
  });

  return ok({ id: grant.id, providerId: grant.providerId, enabled: grant.enabled });
}
