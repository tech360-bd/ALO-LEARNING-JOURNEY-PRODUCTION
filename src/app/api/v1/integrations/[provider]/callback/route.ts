/**
 * GET /api/v1/integrations/{provider}/callback
 *
 * OAuth Authorization Code callback. The provider sends the user back
 * here with `?code=<authorization_code>&state=<state_token>` (and
 * optionally `&error=...` if the user denied consent).
 *
 * Security:
 *   - Atomically claims OAuthState (`consumed: false -> true`, unexpired)
 *     BEFORE calling the provider's token endpoint, preventing replay races.
 *   - Enforces timeout, redirect: 'error', and bounded reads on token exchange.
 *   - Uses NEXT_PUBLIC_SITE_URL / NEXT_PUBLIC_APP_URL for browser redirects so
 *     reverse-proxied internal origins (e.g. 127.0.0.1:3061) never leak.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getProvider, resolveOAuthClientId, resolveOAuthClientSecret, getCallbackUrl } from '@/lib/providers';
import { validateStateToken } from '@/lib/pkce';
import { encryptSecret, maskSecret } from '@/lib/vault';
import { emitEvent } from '@/lib/events';
import { validateShopifyShopDomain } from '@/lib/provider-http';
import { readLimitedStream } from '@/lib/read-limited-stream.mjs';
import { missingCoreScopes, verifyProviderGrant } from '@/lib/social/scope-verification';
import { isEngineOrConnectionError } from '@/lib/db-fallback-policy.mjs';

export const dynamic = 'force-dynamic';

function buildCallbackRedirect(request: NextRequest, relativeTarget: string): NextResponse {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim();
  let origin: string | null = null;
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || process.env.NODE_ENV !== 'production') origin = parsed.origin;
    } catch {
      origin = null;
    }
  }
  const targetUrl = origin ? new URL(relativeTarget, origin) : new URL(relativeTarget, request.url);
  const res = NextResponse.redirect(targetUrl);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

function popupCompletion(provider: string, stateId: string, status = 'authorization_returned'): NextResponse | null {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim();
  let origin: string;
  try {
    const parsed = new URL(configured);
    if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') return null;
    origin = parsed.origin;
  } catch {
    return null;
  }
  const data = JSON.stringify({ type: 'alo-oauth-complete', provider, state_id: stateId, status }).replace(/</g, '\\u003c');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Authorization ${status}</title></head><body><p>Authorization ${status}. Account and permissions still require verification. You may close this window.</p><script>if(window.opener){window.opener.postMessage(${data},${JSON.stringify(origin)});setTimeout(()=>window.close(),150);}</script></body></html>`;
  const response = new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'none'; base-uri 'none'; frame-ancestors 'none'`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
  return response;
}

/**
 * Datastore outages are reported as such. Without this, an unreachable database
 * surfaced as an opaque 500 and the administrator was told nothing actionable
 * after granting consent at the provider.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  try {
    return await handleCallback(request, params);
  } catch (error) {
    if (isEngineOrConnectionError(error)) {
      console.error('[integrations:callback] datastore unavailable during OAuth callback');
      const res = NextResponse.json(
        {
          error: 'datastore_unavailable',
          message:
            'The OAuth callback could not be completed because the application database is unreachable. No connection state was changed.',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
      return res;
    }
    console.error('[integrations:callback] unexpected failure', error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { error: 'callback_failed', message: 'The OAuth callback failed unexpectedly. No connection is active.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

async function handleCallback(request: NextRequest, params: Promise<{ provider: string }>): Promise<NextResponse> {
  const { provider: providerSlug } = await params;
  // Land back on the connection surface that started the flow. Every non-popup
  // path (blocked popups, cancelled consent, expired state) redirects here, and
  // the dashboard reads `?view=` to open this view — otherwise the operator is
  // dropped on the default view with no route back to the provider they chose.
  const redirectBase = '/dashboard?view=social-accounts';
  const safeProvider = encodeURIComponent(providerSlug);
  const provider = getProvider(providerSlug);
  if (!provider) {
    return buildCallbackRedirect(request, `${redirectBase}&error=unknown_provider`);
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');
  const errorDesc = url.searchParams.get('error_description');

  // User denied consent. Consume only a matching, live state and return a
  // state-correlated cancellation message to the popup opener.
  if (error) {
    if (state) {
      const cancelledState = await db.oAuthState.findUnique({ where: { state } });
      if (cancelledState && cancelledState.provider === providerSlug && !cancelledState.consumed && cancelledState.expiresAt.getTime() >= Date.now()) {
        const consumed = await db.oAuthState.updateMany({
          where: { id: cancelledState.id, consumed: false, expiresAt: { gt: new Date() } },
          data: { consumed: true },
        });
        if (consumed.count === 1) return popupCompletion(providerSlug, cancelledState.id, 'cancelled') ?? buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=cancelled`);
      }
    }
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=${encodeURIComponent(error)}&desc=${encodeURIComponent((errorDesc || '').slice(0, 200))}`);
  }
  if (!code || !state) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=missing_params`);
  }

  // Find the OAuthState row by state token (and verify it's valid)
  const oauthState = await db.oAuthState.findUnique({ where: { state } });
  if (!oauthState || oauthState.provider !== providerSlug) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=invalid_state`);
  }
  if (oauthState.consumed) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=state_consumed`);
  }
  if (oauthState.expiresAt.getTime() < Date.now()) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=state_expired`);
  }

  if (!validateStateToken(oauthState.state, state)) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=state_mismatch`);
  }

  // Resolve OAuth client credentials
  const clientId = resolveOAuthClientId(provider);
  const clientSecret = resolveOAuthClientSecret(provider);
  if (!clientId || !clientSecret) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=client_not_configured`);
  }

  // Atomically claim the single-use OAuthState BEFORE hitting the external token endpoint
  const claimed = await db.oAuthState.updateMany({
    where: {
      id: oauthState.id,
      consumed: false,
      expiresAt: { gt: new Date() },
    },
    data: { consumed: true },
  });
  if (claimed.count !== 1) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=state_consumed`);
  }

  let tokenUrl = provider.tokenUrl!;
  if (tokenUrl.includes('{shop}')) {
    const rawShop = url.searchParams.get('shop') || '';
    try {
      const validShop = validateShopifyShopDomain(rawShop);
      tokenUrl = tokenUrl.replace('{shop}', validShop);
    } catch {
      return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=invalid_shop`);
    }
  }

  // Provider-specific confidential-client exchange. Tokens remain server-side.
  // TikTok uses client_key, Pinterest/X use HTTP Basic, while Google/Meta/
  // LinkedIn use form credentials. This avoids a single incorrect protocol.
  const redirectUri = oauthState.redirectUri || getCallbackUrl(providerSlug);
  const tokenBody = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    ...(provider.supportsPkce ? { code_verifier: oauthState.codeVerifier } : {}),
  });
  const tokenHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
  };
  // The registry decides, not the slug. A provider that authenticates the
  // confidential client with HTTP Basic rejects a body client_secret (Pinterest,
  // X) and TikTok names the pair client_key. Anything else uses form credentials.
  if (provider.usesBasicAuthForToken) {
    tokenHeaders.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
  } else if (providerSlug === 'tiktok') {
    tokenBody.set('client_key', clientId);
    tokenBody.set('client_secret', clientSecret);
  } else {
    tokenBody.set('client_id', clientId);
    tokenBody.set('client_secret', clientSecret);
  }

  let tokenRes: Response;
  try {
    tokenRes = await fetch(tokenUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
      headers: tokenHeaders,
      body: tokenBody,
    });
  } catch (err) {
    console.error(`[integrations:${providerSlug}] token exchange network error`, err instanceof Error ? err.message : String(err));
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=token_exchange`);
  }

  const rawTokenBody = await readLimitedStream(tokenRes.body, 256 * 1024).catch(() => Buffer.alloc(0));
  if (!tokenRes.ok) {
    const detail = rawTokenBody.toString('utf8');
    console.error(`[integrations:${providerSlug}] token exchange failed`, tokenRes.status, detail.slice(0, 200));
    await db.integrationLog.create({
      data: {
        integration: { connect: { companyId_provider: { companyId: oauthState.companyId, provider: providerSlug } } },
        action: 'callback',
        outcome: 'failure',
        message: `token_exchange_failed: HTTP ${tokenRes.status}`,
        actorUserId: oauthState.userId,
        source: 'api',
      },
    }).catch(() => undefined);
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=token_exchange`);
  }

  let tokens: Record<string, unknown>;
  try {
    tokens = JSON.parse(rawTokenBody.toString('utf8')) as Record<string, unknown>;
  } catch {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=token_exchange`);
  }
  let accessToken = typeof tokens.access_token === 'string' ? tokens.access_token : '';
  let refreshToken = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : undefined;
  let expiresIn = typeof tokens.expires_in === 'number' ? tokens.expires_in : undefined;

  if (!accessToken) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=no_access_token`);
  }

  // Some providers hand back only a short-lived token and require a second
  // server-to-server call for the long-lived one (Threads: 1 hour → 60 days).
  // Persisting the 1-hour token would produce a connection that dies in an hour
  // with no refresh path, so the upgrade happens here and a failure is reported
  // as a token exchange failure rather than a successful connection.
  if (provider.longLivedToken) {
    const upgradeUrl = new URL(provider.longLivedToken.url);
    upgradeUrl.searchParams.set('grant_type', provider.longLivedToken.grantType);
    upgradeUrl.searchParams.set('access_token', accessToken);
    if (provider.longLivedToken.requiresClientSecret) {
      upgradeUrl.searchParams.set('client_secret', clientSecret);
    }
    try {
      const upgradeRes = await fetch(upgradeUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(15_000),
        redirect: 'error',
        headers: { Accept: 'application/json' },
      });
      const upgradeRaw = await readLimitedStream(upgradeRes.body, 256 * 1024).catch(() => Buffer.alloc(0));
      const upgraded = (() => {
        try {
          return JSON.parse(upgradeRaw.toString('utf8')) as Record<string, unknown>;
        } catch {
          return {} as Record<string, unknown>;
        }
      })();
      if (!upgradeRes.ok || typeof upgraded.access_token !== 'string') {
        console.error(`[integrations:${providerSlug}] long-lived token exchange failed`, upgradeRes.status);
        return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=token_exchange`);
      }
      accessToken = upgraded.access_token;
      if (typeof upgraded.expires_in === 'number') expiresIn = upgraded.expires_in;
      // A long-lived token that carries a refresh token supersedes the original.
      if (typeof upgraded.refresh_token === 'string' && upgraded.refresh_token) {
        refreshToken = upgraded.refresh_token;
      }
    } catch {
      return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=token_exchange`);
    }
  }

  // Requested scopes are not evidence of granted scopes. Ask the provider what
  // it actually granted (and who the token belongs to) before writing any of it.
  const verification = await verifyProviderGrant({
    provider: providerSlug,
    accessToken,
    tokenScope: tokens.scope,
  });
  const grantedScopes: string[] = verification.scopes ?? [];
  const missingScopes = missingCoreScopes(providerSlug, grantedScopes);
  // Authorisation alone never means "connected": the administrator still has to
  // select and verify a provider resource. Missing core permissions stay
  // action_required so the dashboard can say so honestly.
  const nextStatus = 'action_required';

  // Encrypt + persist secrets
  const integration = await db.integration.findFirst({
    where: { companyId: oauthState.companyId, provider: providerSlug },
  });
  if (!integration) {
    return buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&error=integration_not_found`);
  }

  const accessEncrypted = encryptSecret(accessToken);
  await db.integrationSecret.upsert({
    where: { integrationId_kind: { integrationId: integration.id, kind: 'access_token' } },
    update: { ciphertext: accessEncrypted.ciphertext, keyVersion: accessEncrypted.keyVersion, maskedValue: maskSecret(accessToken), rotatedAt: new Date() },
    create: { integrationId: integration.id, kind: 'access_token', ...accessEncrypted, maskedValue: maskSecret(accessToken) },
  });

  if (refreshToken) {
    const refreshEncrypted = encryptSecret(refreshToken);
    await db.integrationSecret.upsert({
      where: { integrationId_kind: { integrationId: integration.id, kind: 'refresh_token' } },
      update: { ciphertext: refreshEncrypted.ciphertext, keyVersion: refreshEncrypted.keyVersion, maskedValue: maskSecret(refreshToken), rotatedAt: new Date() },
      create: { integrationId: integration.id, kind: 'refresh_token', ...refreshEncrypted, maskedValue: maskSecret(refreshToken) },
    });
  }

  // Mark integration connected (OAuthState was already atomically claimed above)
  await db.$transaction([
    db.integration.update({
      where: { id: integration.id },
      data: {
        // Authorization-code exchange only proves token issuance. Provider
        // identity, resource selection, and permission verification remain
        // outstanding until the administrator confirms a resource.
        status: nextStatus,
        authMethod: 'oauth',
        grantedScopes: JSON.stringify(grantedScopes),
        tokenExpiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000) : null,
        refreshSupported: !!refreshToken,
        currentStateId: null,
        lastValidatedAt: new Date(),
        updatedBy: oauthState.userId,
      },
    }),
    db.integrationLog.create({
      data: {
        integrationId: integration.id,
        action: 'callback',
        outcome: 'success',
        message: `authorization code exchanged; confirmed_scopes=${grantedScopes.length} via ${verification.source}; missing_core_scopes=${missingScopes.length}; identity=${
          verification.identity?.id ? 'confirmed' : 'unconfirmed'
        }; resource selection required`,
        actorUserId: oauthState.userId,
        source: 'api',
      },
    }),
  ]);

  // Fire event so notifications, audit log, and webhooks fire
  await emitEvent({
    type: 'integration.connected',
    companyId: oauthState.companyId,
    userId: oauthState.userId,
    resource: 'integration',
    resourceId: integration.id,
    metadata: {
      provider: providerSlug,
      scopes: grantedScopes,
      scope_source: verification.source,
      missing_core_scopes: missingScopes,
      resource_selection_required: true,
    },
  });

  return popupCompletion(providerSlug, oauthState.id) ?? buildCallbackRedirect(request, `${redirectBase}&provider=${safeProvider}&status=authorization_returned`);
}
