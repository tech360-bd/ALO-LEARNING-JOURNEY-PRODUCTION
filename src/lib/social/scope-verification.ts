/**
 * Provider scope + identity verification.
 *
 * An authorization-code exchange proves that a token was issued. It does NOT
 * prove which permissions the administrator actually granted, nor which
 * account the token belongs to. Some providers echo `scope` in the token
 * response; others (Meta, LinkedIn, Pinterest) omit it or return it only for
 * a subset of permissions. Treating the *requested* scope list as granted is
 * exactly the false-success bug this module exists to prevent.
 *
 * Every network call goes through `requestProviderJson`, which enforces HTTPS,
 * public DNS, no redirects, a timeout and a bounded response body. Nothing
 * here logs or returns a token.
 */
import { getProvider, resolveOAuthClientId } from '@/lib/providers';
import { requestProviderJson } from '@/lib/provider-http';

export interface ScopeVerification {
  /** Scopes the provider itself confirmed. `null` = the provider exposes no introspection. */
  scopes: string[] | null;
  /** Where the confirmation came from, for the audit log. */
  source: 'token_response' | 'provider_introspection' | 'unavailable';
  /** Provider-confirmed account identity, when the provider exposes it. */
  identity: { id: string | null; name: string | null; handle: string | null } | null;
  detail: string;
}

/** Scopes required for this product's core read+publish path per provider. */
export const CORE_CONNECTION_SCOPES: Record<string, string[]> = {
  google: ['https://www.googleapis.com/auth/webmasters.readonly'],
  youtube: [
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/youtube.upload',
  ],
  meta: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
  linkedin: ['r_organization_social', 'w_organization_social'],
  x: ['tweet.read', 'users.read', 'tweet.write'],
  tiktok: ['user.info.basic', 'video.publish'],
  pinterest: ['boards:read', 'pins:write'],
  threads: ['threads_basic', 'threads_content_publish'],
  telegram: [],
  hubspot: ['contacts'],
  stripe: ['read_only'],
  shopify: ['read_products'],
};

export function coreScopesFor(providerSlug: string): string[] {
  return CORE_CONNECTION_SCOPES[providerSlug] ?? [];
}

export function missingCoreScopes(providerSlug: string, granted: string[]): string[] {
  return coreScopesFor(providerSlug).filter((scope) => !granted.includes(scope));
}

function splitScopes(raw: unknown): string[] | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  return raw.split(/[\s,]+/).filter(Boolean);
}

/**
 * Resolve the scopes the provider actually granted, plus the account identity.
 *
 * `tokenScope` is the `scope` field from the token response (authoritative when
 * present). When it is absent we ask the provider's introspection API; when the
 * provider has neither, we return `scopes: null` and the caller must keep the
 * connection in `action_required` rather than assuming the requested list.
 */
export async function verifyProviderGrant(params: {
  provider: string;
  accessToken: string;
  tokenScope?: unknown;
}): Promise<ScopeVerification> {
  const provider = getProvider(params.provider);
  if (!provider) {
    return { scopes: null, source: 'unavailable', identity: null, detail: `unknown provider ${params.provider}` };
  }

  const fromToken = splitScopes(params.tokenScope);

  switch (params.provider) {
    case 'google':
    case 'youtube': {
      const introspection = await googleTokenInfo(params.accessToken);
      const scopes = introspection.scopes ?? fromToken;
      return {
        scopes,
        source: introspection.scopes ? 'provider_introspection' : fromToken ? 'token_response' : 'unavailable',
        identity: introspection.identity,
        detail: introspection.detail,
      };
    }
    case 'meta': {
      const introspection = await metaIdentityAndPermissions(params.accessToken);
      return {
        scopes: introspection.scopes ?? fromToken,
        source: introspection.scopes ? 'provider_introspection' : fromToken ? 'token_response' : 'unavailable',
        identity: introspection.identity,
        detail: introspection.detail,
      };
    }
    case 'x': {
      const identity = await xIdentity(params.accessToken);
      return {
        scopes: fromToken,
        source: fromToken ? 'token_response' : 'unavailable',
        identity,
        detail: fromToken
          ? 'X returned the granted scope list in the token response.'
          : 'X returned no scope list; re-authorize and check the app permissions in the developer portal.',
      };
    }
    case 'tiktok': {
      const identity = await tiktokIdentity(params.accessToken);
      return {
        scopes: fromToken,
        source: fromToken ? 'token_response' : 'unavailable',
        identity,
        detail: fromToken
          ? 'TikTok returned the granted scope list in the token response.'
          : 'TikTok returned no scope list; confirm the app scope audit in the developer portal.',
      };
    }
    case 'pinterest': {
      const identity = await pinterestIdentity(params.accessToken);
      return {
        scopes: fromToken,
        source: fromToken ? 'token_response' : 'unavailable',
        identity,
        detail: fromToken
          ? 'Pinterest returned the granted scope list in the token response.'
          : 'Pinterest returned no scope list; verify app permissions in the developer portal.',
      };
    }
    case 'threads': {
      // The Threads token endpoint returns only access_token/user_id; it does
      // not echo `scope`, so requested threads_* permissions must never be
      // promoted to granted. Identity is provider-confirmed via /me, which also
      // proves the token is live.
      const identity = await threadsIdentity(params.accessToken);
      return {
        scopes: fromToken,
        source: fromToken ? 'token_response' : 'unavailable',
        identity,
        detail: fromToken
          ? 'Threads returned the granted scope list.'
          : 'Threads returned no scope list; required threads_* permissions stay unverified until App Review grants them.',
      };
    }
    case 'linkedin': {
      const identity = await linkedinIdentity(params.accessToken);
      return {
        scopes: fromToken,
        source: fromToken ? 'token_response' : 'unavailable',
        identity,
        detail: fromToken
          ? 'LinkedIn returned the granted scope list in the token response.'
          : 'LinkedIn exposes no scope introspection endpoint; scopes are unverified until a provider call proves them.',
      };
    }
    default: {
      return {
        scopes: fromToken,
        source: fromToken ? 'token_response' : 'unavailable',
        identity: null,
        detail: fromToken ? 'Granted scopes came from the token response.' : 'Provider exposes no scope introspection.',
      };
    }
  }
}

async function googleTokenInfo(accessToken: string): Promise<{
  scopes: string[] | null;
  identity: { id: string | null; name: string | null; handle: string | null } | null;
  detail: string;
}> {
  try {
    const res = await requestProviderJson('https://oauth2.googleapis.com/tokeninfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: `access_token=${encodeURIComponent(accessToken)}`,
      timeoutMs: 10_000,
    });
    if (res.status !== 200 || !res.data || typeof res.data !== 'object') {
      return { scopes: null, identity: null, detail: `Google token introspection returned HTTP ${res.status}` };
    }
    const data = res.data as Record<string, unknown>;
    const expectedAud = resolveOAuthClientId(getProvider('google') ?? getProvider('youtube')!);
    if (expectedAud && typeof data.aud === 'string' && data.aud !== expectedAud) {
      return { scopes: null, identity: null, detail: 'Google token audience does not match this application' };
    }
    return {
      scopes: splitScopes(data.scope),
      identity: {
        id: typeof data.sub === 'string' ? data.sub : null,
        name: typeof data.email === 'string' ? data.email : null,
        handle: null,
      },
      detail: 'Google confirmed the granted scopes with tokeninfo.',
    };
  } catch (error) {
    return {
      scopes: null,
      identity: null,
      detail: `Google token introspection failed: ${error instanceof Error ? error.message : 'network error'}`,
    };
  }
}

async function metaIdentityAndPermissions(accessToken: string): Promise<{
  scopes: string[] | null;
  identity: { id: string | null; name: string | null; handle: string | null } | null;
  detail: string;
}> {
  try {
    const perms = await requestProviderJson('https://graph.facebook.com/v19.0/me/permissions', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    });
    if (perms.status !== 200 || !perms.data || typeof perms.data !== 'object') {
      return { scopes: null, identity: null, detail: `Meta permission lookup returned HTTP ${perms.status}` };
    }
    const rows = Array.isArray((perms.data as Record<string, unknown>).data)
      ? ((perms.data as Record<string, unknown>).data as Array<Record<string, unknown>>)
      : [];
    const granted = rows
      .filter((row) => row.status === 'granted' && typeof row.permission === 'string')
      .map((row) => String(row.permission));

    let identity: { id: string | null; name: string | null; handle: string | null } | null = null;
    const me = await requestProviderJson('https://graph.facebook.com/v19.0/me?fields=id,name', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    }).catch(() => null);
    if (me && me.status === 200 && me.data && typeof me.data === 'object') {
      const meData = me.data as Record<string, unknown>;
      identity = {
        id: typeof meData.id === 'string' ? meData.id : null,
        name: typeof meData.name === 'string' ? meData.name : null,
        handle: null,
      };
    }

    return {
      scopes: granted,
      identity,
      detail: `Meta confirmed ${granted.length} granted permission(s) via /me/permissions.`,
    };
  } catch (error) {
    return {
      scopes: null,
      identity: null,
      detail: `Meta permission lookup failed: ${error instanceof Error ? error.message : 'network error'}`,
    };
  }
}

async function xIdentity(accessToken: string) {
  try {
    const res = await requestProviderJson('https://api.twitter.com/2/users/me', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    });
    if (res.status !== 200) return null;
    const data = (res.data ?? {}) as Record<string, any>;
    return {
      id: data.data?.id ? String(data.data.id) : null,
      name: data.data?.name ? String(data.data.name) : null,
      handle: data.data?.username ? String(data.data.username) : null,
    };
  } catch {
    return null;
  }
}

async function tiktokIdentity(accessToken: string) {
  try {
    const res = await requestProviderJson('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    });
    if (res.status !== 200) return null;
    const data = (res.data ?? {}) as Record<string, any>;
    return {
      id: data.data?.user?.open_id ? String(data.data.user.open_id) : null,
      name: data.data?.user?.display_name ? String(data.data.user.display_name) : null,
      handle: data.data?.user?.username ? String(data.data.user.username) : null,
    };
  } catch {
    return null;
  }
}

async function pinterestIdentity(accessToken: string) {
  try {
    const res = await requestProviderJson('https://api.pinterest.com/v5/user_account', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    });
    if (res.status !== 200) return null;
    const data = (res.data ?? {}) as Record<string, any>;
    return {
      id: data.id ? String(data.id) : data.username ? String(data.username) : null,
      name: data.business_name ? String(data.business_name) : null,
      handle: data.username ? String(data.username) : null,
    };
  } catch {
    return null;
  }
}

async function threadsIdentity(accessToken: string) {
  try {
    const res = await requestProviderJson('https://graph.threads.net/v1.0/me?fields=id,username', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    });
    if (res.status !== 200) return null;
    const data = (res.data ?? {}) as Record<string, any>;
    if (!data.id) return null;
    return {
      id: String(data.id),
      name: null,
      handle: typeof data.username === 'string' ? data.username : null,
    };
  } catch {
    return null;
  }
}

async function linkedinIdentity(accessToken: string) {
  try {
    const res = await requestProviderJson('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      timeoutMs: 10_000,
    });
    if (res.status !== 200) return null;
    const data = (res.data ?? {}) as Record<string, any>;
    return {
      id: data.sub ? String(data.sub) : null,
      name: data.name ? String(data.name) : null,
      handle: data.email ? String(data.email) : null,
    };
  } catch {
    return null;
  }
}
