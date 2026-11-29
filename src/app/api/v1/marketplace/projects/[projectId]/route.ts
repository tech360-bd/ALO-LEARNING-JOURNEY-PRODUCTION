/**
 * Project detail + access grant + connections, scoped to one project.
 *
 * GET    /api/v1/marketplace/projects/[projectId]                 project detail + enabled providers
 * PATCH  /api/v1/marketplace/projects/[projectId]                 edit modules/policies/active
 * DELETE /api/v1/marketplace/projects/[projectId]                 delete (cascades access + connections)
 *
 * POST   /api/v1/marketplace/projects/[projectId]/access          grant provider access
 * GET    /api/v1/marketplace/projects/[projectId]/access          list access grants
 * DELETE /api/v1/marketplace/projects/[projectId]/access/[id]     revoke access
 *
 * GET    /api/v1/marketplace/projects/[projectId]/connections     list connections
 * POST   /api/v1/marketplace/projects/[projectId]/connections     create/advance a connection
 *
 * Project boundary is enforced via resolveProjectAccess(): a company user
 * can only act on projects in their own company.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  getSessionContext,
  unauthorized,
  forbidden,
  badRequest,
  ok,
  notFound,
} from '@/lib/v1-middleware';
import { resolveProjectAccess, assertProviderAccessible } from '@/lib/marketplace/marketplace-access';
import { isValidCategory, isValidLifecycleStage } from '@/lib/marketplace/marketplace-constants';
import { advanceConnection } from '@/lib/marketplace/marketplace-engine';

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

  const project = await db.marketplaceProject.findUnique({
    where: { id: projectId },
    include: {
      access: { include: { provider: true } },
      _count: { select: { connections: true } },
    },
  });
  if (!project) return notFound('project not found');

  return ok({
    project: {
      id: project.id,
      companyId: project.companyId,
      product: project.product,
      name: project.name,
      enabledModules: safeParseArray(project.enabledModules),
      policies: safeParseObject(project.policies),
      isActive: project.isActive,
      connectionCount: project._count.connections,
      providers: project.access.map((a) => ({
        id: a.id,
        providerId: a.providerId,
        slug: a.provider.slug,
        name: a.provider.name,
        category: a.provider.category,
        freeStatus: a.provider.freeStatus,
        priority: a.priority ?? a.provider.priority,
        enabled: a.enabled,
      })),
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    },
  });
}

export async function PATCH(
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
  if (!body) return badRequest('JSON body required');

  const existing = await db.marketplaceProject.findUnique({ where: { id: projectId } });
  if (!existing) return notFound('project not found');

  let modules = safeParseArray(existing.enabledModules);
  if (Array.isArray(body.enabledModules)) {
    for (const m of body.enabledModules) {
      if (!isValidCategory(m)) return badRequest(`invalid module category "${m}"`);
    }
    modules = body.enabledModules;
  }

  const updated = await db.marketplaceProject.update({
    where: { id: projectId },
    data: {
      name: body.name ?? existing.name,
      enabledModules: JSON.stringify(modules),
      policies: body.policies ? JSON.stringify(body.policies) : existing.policies,
      isActive: body.isActive ?? existing.isActive,
    },
  });

  await db.marketplaceAuditLog.create({
    data: {
      companyId: ctx.companyId,
      projectId,
      action: 'project_update',
      outcome: 'success',
      message: 'project metadata edited',
      actorUserId: ctx.userId,
      actorRole: ctx.role,
    },
  });

  return ok({ id: updated.id, name: updated.name });
}

export async function DELETE(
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

  // Cascade delete is handled by the FK ON DELETE CASCADE in the migration.
  await db.marketplaceProject.delete({ where: { id: projectId } });

  await db.marketplaceAuditLog.create({
    data: {
      companyId: ctx.companyId,
      action: 'project_update',
      outcome: 'success',
      message: `project ${projectId} deleted`,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
    },
  });

  return ok({ deleted: projectId });
}

function safeParseArray(s: string | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
function safeParseObject(s: string | null): Record<string, unknown> {
  if (!s) return {};
  try {
    const v = JSON.parse(s);
    return typeof v === 'object' && v !== null ? v : {};
  } catch {
    return {};
  }
}
