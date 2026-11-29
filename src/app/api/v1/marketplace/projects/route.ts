/**
 * Super Admin / project admin — Marketplace project CRUD + access + connections.
 *
 * GET    /api/v1/marketplace/projects                 list projects in caller's company
 * POST   /api/v1/marketplace/projects                 create a project
 * GET    /api/v1/marketplace/projects/[projectId]     project detail + enabled providers
 * PATCH  /api/v1/marketplace/projects/[projectId]     edit project (modules, policies)
 * DELETE /api/v1/marketplace/projects/[projectId]     delete project (cascades)
 *
 * POST   /api/v1/marketplace/projects/[projectId]/access          grant provider access
 * DELETE /api/v1/marketplace/projects/[projectId]/access/[id]     revoke access
 *
 * GET    /api/v1/marketplace/projects/[projectId]/connections     list connections
 * POST   /api/v1/marketplace/projects/[projectId]/connections     create/advance a connection
 *
 * Auth: company members manage their own projects; super_admin any.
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
import {
  resolveProjectAccess,
  assertProviderAccessible,
} from '@/lib/marketplace/marketplace-access';
import {
  isValidProduct,
  isValidCategory,
} from '@/lib/marketplace/marketplace-constants';

export const dynamic = 'force-dynamic';

// ---- LIST projects ----
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();

  const where = ctx.isSuperAdmin ? {} : { companyId: ctx.companyId };
  const projects = await db.marketplaceProject.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { access: true, connections: true } } },
  });

  return ok({
    projects: projects.map((p) => ({
      id: p.id,
      companyId: p.companyId,
      product: p.product,
      name: p.name,
      enabledModules: safeParseArray(p.enabledModules),
      policies: safeParseObject(p.policies),
      isActive: p.isActive,
      accessCount: p._count.access,
      connectionCount: p._count.connections,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
  });
}

// ---- CREATE project ----
export async function POST(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();

  const body = await request.json().catch(() => null);
  if (!body || !body.name) return badRequest('name is required');
  const product = body.product || 'marketingos';
  if (!isValidProduct(product)) return badRequest(`invalid product "${product}"`);

  // Validate enabledModules against the category enum.
  const modules: string[] = Array.isArray(body.enabledModules) ? body.enabledModules : [];
  for (const m of modules) {
    if (!isValidCategory(m)) return badRequest(`invalid module category "${m}"`);
  }

  // Uniqueness: (companyId, product, name)
  const dup = await db.marketplaceProject.findUnique({
    where: { companyId_product_name: { companyId: ctx.companyId, product, name: body.name } },
  });
  if (dup) return badRequest(`project "${body.name}" for ${product} already exists in this company`);

  const project = await db.marketplaceProject.create({
    data: {
      companyId: ctx.companyId,
      product,
      name: body.name,
      enabledModules: JSON.stringify(modules),
      policies: JSON.stringify(body.policies || {}),
      isActive: body.isActive ?? true,
    },
  });

  await db.marketplaceAuditLog.create({
    data: {
      companyId: ctx.companyId,
      projectId: project.id,
      action: 'project_create',
      outcome: 'success',
      message: `project "${project.name}" (${product}) created`,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
    },
  });

  return ok({
    id: project.id,
    companyId: project.companyId,
    product: project.product,
    name: project.name,
  });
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
