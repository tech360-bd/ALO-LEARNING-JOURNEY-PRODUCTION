/**
 * POST /api/v1/integrations/{provider}/authorize
 *
 * Phase 2 of the Integration Setup Agent contract.
 *
 * Starts an OAuth Authorization Code + PKCE flow:
 *   1. Resolve the provider definition (provider must be OAuth-capable).
 *   2. Generate a random `state` token and a PKCE `code_verifier`.
 *   3. Persist both in OAuthState (10-minute TTL, single-use).
 *   4. Return the provider-hosted authorization URL.
 *
 * Response:
 *   { "authorization_url": "https://provider.example/oauth/authorize?...",
 *     "state_id": "...",
 *     "expires_at": "2025-01-01T00:10:00.000Z" }
 *
 * Security:
 *   - State is 256-bit random + stored server-side; never in the URL
 *     other than as the opaque token the provider echoes back.
 *   - PKCE code_verifier never leaves the server; the browser only
 *     sees the S256 code_challenge in the authorize URL.
 *   - The OAuthState row is consumed on first callback — replay fails.
 *   - 10-minute TTL means abandoned flows auto-expire.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSessionContext, unauthorized, badRequest, notFound, notConfigured, ok } from '@/lib/v1-middleware';
import { getProvider, resolveOAuthClientId, getCallbackUrl } from '@/lib/providers';
import { generateCodeVerifier, computeCodeChallenge, generateStateToken } from '@/lib/pkce';
import { isEngineOrConnectionError } from '@/lib/db-fallback-policy.mjs';

export const dynamic = 'force-dynamic';

const TTL_MINUTES = 10;

export async function POST(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  try {
    return await startAuthorization(request, params);
  } catch (error) {
    // Never hand the browser a provider URL for a state row that was not
    // persisted — the callback could then never validate it.
    if (isEngineOrConnectionError(error)) {
      console.error('[integrations:authorize] datastore unavailable; refusing to start OAuth');
      return NextResponse.json(
        {
          error: 'datastore_unavailable',
          hint: 'OAuth cannot start because the application database is unreachable, so the authorization state could not be stored.',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    throw error;
  }
}

async function startAuthorization(request: NextRequest, params: Promise<{ provider: string }>): Promise<NextResponse> {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();

  const { provider: providerSlug } = await params;
  const provider = getProvider(providerSlug);
  if (!provider) return notFound(`unknown provider: ${providerSlug}`);

  if (provider.authMethod === 'manual') {
    return badRequest(
      `${providerSlug} does not support OAuth — submit credentials via /api/v1/integrations/${providerSlug}/credentials`
    );
  }

  const clientId = resolveOAuthClientId(provider);
  if (!clientId) {
    return notConfigured(
      `oauth:${providerSlug}`,
      `set ${provider.clientIdEnv} and ${provider.clientSecretEnv} in .env to enable OAuth for ${provider.label}`
    );
  }

  // Build PKCE + state
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = provider.supportsPkce ? computeCodeChallenge(codeVerifier) : '';
  const stateToken = generateStateToken();
  const callbackUrl = getCallbackUrl(providerSlug);
  let callbackOrigin: URL;
  try {
    callbackOrigin = new URL(callbackUrl);
  } catch {
    return notConfigured('oauth_redirect_uri', 'set NEXT_PUBLIC_SITE_URL to the externally reachable application origin before starting OAuth');
  }
  if (process.env.NODE_ENV === 'production' && callbackOrigin.protocol !== 'https:') {
    return notConfigured('oauth_redirect_uri', 'OAuth callbacks require an HTTPS NEXT_PUBLIC_SITE_URL in production');
  }
  const expiresAt = new Date(Date.now() + TTL_MINUTES * 60 * 1000);

  // Persist OAuthState (single-use)
  const oauthState = await db.oAuthState.create({
    data: {
      companyId: ctx.companyId,
      userId: ctx.userId,
      provider: providerSlug,
      state: stateToken,
      codeVerifier,
      redirectUri: callbackUrl,
      scopes: JSON.stringify(provider.scopes),
      expiresAt,
    },
  });

  // Build the provider's authorize URL
  const authorizeUrl = new URL(provider.authorizeUrl!);
  authorizeUrl.searchParams.set(providerSlug === 'tiktok' ? 'client_key' : 'client_id', clientId);
  authorizeUrl.searchParams.set('redirect_uri', callbackUrl);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('state', stateToken);
  if (provider.scopes.length > 0) {
    authorizeUrl.searchParams.set('scope', provider.scopes.join(' '));
  }
  if (provider.supportsPkce) {
    authorizeUrl.searchParams.set('code_challenge', codeChallenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
  }
  if (provider.authorizeUrl?.includes('accounts.google.com')) {
    authorizeUrl.searchParams.set('access_type', 'offline');
    authorizeUrl.searchParams.set('prompt', 'consent');
    authorizeUrl.searchParams.set('include_granted_scopes', 'true');
  }

  // Create a pending Integration row so the agent can poll its status
  await db.integration.upsert({
    where: { companyId_provider: { companyId: ctx.companyId, provider: providerSlug } },
    update: { status: 'pending', currentStateId: oauthState.id, grantedScopes: '[]', selectedResources: '[]', updatedBy: ctx.userId },
    create: {
      companyId: ctx.companyId,
      provider: providerSlug,
      authMethod: 'oauth',
      status: 'pending',
      grantedScopes: '[]',
      selectedResources: '[]',
      currentStateId: oauthState.id,
      createdBy: ctx.userId,
      updatedBy: ctx.userId,
    },
  });

  return ok({
    authorization_url: authorizeUrl.toString(),
    state_id: oauthState.id,
    expires_at: expiresAt.toISOString(),
    provider: providerSlug,
    pkce_enabled: provider.supportsPkce,
    redirect_uri: callbackUrl,
  });
}
