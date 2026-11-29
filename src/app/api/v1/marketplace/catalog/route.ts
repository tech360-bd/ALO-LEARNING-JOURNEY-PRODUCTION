/**
 * GET /api/v1/marketplace/catalog
 *
 * Public, free-first provider directory. Mirrors the existing
 * /api/v1/integrations/registry route's allowPublic posture: browsing the
 * catalog requires no auth. Connection/credential reads are separate +
 * auth-gated.
 *
 * Query params (all optional):
 *   q=<text>            name/summary/category/subcategory search
 *   category=<code>     one of MARKETPLACE_CATEGORIES (canonical or any
 *                       category in the categories[] array)
 *   categories=a,b      multi-category (comma list)
 *   freeStatus=<code>   one of MARKETPLACE_FREE_STATUS
 *   freeOnly=true       only genuinely-free (excludes free_trial + paid)
 *   b2b=true | b2c=true
 *   oauthOnly=true | webhookOnly=true | apiKeyOnly=true | localOnly=true
 *   product=<code>      filter by ALO Labs product (project-scoped view)
 *   limit=<n>           default 100, max 500
 *   offset=<n>          pagination
 *
 * Returns ranked providers (free-first score desc) + summary aggregates.
 *
 * The catalog is read from the DB when seeded (see
 * /api/v1/admin/marketplace/seed). Before seeding, falls back to the
 * in-memory seed so the directory is non-empty out of the box.
 */
import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/api-middleware';
import { db } from '@/lib/db';
import {
  searchCatalog,
  rankFreeFirst,
  catalogSummary,
  type ProviderSeedRow,
} from '@/lib/marketplace/marketplace-free-first';
import { MARKETPLACE_PROVIDER_SEED } from '@/lib/marketplace/marketplace-seed';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request: Request) => {
    const url = new URL(request.url);
    const params = url.searchParams;

    const filters = {
      q: params.get('q') || undefined,
      category: params.get('category') || undefined,
      categories: params.get('categories')?.split(',').filter(Boolean),
      freeStatus: params.get('freeStatus') || undefined,
      freeOnly: params.get('freeOnly') === 'true',
      b2b: params.get('b2b') === 'true' ? true : undefined,
      b2c: params.get('b2c') === 'true' ? true : undefined,
      oauthOnly: params.get('oauthOnly') === 'true' ? true : undefined,
      webhookOnly: params.get('webhookOnly') === 'true' ? true : undefined,
      apiKeyOnly: params.get('apiKeyOnly') === 'true' ? true : undefined,
      localOnly: params.get('localOnly') === 'true' ? true : undefined,
      product: params.get('product') || undefined,
      limit: parseInt(params.get('limit') || '100', 10),
      offset: parseInt(params.get('offset') || '0', 10),
    };

    // Read from DB if any providers exist; otherwise fall back to the
    // in-memory seed so the directory is non-empty before seeding.
    let rows: ProviderSeedRow[] = [];
    try {
      const dbRows = await db.marketplaceProvider.findMany({
        where: { isEnabled: true },
        orderBy: [{ priority: 'asc' }, { name: 'asc' }],
      });
      if (dbRows.length > 0) {
        rows = dbRows.map((r) => ({
          slug: r.slug,
          name: r.name,
          summary: r.summary || undefined,
          website: r.website,
          docsUrl: r.docsUrl || undefined,
          apiUrl: r.apiUrl || undefined,
          category: r.category,
          categories: safeParseArray(r.categories),
          subcategories: safeParseArray(r.subcategories),
          b2b: r.b2b,
          b2c: r.b2c,
          freeStatus: r.freeStatus,
          freeFeatures: r.freeFeatures || undefined,
          freeApi: r.freeApi,
          oauthSupported: r.oauthSupported,
          webhookSupported: r.webhookSupported,
          apiKeySupported: r.apiKeySupported,
          sdkSupported: r.sdkSupported,
          integrationMethod: r.integrationMethod,
          pricingSource: r.pricingSource || undefined,
          lastVerifiedAt: r.lastVerifiedAt?.toISOString(),
          verificationStatus: r.verificationStatus,
          isLocalTool: r.isLocalTool,
          priority: r.priority,
          isEnabled: r.isEnabled,
        }));
      }
    } catch {
      // DB not available (e.g. before migration) — fall back to seed.
    }
    if (rows.length === 0) {
      rows = MARKETPLACE_PROVIDER_SEED.slice();
    }

    const filtered = searchCatalog(rows, filters);
    const ranked = rankFreeFirst(filtered.data);
    const summary = catalogSummary(rows);

    return NextResponse.json({
      data: ranked,
      summary: {
        ...summary,
        returned: filtered.total,
        genuinelyFreeInPage: ranked.filter((r) => r.genuinelyFree).length,
      },
      pagination: {
        limit: filtered.limit,
        offset: filtered.offset,
        total: filtered.total,
      },
    });
  },
  { allowPublic: true }
);

function safeParseArray(s: string | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
