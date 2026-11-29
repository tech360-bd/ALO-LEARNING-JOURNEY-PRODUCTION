/**
 * Super Admin — single-provider CRUD.
 *
 * PATCH  /api/v1/admin/marketplace/providers/[slug]   edit metadata
 * DELETE /api/v1/admin/marketplace/providers/[slug]   delete provider
 *
 * Auth: super_admin only. Editing the slug is NOT allowed (it's the stable
 * canonical key referenced by project access + connections). Verification
 * status + free-status updates write an audit entry.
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

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const { slug } = await params;
  const body = await request.json().catch(() => null);
  if (!body) return badRequest('JSON body required');

  const existing = await db.marketplaceProvider.findUnique({ where: { slug } });
  if (!existing) return notFound(`provider "${slug}" not found`);

  // Slug is immutable — it's the canonical key.
  if (body.slug !== undefined && body.slug !== slug) {
    return badRequest('slug is immutable; delete and re-create to change it');
  }

  if (body.category !== undefined && !isValidCategory(body.category)) {
    return badRequest(`invalid category "${body.category}"`);
  }
  if (body.freeStatus !== undefined && !isValidFreeStatus(body.freeStatus)) {
    return badRequest(`invalid freeStatus "${body.freeStatus}"`);
  }
  if (body.integrationMethod !== undefined && !isValidIntegrationMethod(body.integrationMethod)) {
    return badRequest(`invalid integrationMethod "${body.integrationMethod}"`);
  }

  const updated = await db.marketplaceProvider.update({
    where: { slug },
    data: {
      name: body.name ?? existing.name,
      summary: body.summary ?? existing.summary,
      website: body.website ?? existing.website,
      docsUrl: body.docsUrl ?? existing.docsUrl,
      apiUrl: body.apiUrl ?? existing.apiUrl,
      category: body.category ?? existing.category,
      categories: body.categories ? JSON.stringify(body.categories) : existing.categories,
      subcategories: body.subcategories ? JSON.stringify(body.subcategories) : existing.subcategories,
      b2b: body.b2b ?? existing.b2b,
      b2c: body.b2c ?? existing.b2c,
      freeStatus: body.freeStatus ?? existing.freeStatus,
      freeFeatures: body.freeFeatures ?? existing.freeFeatures,
      freeApi: body.freeApi ?? existing.freeApi,
      oauthSupported: body.oauthSupported ?? existing.oauthSupported,
      webhookSupported: body.webhookSupported ?? existing.webhookSupported,
      apiKeySupported: body.apiKeySupported ?? existing.apiKeySupported,
      sdkSupported: body.sdkSupported ?? existing.sdkSupported,
      integrationMethod: body.integrationMethod ?? existing.integrationMethod,
      pricingSource: body.pricingSource ?? existing.pricingSource,
      lastVerifiedAt: body.lastVerifiedAt ? new Date(body.lastVerifiedAt) : existing.lastVerifiedAt,
      verificationStatus: body.verificationStatus ?? existing.verificationStatus,
      isLocalTool: body.isLocalTool ?? existing.isLocalTool,
      priority: body.priority ?? existing.priority,
      isEnabled: body.isEnabled ?? existing.isEnabled,
      updatedBy: ctx.userId,
    },
  });

  // If verification posture changed, audit it.
  const verifyChanged =
    body.verificationStatus && body.verificationStatus !== existing.verificationStatus;

  await db.marketplaceAuditLog.create({
    data: {
      providerId: updated.id,
      action: verifyChanged ? 'provider_verify' : 'provider_edit',
      outcome: 'success',
      message: verifyChanged
        ? `verification status → ${body.verificationStatus}`
        : `metadata edited`,
      actorUserId: ctx.userId,
      actorRole: 'super_admin',
    },
  });

  return ok({ slug: updated.slug, name: updated.name });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  if (!ctx.isSuperAdmin) return forbidden('super_admin role required');

  const { slug } = await params;
  const existing = await db.marketplaceProvider.findUnique({ where: { slug } });
  if (!existing) return notFound(`provider "${slug}" not found`);

  await db.marketplaceProvider.delete({ where: { slug } });

  await db.marketplaceAuditLog.create({
    data: {
      action: 'provider_delete',
      outcome: 'success',
      message: `provider "${slug}" deleted`,
      actorUserId: ctx.userId,
      actorRole: 'super_admin',
    },
  });

  return ok({ deleted: slug });
}
