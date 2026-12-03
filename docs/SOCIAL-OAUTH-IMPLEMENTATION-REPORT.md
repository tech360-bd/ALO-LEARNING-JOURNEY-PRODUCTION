# Social OAuth implementation report

**Code baseline for this report:** `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65`
(`origin/main`, merge of PR #72), plus the working-tree changes described in §7.
**Verification environment:** isolated sandbox. No production database, no provider
credentials, no browser binaries, no outbound access to `learn.alolabs.net`.

> Status vocabulary used throughout:
> **PASS — LIVE AND VERIFIED** (provider confirmed, live), **PARTIAL — IMPLEMENTED,
> SOME TESTS OR PROVIDERS BLOCKED**, **BLOCKED — EXTERNAL CREDENTIALS, APPROVAL OR
> INFRASTRUCTURE REQUIRED**, **FAIL — REQUIRED FUNCTIONALITY OR SECURITY TEST FAILED**.

---

## 1. What was already correct before this change

The Social Connection layer had already been consolidated onto a single canonical
path. This report does not claim credit for that work, but the audit had to confirm
it rather than assume it:

| Surface | State confirmed at `e9b49a1` |
|---|---|
| `src/app/api/social/route.ts` | `POST` returns **410 `legacy_social_flow_disabled`**; `GET` is tenant-scoped and reports `provider_status` from the canonical `Integration` row |
| `src/app/api/social-accounts/route.ts` | `POST` returns **410 `oauth_required`** (manual token entry disabled) |
| `src/components/alo/SocialView.tsx` | No longer mutates state; has no Connect button, links to `/dashboard?view=social-accounts` |
| `src/app/dashboard/page.tsx` | Mounts `SocialAccountsView` (canonical) and `IntegrationsView` (`/api/tools`, credentials-as-submitted) |
| `src/app/api/v1/integrations/{provider}/authorize` | 256-bit single-use state, PKCE S256, 10-min TTL, HTTPS gate in production |
| `src/app/api/v1/integrations/{provider}/callback` | State claimed atomically **before** the token call; scopes taken from provider introspection only |
| `src/components/views/social-accounts-view.tsx` | Popup opened synchronously in the click gesture; `postMessage` validated on **origin + source + state_id** |

Verified by reading the source and by the existing 660-test suite, not by rendering.

---

## 2. Defects found by this audit (all fixed in this change)

Each defect below was confirmed against the provider's official documentation. All
five are protocol-level bugs that make a connection fail *at the provider* while
looking like an app-approval problem.

### 2.1 Every provider received space-joined scopes

`authorize/route.ts` did `provider.scopes.join(' ')`. That is correct for
Google/Meta/LinkedIn/X (RFC 6749 §3.3) and **wrong for TikTok and Pinterest**, both
of which document a comma-separated list. Pinterest's own reference: *"Separate
multiple scopes with spaces or commas. For example … `boards:read,pins:read`"*.
TikTok Login Kit: *"`scope` · String · A comma (,) separated string of
authorization scope(s)."*

Result before the fix: an unauthorized-scope error at consent, indistinguishable
from an unapproved app.

**Fix:** `scopeDelimiter: ' ' | ','` is now part of the provider definition and the
URL is built by a pure, unit-tested builder.

### 2.2 Pinterest requested a scope set that cannot create a pin

The registry asked for `boards:read, pins:read, pins:write` but **not**
`user_accounts:read`. It also omitted `boards:write`, which the Create Pin endpoint
lists as required. An app could therefore authenticate perfectly and fail every
publish.

**Fix:** `['user_accounts:read', 'boards:read', 'pins:read', 'pins:write']`.

### 2.3 X was sent form credentials when it requires HTTP Basic

The callback and refresh paths hard-coded `providerSlug === 'pinterest' || 'x'`.
X's OAuth 2.0 confidential-client flow requires
`Authorization: Basic base64(client_id:client_secret)`; sending `client_secret` in
the body is rejected. The hard-coded slug list also meant any *new* Basic-auth
provider would silently break.

**Fix:** `usesBasicAuthForToken` is a registry flag; the callback and
`oauth-lifecycle.ts` read it instead of matching slugs. X is additionally marked
`pkceRequired` (X rejects an authorize request without `code_challenge`).

### 2.4 Threads had no OAuth implementation at all

`capability-matrix.ts` described Threads as `catalog_only` /
*"Threads OAuth flow not implemented yet"*, and `platforms.ts` advertised a Threads
card with `threads_basic`. There was no provider entry, so no Connect flow could
exist. The brief requires Threads to be implemented where officially supported —
and it is supported.

Threads is **not** a Facebook or Instagram scope. Per Meta's Threads API docs: it
authorizes at `threads.net/oauth/authorize`, exchanges at
`graph.threads.net/oauth/access_token`, returns a **1-hour** token that must be
exchanged via `grant_type=th_exchange_token` for a **60-day** long-lived token, and
refreshes with a **GET** to `/refresh_access_token` (`grant_type=th_refresh_token`).
It uses its own App ID/Secret.

**Fix (full implementation, not a stub):**
- New `threads` provider entry scoped to `THREADS_APP_ID` / `THREADS_APP_SECRET`,
  comma-delimited scopes, `threads_basic` + `threads_content_publish` +
  `threads_manage_insights`.
- `longLivedToken` declared in the registry; the callback performs the upgrade
  server-side and treats a failed upgrade as `token_exchange` — it never persists
  the 1-hour token as if the connection were durable.
- `refreshKind: 'threads_long_lived'` routes refresh to the GET rotation endpoint,
  because `grant_type=refresh_token` does not exist on Threads.
- Identity discovery via `graph.threads.net/v1.0/me`; identity verification in
  `scope-verification.ts` returns `scopes: null` when Threads omits `scope`, so the
  connection stays `action_required` rather than inheriting the requested list.
- Capability matrix corrected: `oauthAvailable: true`,
  `provider_review_required` (App Review is still required per permission).

### 2.5 Telegram was advertised but had no path

`platforms.ts` shows a Telegram card; `capability-matrix.ts` said
`oauth_not_implemented`; there was no provider entry and no discovery. Telegram has
**no OAuth** — it is a Bot API token from @BotFather.

**Fix:** `telegram` added as a **manual** provider (`bot_token` secret + `chat_id`),
dispatched through the existing manual-credential route, with a real discoverer
that proves the token and the destination with `getMe` + `getChat`. Because the
ledger (`connections/route.ts`) filters `authMethod !== 'manual'`, Telegram
correctly does not render an OAuth Connect button.

**Deliberately not implemented:** a Telegram *publishing* adapter. Discovery and
connection state are honest and complete; claiming publishing would require a
provider-confirmed post, which this change did not perform.

### 2.6 LinkedIn was missing the permission its own discovery call needs

Company-Page discovery uses `organizationalEntityAcls?q=roleAssignee`, which per
LinkedIn's *Increasing Access* reference is gated by `rw_organization_admin`. The
registry requested it, but omitted `w_member_social` and carried a comment
treating `rw_organization_admin` as the publish scope. Corrected the scope set and
the comment; retired scopes (`r_liteprofile`, `r_emailaddress`) remain absent.

---

## 3. Architecture after the change

```
authorize route  ──▶ buildAuthorizationUrl()   (pure, tested)
                     │  registry: scopeDelimiter / client param / PKCE / Google offline
                     ▼
                  OAuthState row (state, code_verifier, companyId, userId, provider, TTL)
                     ▼
provider consent  ──▶ callback
                        1. provider slug exists
                        2. error param → state-correlated cancellation
                        3. state row: exists, same provider, unconsumed, unexpired, matches
                        4. client credentials resolved
                        5. state atomically claimed (consumed:false→true) BEFORE network
                        6. token exchange — registry-driven client auth
                        7. longLivedToken upgrade (Threads)
                        8. verifyProviderGrant() → granted scopes + identity, or null
                        9. AES-256-GCM encrypt → IntegrationSecret
                       10. status = action_required (never connected)
                       11. postMessage {type, provider, state_id, status} on configured origin
                     ▼
discover ──▶ select ──▶ validate ──▶ connected
```

`connected` is reachable **only** from `validate`, and only when the provider
answered, the core scopes were actually granted, *and* a resource was selected.
Nothing in the chain promotes requested scopes to granted scopes.

---

## 4. Security controls — executed tests

`tests/oauth-security-controls.test.mjs` (6 tests, all pass) calls the real
modules:

| Control | Assertion |
|---|---|
| SSRF guard | `requestProviderJson` refuses `127.0.0.1`, `localhost`, `10/8`, `192.168.x`, `169.254.169.254`, `[::1]` |
| HTTPS-only | A plain `http://` provider URL is refused |
| Encryption | AES-256-GCM round-trips; identical plaintext yields different ciphertext (random IV); ciphertext contains no plaintext |
| Tamper detection | Flipped ciphertext byte **and** flipped auth tag both fail to decrypt; unknown key version refused |
| Masking | `maskSecret` never returns the full secret |
| PKCE/state | Verifier is random; S256 challenge deterministic and 43 chars; state compare is exact and rejects prefix matches |

## 5. Provider protocol — executed tests

`tests/oauth-authorization-url.test.mjs` (11 tests) and
`tests/provider-oauth-protocol.test.mjs` (13 tests) exercise the real registry and
the real URL builder. Representative assertions:

- TikTok URL contains `client_key` and **no** `client_id`; scope is
  `user.info.basic,video.list,video.upload,video.publish` (no spaces).
- Pinterest scope is `user_accounts:read,boards:read,pins:read,pins:write`.
- Google carries `access_type=offline`, `prompt=consent`,
  `include_granted_scopes=true`, `code_challenge_method=S256`.
- Meta carries **no** PKCE parameters.
- X **throws** `pkce_challenge_missing` when no challenge is supplied instead of
  emitting a URL X will reject.
- Threads authorizes at `threads.net`, scope is comma-joined, and its refresh path
  is `th_refresh_token`.
- Telegram is `manual`, has **no** `authorizeUrl`, and its `bot_token` is secret.
- `parseGrantedScopes(undefined) === null` — an absent scope field is *unknown*,
  never "none granted", and `hasAllScopes(null, [...]) === false`.

## 6. What is still NOT verified, and why

| Item | Status | Reason |
|---|---|---|
| Live provider consent screen + callback for any provider | **BLOCKED** | No provider client credentials in this environment |
| Real Meta Page / Instagram account discovery | **BLOCKED** | Same; requires an authorised test account and App Review |
| Real YouTube upload, TikTok publish, Pinterest pin | **BLOCKED** | Same, plus a real post would need explicit approval |
| Threads publish | **BLOCKED** | Adapter not written *and* `threads_content_publish` needs App Review |
| Production provider env vars (`META_APP_ID`, …) | **BLOCKED** | No access to the production environment; values intentionally never printed |
| Production deployment of this change | **BLOCKED** | Deploy workflow requires VPS/Tailscale secrets and the production approval gate |

**No provider in this report is marked CONNECTED AND VERIFIED.**

---

## 7. Changed files

| File | Change |
|---|---|
| `src/lib/providers.ts` | `scopeDelimiter`, `pkceRequired`, `usesBasicAuthForToken`, `longLivedToken`, `refreshKind`; new `threads` and `telegram` providers; corrected LinkedIn + Pinterest scopes |
| `src/lib/oauth-authorization-url.ts` | **new** — pure, tested authorization-URL builder + scope parsing |
| `src/app/api/v1/integrations/[provider]/authorize/route.ts` | delegates URL construction to the tested builder |
| `src/app/api/v1/integrations/[provider]/callback/route.ts` | registry-driven Basic auth; Threads long-lived upgrade; comma/space-aware scope handling |
| `src/lib/oauth-lifecycle.ts` | registry-driven refresh auth; Threads `th_refresh_token` rotation |
| `.../discover/route.ts` | `discoverThreads`, `discoverTelegram` |
| `src/lib/social/scope-verification.ts` | `threads` identity + core scopes; `telegram` core scopes |
| `src/lib/social/capability-matrix.ts` | Threads OAuth truthfully `oauthAvailable: true`; Telegram no longer claims OAuth; **removed `SocialAccount.status === 'active'` as evidence of connectivity** |
| `.env.example` | documents `THREADS_APP_ID` / `THREADS_APP_SECRET` |
| `tests/oauth-authorization-url.test.mjs` | **new** (11) |
| `tests/provider-oauth-protocol.test.mjs` | **new** (13) |
| `tests/oauth-security-controls.test.mjs` | **new** (6) |
| `tests/social-oauth-contract.test.mjs`, `tests/growth-os.test.mjs` | updated to assert against the extracted builder and the corrected Threads state |

## 8. Local verification evidence

```
npm test          → # tests 666  # pass 666  # fail 0
npx tsc --noEmit  → clean
npm run lint      → clean
npx next build    → ✓ Compiled successfully; 170/170 static pages
```

GitHub Actions at `e9b49a1` (run 47007280352, **not** the stale failure state
described in the brief): `validate ✓`, `Docker build & runtime smoke ✓`,
`Browser E2E (Playwright) ✓`, `Secret scan ✓`.

Runtime HTTP evidence (standalone server, this sandbox): unauthenticated requests
to `/api/v1/integrations/connections`, `/api/social`, `/api/social-accounts` and
`/api/tools` return **401** with auth configured and **503
`authentication_not_configured`** without it — never a fabricated success, and the
authorize route never returns an `authorization_url` to an unauthenticated caller.
