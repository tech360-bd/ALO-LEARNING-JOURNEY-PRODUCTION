/**
 * Super Admin — Marketplace provider catalog CRUD + seed.
 *
 * GET    /api/v1/admin/marketplace/providers          list all (super_admin)
 * POST   /api/v1/admin/marketplace/providers          create a custom provider
 * POST   /api/v1/admin/marketplace/providers/seed     seed the 220 verified providers
 *
 * Auth: super_admin only (mirrors v1/admin/ai-models/providers/route.ts).
 * Secrets never live on a provider row, so no encryption is needed here;
 * credential storage is on the linked Integration (vault-encrypted).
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
import {
  isValidCategory,
  isValidFreeStatus,
  isValidIntegrationMethod,
} from '@/lib/marketplace/marketplace-constants';
import { MARKETPLACE_PROVIDER_SEED } from '@/lib/marketplace/marketplace-seed';

export const dynamic = 'force-dynamic';

// ---- LIST ----
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const providers = await db.marketplaceProvider.findMany({
    orderBy: [{ priority: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { connections: true, projectAccess: true } } },
  });

  return ok({
    providers: providers.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      summary: p.summary,
      website: p.website,
      docsUrl: p.docsUrl,
      apiUrl: p.apiUrl,
      category: p.category,
      categories: safeParseArray(p.categories),
      subcategories: safeParseArray(p.subcategories),
      b2b: p.b2b,
      b2c: p.b2c,
      freeStatus: p.freeStatus,
      freeFeatures: p.freeFeatures,
      freeApi: p.freeApi,
      oauthSupported: p.oauthSupported,
      webhookSupported: p.webhookSupported,
      apiKeySupported: p.apiKeySupported,
      sdkSupported: p.sdkSupported,
      integrationMethod: p.integrationMethod,
      pricingSource: p.pricingSource,
      lastVerifiedAt: p.lastVerifiedAt?.toISOString() || null,
      verificationStatus: p.verificationStatus,
      isLocalTool: p.isLocalTool,
      priority: p.priority,
      isEnabled: p.isEnabled,
      connectionCount: p._count.connections,
      projectAccessCount: p._count.projectAccess,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
  });
}

// ---- CREATE (custom provider) ----
export async function POST(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const body = await request.json().catch(() => null);
  if (!body || !body.slug || !body.name || !body.website || !body.category) {
    return badRequest('slug, name, website, category are required');
  }
  if (!isValidCategory(body.category)) {
    return badRequest(`invalid category "${body.category}"`);
  }
  if (body.freeStatus && !isValidFreeStatus(body.freeStatus)) {
    return badRequest(`invalid freeStatus "${body.freeStatus}"`);
  }
  if (body.integrationMethod && !isValidIntegrationMethod(body.integrationMethod)) {
    return badRequest(`invalid integrationMethod "${body.integrationMethod}"`);
  }

  // Reject duplicate slug.
  const existing = await db.marketplaceProvider.findUnique({ where: { slug: body.slug } });
  if (existing) return badRequest(`provider slug "${body.slug}" already exists`);

  const provider = await db.marketplaceProvider.create({
    data: {
      slug: body.slug,
      name: body.name,
      summary: body.summary || null,
      website: body.website,
      docsUrl: body.docsUrl || null,
      apiUrl: body.apiUrl || null,
      category: body.category,
      categories: JSON.stringify(body.categories || [body.category]),
      subcategories: JSON.stringify(body.subcategories || []),
      b2b: !!body.b2b,
      b2c: !!body.b2c,
      freeStatus: body.freeStatus || 'unverified',
      freeFeatures: body.freeFeatures || null,
      freeApi: body.freeApi ?? null,
      oauthSupported: !!body.oauthSupported,
      webhookSupported: !!body.webhookSupported,
      apiKeySupported: !!body.apiKeySupported,
      sdkSupported: !!body.sdkSupported,
      integrationMethod: body.integrationMethod || 'manual',
      pricingSource: body.pricingSource || null,
      lastVerifiedAt: body.lastVerifiedAt ? new Date(body.lastVerifiedAt) : null,
      verificationStatus: body.verificationStatus || 'unverified',
      isLocalTool: !!body.isLocalTool,
      priority: body.priority ?? 100,
      isEnabled: body.isEnabled ?? true,
      createdBy: ctx.userId,
      updatedBy: ctx.userId,
    },
  });

  await db.marketplaceAuditLog.create({
    data: {
      providerId: provider.id,
      action: 'provider_add',
      outcome: 'success',
      message: `custom provider "${provider.slug}" added`,
      actorUserId: ctx.userId,
      actorRole: 'super_admin',
    },
  });

  return ok({ id: provider.id, slug: provider.slug, name: provider.name });
}

// ---- SEED (220 verified providers) ----
// Routed via /api/v1/admin/marketplace/providers/seed — but Next App Router
// doesn't allow a sibling "seed" segment under [slug]. We expose seeding as
// a POST with body { action: "seed" } on this same route for simplicity.
export async function PUT(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const body = await request.json().catch(() => null);
  if (!body || body.action !== 'seed') {
    return badRequest('PUT body must be { "action": "seed" }');
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const seed of MARKETPLACE_PROVIDER_SEED) {
    const existing = await db.marketplaceProvider.findUnique({ where: { slug: seed.slug } });
    const data = {
      name: seed.name,
      summary: seed.summary || null,
      website: seed.website,
      docsUrl: seed.docsUrl || null,
      apiUrl: seed.apiUrl || null,
      category: seed.category,
      categories: JSON.stringify(seed.categories || [seed.category]),
      subcategories: JSON.stringify(seed.subcategories || []),
      b2b: !!seed.b2b,
      b2c: !!seed.b2c,
      freeStatus: seed.freeStatus,
      freeFeatures: seed.freeFeatures || null,
      freeApi: seed.freeApi ?? null,
      oauthSupported: !!seed.oauthSupported,
      webhookSupported: !!seed.webhookSupported,
      apiKeySupported: !!seed.apiKeySupported,
      sdkSupported: !!seed.sdkSupported,
      integrationMethod: seed.integrationMethod || 'manual',
      pricingSource: seed.pricingSource || null,
      lastVerifiedAt: seed.lastVerifiedAt ? new Date(seed.lastVerifiedAt) : null,
      verificationStatus: seed.verificationStatus || 'unverified',
      isLocalTool: !!seed.isLocalTool,
      priority: seed.priority ?? 100,
      isEnabled: seed.isEnabled ?? true,
      updatedBy: ctx.userId,
    };
    if (existing) {
      await db.marketplaceProvider.update({ where: { slug: seed.slug }, data });
      updated++;
    } else {
      await db.marketplaceProvider.create({
        data: { ...data, slug: seed.slug, createdBy: ctx.userId },
      });
      created++;
    }
  }

  await db.marketplaceAuditLog.create({
    data: {
      action: 'import_catalog',
      outcome: 'success',
      message: `seeded marketplace: ${created} created, ${updated} updated, ${skipped} skipped`,
      actorUserId: ctx.userId,
      actorRole: 'super_admin',
    },
  });

  return ok({
    seeded: true,
    created,
    updated,
    skipped,
    total: MARKETPLACE_PROVIDER_SEED.length,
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
