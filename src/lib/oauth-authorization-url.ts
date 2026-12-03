/**
 * Provider OAuth URL construction — pure, side-effect-free.
 *
 * Pulled out of the authorize route so the protocol-correctness of the
 * authorization request can be tested without a database, a session or a
 * network call. The route keeps the state/PKCE *generation* (which touches the
 * database); this module only knows how to express a provider's documented
 * request shape.
 *
 * Everything here is registry-driven. There are no provider `if` chains for
 * scope delimiters or client parameter names, because the previous hard-coded
 * `client_id` + space-joined scopes was wrong for TikTok and Pinterest.
 */
import type { ProviderDefinition } from '@/lib/providers';

export interface AuthorizationUrlInput {
  provider: ProviderDefinition;
  clientId: string;
  redirectUri: string;
  state: string;
  /** S256 challenge. Required when the provider mandates PKCE. */
  codeChallenge?: string;
  /** Scopes to request; defaults to the provider's registry list. */
  scopes?: string[];
}

export class AuthorizationUrlError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'AuthorizationUrlError';
  }
}

/**
 * Build the provider-hosted authorization URL.
 *
 * @throws AuthorizationUrlError when the request cannot be expressed in a form
 *   the provider accepts — e.g. PKCE is mandatory but no challenge was supplied,
 *   or the provider has no authorize endpoint. Returning a URL that is known to
 *   be rejected is worse than failing here, because the operator sees a provider
 *   error page and cannot tell it from a misconfigured app.
 */
export function buildAuthorizationUrl(input: AuthorizationUrlInput): string {
  const { provider, clientId, redirectUri, state, codeChallenge } = input;

  if (!provider.authorizeUrl) {
    throw new AuthorizationUrlError(
      'no_authorize_endpoint',
      `${provider.label} does not define an OAuth authorization endpoint`,
    );
  }
  if (provider.supportsPkce && !codeChallenge) {
    throw new AuthorizationUrlError(
      'pkce_challenge_missing',
      `${provider.label} supports PKCE but no code challenge was supplied`,
    );
  }
  if (provider.pkceRequired && !provider.supportsPkce) {
    throw new AuthorizationUrlError(
      'pkce_unsupported',
      `${provider.label} requires PKCE but the registry marks it unsupported`,
    );
  }

  const url = new URL(provider.authorizeUrl);
  // TikTok names the client credential `client_key`; every other provider here
  // uses `client_id`.
  url.searchParams.set(provider.slug === 'tiktok' ? 'client_key' : 'client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);

  const scopes = input.scopes ?? provider.scopes;
  if (scopes.length > 0) {
    url.searchParams.set('scope', scopes.join(provider.scopeDelimiter));
  }

  if (provider.supportsPkce && codeChallenge) {
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
  }

  // Google only returns a refresh token on an explicit offline consent.
  if (provider.authorizeUrl.includes('accounts.google.com')) {
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('include_granted_scopes', 'true');
  }

  return url.toString();
}

/**
 * Parse the scopes actually granted at the token endpoint.
 *
 * Providers disagree about the separator and some omit the field entirely.
 * Returning `null` (not `[]`, not the requested list) is the only honest answer
 * when the field is absent — the caller must then introspect or refuse to claim
 * the permission.
 */
export function parseGrantedScopes(raw: unknown): string[] | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const scopes = trimmed.split(/[\s,]+/).filter(Boolean);
  return scopes.length > 0 ? scopes : null;
}

/** True when the provider's required core scopes are all present in `granted`. */
export function hasAllScopes(granted: string[] | null, required: string[]): boolean {
  if (!granted) return required.length === 0;
  return required.every((scope) => granted.includes(scope));
}
