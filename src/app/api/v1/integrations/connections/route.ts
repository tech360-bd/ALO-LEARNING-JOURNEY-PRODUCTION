/**
 * GET /api/v1/integrations/connections
 *
 * The canonical connection ledger for the dashboard. Every view that shows a
 * "connected account" must read from here — the legacy `SocialAccount` and
 * `ToolConnection` tables are historical records, not evidence that a provider
 * token works right now.
 *
 * What it reports, per provider:
 *   - whether this deployment can even start OAuth for it (client credentials)
 *   - the stored connection status, scopes the provider actually confirmed,
 *     core scopes still missing, token expiry / refresh support
 *   - the resources discovery found and which ones the administrator selected
 *   - a masked credential hint (never a token)
 *
 * `verified` is true only when the provider confirmed the identity and the
 * required permissions AND the administrator selected an accessible resource.
 * Nothing in this response is inferred from a rendered button.
 */
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { getSessionContext, unauthorized, ok } from '@/lib/v1-middleware';
import {
  getProvider,
  listProviders,
  resolveOAuthClientId,
  resolveOAuthClientSecret,
} from '@/lib/providers';
import { missingCoreScopes } from '@/lib/social/scope-verification';

export const dynamic = 'force-dynamic';

function safeJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();

  const [integrations, requirementEnv] = await Promise.all([
    db.integration.findMany({
      where: { companyId: ctx.companyId },
      include: {
        secrets: { select: { kind: true, maskedValue: true, rotatedAt: true } },
        resources: {
          select: { id: true, type: true, resourceId: true, name: true, permission: true, selected: true, status: true, discoveredAt: true },
          orderBy: { discoveredAt: 'desc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    Promise.resolve(
      listProviders().map((provider) => ({
        slug: provider.slug,
        label: provider.label,
        category: provider.category,
        authMethod: provider.authMethod,
        docsUrl: provider.docsUrl,
        requested_scopes: provider.scopes,
        client_id_configured: Boolean(resolveOAuthClientId(provider)),
        client_secret_configured: Boolean(resolveOAuthClientSecret(provider)),
        // A provider is only startable when the registry says OAuth is possible
        // AND this deployment actually holds client credentials for it.
        configured:
          provider.authMethod === 'manual'
            ? true
            : Boolean(resolveOAuthClientId(provider) && resolveOAuthClientSecret(provider)),
      }))
    ),
  ]);

  const connections = integrations.map((integration) => {
    const provider = getProvider(integration.provider);
    const grantedScopes = safeJsonArray(integration.grantedScopes);
    const selectedResources = integration.resources.filter((r) => r.selected);
    const missing = missingCoreScopes(integration.provider, grantedScopes);
    const credentialMask: Record<string, string> = {};
    for (const secret of integration.secrets) {
      credentialMask[secret.kind] = secret.maskedValue || '****';
    }

    const hasCredential = integration.secrets.some((s) => s.kind === 'access_token');
    const verified =
      integration.status === 'connected' &&
      hasCredential &&
      missing.length === 0 &&
      selectedResources.length > 0;

    // Reasons are what the UI shows instead of a green badge. They are derived
    // from stored facts, never from a successful render.
    const blockers: string[] = [];
    if (integration.status === 'pending') blockers.push('authorization_pending');
    if (integration.status === 'action_required') blockers.push('provider_verification_required');
    if (integration.status === 'expired') blockers.push('token_expired');
    if (integration.status === 'revoked') blockers.push('authorization_revoked');
    if (integration.status === 'error') blockers.push('connection_error');
    if (!hasCredential && integration.authMethod === 'oauth') blockers.push('no_stored_credential');
    if (missing.length > 0) blockers.push('missing_core_scopes');
    if (selectedResources.length === 0 && integration.resources.length > 0) blockers.push('no_resource_selected');
    if (integration.resources.length === 0 && hasCredential && integration.status !== 'pending') {
      blockers.push('resources_not_discovered');
    }

    return {
      connection_id: integration.id,
      provider: integration.provider,
      provider_label: provider?.label ?? integration.provider,
      auth_method: integration.authMethod,
      status: integration.status,
      verified,
      blockers,
      granted_scopes: grantedScopes,
      missing_core_scopes: missing,
      requested_scopes: provider?.scopes ?? [],
      token_expires_at: integration.tokenExpiresAt?.toISOString() ?? null,
      refresh_supported: integration.refreshSupported,
      last_validated_at: integration.lastValidatedAt?.toISOString() ?? null,
      updated_at: integration.updatedAt.toISOString(),
      credential_mask: credentialMask,
      resources: integration.resources.map((r) => ({
        id: r.id,
        type: r.type,
        resource_id: r.resourceId,
        name: r.name,
        permission: r.permission,
        selected: r.selected,
        status: r.status,
      })),
      selected_resource_count: selectedResources.length,
    };
  });

  return ok({
    // Only OAuth-capable providers belong in the social connection UI.
    providers: requirementEnv.filter((p) => p.authMethod !== 'manual'),
    connections,
    summary: {
      total: connections.length,
      verified: connections.filter((c) => c.verified).length,
      action_required: connections.filter((c) => !c.verified && c.status !== 'revoked').length,
      revoked: connections.filter((c) => c.status === 'revoked').length,
    },
  });
}
