/**
 * Real connection test for a marketplace tool credential.
 *
 * The Integrations view used to PATCH `status: 'active'` after storing whatever
 * the user typed, so "Connected" meant "a form was submitted". This module makes
 * one bounded, SSRF-guarded HTTP call to a documented, per-tool health endpoint
 * and reports exactly what happened.
 *
 * Tools without a documented credential-free probe endpoint are reported as
 * `no_probe_defined` — they stay `credentials_submitted`, never `active`.
 * Nothing here writes a token to logs or to the response.
 */
import { requestProviderJson } from '@/lib/provider-http';
import { decryptSecret } from '@/lib/vault';

export interface ToolConnectionTestResult {
  ok: boolean;
  detail: string;
  httpStatus: number | null;
}

type ProbeSpec = {
  /** Documented endpoint that returns 200 only for a valid credential. */
  url: string;
  /** Credential key holding the secret, and how it is presented. */
  credentialKeys: string[];
  apply: (secret: string, extra: Record<string, string>) => { headers: Record<string, string>; url?: string };
};

/**
 * Only endpoints verified against public provider documentation are listed.
 * Everything absent intentionally fails closed rather than "assume connected".
 */
const PROBES: Record<string, ProbeSpec> = {
  // Google APIs: tokeninfo accepts an access token and 200s only when valid.
  'google-oauth-access-token': {
    url: 'https://oauth2.googleapis.com/tokeninfo',
    credentialKeys: ['GOOGLE_ACCESS_TOKEN', 'GOOGLE_CLIENT_ID'],
    apply: (secret) => ({
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      url: `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(secret)}`,
    }),
  },
  'meta-graph-access-token': {
    url: 'https://graph.facebook.com/v19.0/me',
    credentialKeys: ['META_ACCESS_TOKEN', 'FACEBOOK_ACCESS_TOKEN'],
    apply: (secret) => ({ headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' } }),
  },
  'stripe-secret-key': {
    url: 'https://api.stripe.com/v1/balance',
    credentialKeys: ['STRIPE_SECRET_KEY'],
    apply: (secret) => ({ headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' } }),
  },
};

/** Which probe (if any) applies to this tool, based on its declared credential keys. */
export function selectProbe(requiredCredentialKeys: string[]): { key: string; spec: ProbeSpec } | null {
  for (const [key, spec] of Object.entries(PROBES)) {
    if (spec.credentialKeys.some((candidate) => requiredCredentialKeys.includes(candidate))) {
      return { key, spec };
    }
  }
  return null;
}

function decryptStoredCredentials(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== 'string' || value.length === 0) continue;
    try {
      out[key] = decryptSecret(value);
    } catch {
      // A legacy plaintext row (pre-vault) is still readable; a corrupt one is not.
      out[key] = value;
    }
  }
  return out;
}

export async function runToolConnectionTest(params: {
  tool: { requiredCredentials: string };
  connection: { credentials: string | null };
}): Promise<ToolConnectionTestResult> {
  let requiredKeys: string[] = [];
  try {
    const parsed = JSON.parse(params.tool.requiredCredentials);
    requiredKeys = Array.isArray(parsed)
      ? parsed.map((entry: { key?: unknown }) => (typeof entry?.key === 'string' ? entry.key : '')).filter(Boolean)
      : [];
  } catch {
    requiredKeys = [];
  }

  const probe = selectProbe(requiredKeys);
  if (!probe) {
    return {
      ok: false,
      httpStatus: null,
      detail:
        'No documented credential-verification endpoint is implemented for this provider, so the connection cannot be confirmed. It stays "credentials submitted" until a probe is added.',
    };
  }

  const stored = decryptStoredCredentials(params.connection.credentials);
  const secretKey = probe.spec.credentialKeys.find((key) => stored[key]);
  if (!secretKey) {
    return {
      ok: false,
      httpStatus: null,
      detail: `No stored credential found for ${probe.spec.credentialKeys.join(' / ')}.`,
    };
  }

  const applied = probe.spec.apply(stored[secretKey], stored);
  try {
    const response = await requestProviderJson(applied.url ?? probe.spec.url, {
      method: 'GET',
      headers: applied.headers,
      timeoutMs: 10_000,
    });
    if (response.status >= 200 && response.status < 300) {
      return { ok: true, httpStatus: response.status, detail: 'The provider accepted the credential.' };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        httpStatus: response.status,
        detail: `The provider rejected the credential (HTTP ${response.status}).`,
      };
    }
    return {
      ok: false,
      httpStatus: response.status,
      detail: `The provider returned HTTP ${response.status}; the credential was not confirmed.`,
    };
  } catch (error) {
    return {
      ok: false,
      httpStatus: null,
      detail: `Connection test could not reach the provider: ${error instanceof Error ? error.message : 'network error'}`,
    };
  }
}
