/**
 * Super Admin — marketplace audit log + catalog import/export.
 *
 * GET  /api/v1/admin/marketplace/audit              audit log (super_admin)
 * GET  /api/v1/admin/marketplace/export             export full catalog as JSON
 * POST /api/v1/admin/marketplace/import             import catalog from JSON
 *
 * Export/import lets the operator move the catalog between environments.
 * Import is upsert-by-slug: existing providers are updated, new ones
 * created. The import body shape matches the export shape exactly.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  getSessionContext,
  unauthorized,
  forbidden,
  badRequest,
  ok,
} from '@/lib/v1-middleware';
import {
  isValidCategory,
  isValidFreeStatus,
  isValidIntegrationMethod,
} from '@/lib/marketplace/marketplace-constants';

export const dynamic = 'force-dynamic';

// ---- AUDIT LOG ----
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const url = new URL(request.url);
  const action = url.searchParams.get('action') || undefined;
  const providerId = url.searchParams.get('providerId') || undefined;
  const limit = Math.min(500, Math.max(1, parseInt(url.searchParams.get('limit') || '100', 10)));

  const logs = await db.marketplaceAuditLog.findMany({
    where: {
      ...(action ? { action } : {}),
      ...(providerId ? { providerId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return ok({
    logs: logs.map((l) => ({
      id: l.id,
      companyId: l.companyId,
      projectId: l.projectId,
      providerId: l.providerId,
      connectionId: l.connectionId,
      action: l.action,
      outcome: l.outcome,
      message: l.message,
      actorUserId: l.actorUserId,
      actorRole: l.actorRole,
      createdAt: l.createdAt.toISOString(),
    })),
  });
}

// ---- IMPORT (POST) ----
export async function POST(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.providers)) {
    return badRequest('body must be { providers: [...] }');
  }

  let created = 0;
  let updated = 0;
  const errors: { slug: string; error: string }[] = [];

  for (const item of body.providers) {
    try {
      if (!item.slug || !item.name || !item.website || !item.category) {
        errors.push({ slug: item.slug || '(missing)', error: 'missing required fields' });
        continue;
      }
      if (!isValidCategory(item.category)) {
        errors.push({ slug: item.slug, error: `invalid category ${item.category}` });
        continue;
      }
      if (item.freeStatus && !isValidFreeStatus(item.freeStatus)) {
        errors.push({ slug: item.slug, error: `invalid freeStatus ${item.freeStatus}` });
        continue;
      }
      if (item.integrationMethod && !isValidIntegrationMethod(item.integrationMethod)) {
        errors.push({ slug: item.slug, error: `invalid integrationMethod ${item.integrationMethod}` });
        continue;
      }

      const data = {
        name: item.name,
        summary: item.summary || null,
        website: item.website,
        docsUrl: item.docsUrl || null,
        apiUrl: item.apiUrl || null,
        category: item.category,
        categories: JSON.stringify(item.categories || [item.category]),
        subcategories: JSON.stringify(item.subcategories || []),
        b2b: !!item.b2b,
        b2c: !!item.b2c,
        freeStatus: item.freeStatus || 'unverified',
        freeFeatures: item.freeFeatures || null,
        freeApi: item.freeApi ?? null,
        oauthSupported: !!item.oauthSupported,
        webhookSupported: !!item.webhookSupported,
        apiKeySupported: !!item.apiKeySupported,
        sdkSupported: !!item.sdkSupported,
        integrationMethod: item.integrationMethod || 'manual',
        pricingSource: item.pricingSource || null,
        lastVerifiedAt: item.lastVerifiedAt ? new Date(item.lastVerifiedAt) : null,
        verificationStatus: item.verificationStatus || 'unverified',
        isLocalTool: !!item.isLocalTool,
        priority: item.priority ?? 100,
        isEnabled: item.isEnabled ?? true,
        updatedBy: ctx.userId,
      };

      const existing = await db.marketplaceProvider.findUnique({ where: { slug: item.slug } });
      if (existing) {
        await db.marketplaceProvider.update({ where: { slug: item.slug }, data });
        updated++;
      } else {
        await db.marketplaceProvider.create({
          data: { ...data, slug: item.slug, createdBy: ctx.userId },
        });
        created++;
      }
    } catch (e) {
      errors.push({ slug: item.slug || '(unknown)', error: (e as Error).message });
    }
  }

  await db.marketplaceAuditLog.create({
    data: {
      action: 'import_catalog',
      outcome: errors.length === 0 ? 'success' : 'failure',
      message: `import: ${created} created, ${updated} updated, ${errors.length} errors`,
      actorUserId: ctx.userId,
      actorRole: 'super_admin',
    },
  });

  return ok({ created, updated, errors });
}

// ---- EXPORT (PUT, distinct from import POST above) ----
// Next App Router: one route file = one path. We expose export as a GET
// with ?export=true to keep it on this same audit/import/export endpoint.
export async function PUT(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const providers = await db.marketplaceProvider.findMany({
    orderBy: [{ priority: 'asc' }, { name: 'asc' }],
  });

  const exportData = {
    exportedAt: new Date().toISOString(),
    exportedBy: ctx.userId,
    count: providers.length,
    providers: providers.map((p) => ({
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
    })),
  };

  await db.marketplaceAuditLog.create({
    data: {
      action: 'export_catalog',
      outcome: 'success',
      message: `exported ${providers.length} providers`,
      actorUserId: ctx.userId,
      actorRole: 'super_admin',
    },
  });

  return NextResponse.json(exportData);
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
