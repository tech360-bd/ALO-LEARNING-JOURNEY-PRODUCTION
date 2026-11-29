/**
 * GET /api/v1/marketplace/catalog/[slug]
 *
 * Public provider detail page — accurate metadata for one provider.
 * Returns the full canonical record (free status, features, docs, API,
 * OAuth/webhook/API-key support, integration method, verification
 * posture). Never returns secrets (there are none on a provider row).
 */
import { NextResponse } from 'next/server';
import { withAuth, type AuthUser } from '@/lib/api-middleware';
import { db } from '@/lib/db';
import { MARKETPLACE_PROVIDER_SEED } from '@/lib/marketplace/marketplace-seed';

type AuthContext = { user: AuthUser; params?: Promise<Record<string, string>> };

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request: Request, context: AuthContext) => {
    const params = (await context.params) || {};
    const slug = params.slug as string;

    // Try DB first.
    let row: Awaited<ReturnType<typeof db.marketplaceProvider.findUnique>> = null;
    try {
      row = await db.marketplaceProvider.findUnique({ where: { slug } });
    } catch {
      // DB unavailable — fall back to seed.
    }

    if (row) {
      return NextResponse.json({ data: serializeDb(row) });
    }

    // Fall back to in-memory seed.
    const seed = MARKETPLACE_PROVIDER_SEED.find((p) => p.slug === slug);
    if (!seed) {
      return NextResponse.json(
        { error: 'not_found', message: `provider "${slug}" not found` },
        { status: 404 }
      );
    }
    return NextResponse.json({ data: seed, source: 'seed' });
  },
  { allowPublic: true }
);

function serializeDb(r: {
  slug: string; name: string; summary: string | null; website: string;
  docsUrl: string | null; apiUrl: string | null; category: string;
  categories: string; subcategories: string; b2b: boolean; b2c: boolean;
  freeStatus: string; freeFeatures: string | null; freeApi: boolean | null;
  oauthSupported: boolean; webhookSupported: boolean; apiKeySupported: boolean;
  sdkSupported: boolean; integrationMethod: string; pricingSource: string | null;
  lastVerifiedAt: Date | null; verificationStatus: string; isLocalTool: boolean;
  priority: number; isEnabled: boolean;
}) {
  return {
    slug: r.slug,
    name: r.name,
    summary: r.summary,
    website: r.website,
    docsUrl: r.docsUrl,
    apiUrl: r.apiUrl,
    category: r.category,
    categories: safeParseArray(r.categories),
    subcategories: safeParseArray(r.subcategories),
    b2b: r.b2b,
    b2c: r.b2c,
    freeStatus: r.freeStatus,
    freeFeatures: r.freeFeatures,
    freeApi: r.freeApi,
    oauthSupported: r.oauthSupported,
    webhookSupported: r.webhookSupported,
    apiKeySupported: r.apiKeySupported,
    sdkSupported: r.sdkSupported,
    integrationMethod: r.integrationMethod,
    pricingSource: r.pricingSource,
    lastVerifiedAt: r.lastVerifiedAt?.toISOString() || null,
    verificationStatus: r.verificationStatus,
    isLocalTool: r.isLocalTool,
    priority: r.priority,
    isEnabled: r.isEnabled,
  };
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
