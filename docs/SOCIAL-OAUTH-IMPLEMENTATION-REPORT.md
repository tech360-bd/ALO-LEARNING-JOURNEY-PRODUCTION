# Social OAuth implementation report

**Code baseline:** `e4d3a4113d8240b66e27b98183b93fd15b8d04d5` (branch `arena/22242227-alo-learning-journey-productio`).
**Scope:** working-tree changes only. Nothing here is merged, deployed, or verified against a live provider.

## 1. One canonical architecture, three surfaces removed

Before this change the repository had **three** competing "connect an account" paths:

| Surface | Old behaviour | Now |
|---|---|---|
| `src/components/views/social-accounts-view.tsx` | Saved a user-typed access token as `active` | Reads the canonical ledger, starts provider OAuth, then discover → select → verify |
| `src/components/views/integrations-view.tsx` → `POST /api/tools` | Stored any credential and set `status: 'active'` with no provider call; errors were swallowed (`// silent`) | Stores as `credentials_submitted`, exposes a real `action=test`, surfaces every failure |
| `src/app/api/social/route.ts` + `src/components/alo/SocialView.tsx` | Flipped a `SocialConnection` row to `connected` locally | `POST` returns 410; `GET` reports the tenant's canonical `Integration` status next to the metadata row |

Removed false-success paths:

- `POST /api/social-accounts` → HTTP 410 `oauth_required` (was: record a pasted token as `active`).
- `POST /api/social` → HTTP 410 `legacy_social_flow_disabled` (was: local state mutation).
- `POST /api/tools` → never writes `active` (was: always).
- `PATCH /api/tools/{id}` → rejects a client-supplied `status` with `status_not_client_settable` (was: accepted `status: 'active'`).
- `GET /api/social` → now tenant-scoped via the session JWT; it previously listed **every tenant's** connection rows to any caller.

## 2. OAuth start (`POST /api/v1/integrations/{provider}/authorize`)

- 256-bit single-use `state` persisted in `OAuthState`, bound to user + company + provider, 10-minute TTL.
- PKCE S256 where the registry says the provider supports it; `code_verifier` never leaves the server.
- Provider-specific client parameter: TikTok uses `client_key`.
- Google gets `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`.
- Production refuses to start unless the callback URL parses as HTTPS.
- Restarting authorization resets `grantedScopes`/`selectedResources` so a stale grant cannot survive a reconnect.
- A datastore outage returns **503 `datastore_unavailable`** instead of handing out an authorization URL for a state row that was never stored.

## 3. OAuth callback (`GET /api/v1/integrations/{provider}/callback`)

Order of operations (each step is a rejection point):

1. Provider slug must exist in the registry.
2. `error` param → state-correlated cancellation. The state is consumed only when it belongs to this provider, is unused, and is unexpired; the popup receives `status: 'cancelled'`.
3. `code`/`state` present; state row exists, matches the provider, is unused, is unexpired, and the token matches.
4. Client credentials resolved; **state atomically claimed (`consumed: false → true`) before any network call** (replay-safe).
5. Token exchange with per-provider credential placement: TikTok `client_key`, Pinterest/X HTTP Basic, others form `client_id`/`client_secret`.
6. Access token required; tokens encrypted with AES-256-GCM (`IntegrationSecret`), masked value only.
7. `verifyProviderGrant()` asks the provider what it actually granted (see §4).
8. Status is written as **`action_required`** — never `connected`.
9. Popup receives `{type:'alo-oauth-complete', provider, state_id, status}` on the configured HTTPS origin only; no code or token is posted to the opener.
10. Datastore outage → 503 `datastore_unavailable`; unexpected failure → 500 `callback_failed`, both stating that no connection became active.

## 4. Granted scopes are verified, not assumed (`src/lib/social/scope-verification.ts`)

The callback previously split `tokens.scope` and, when absent, recorded **nothing** while still behaving as if authorisation were complete. It now calls a provider-specific verifier:

| Provider | Verification | Identity |
|---|---|---|
| Google / YouTube | `oauth2.googleapis.com/tokeninfo`, with an audience check against the configured client id | `sub`, `email` |
| Meta | `GET /me/permissions`, counting only rows with `status=granted` | `GET /me?fields=id,name` |
| X | token-response `scope` (X exposes no introspection) | `GET /2/users/me` |
| TikTok | token-response `scope` | `GET /v2/user/info/` |
| Pinterest | token-response `scope` | `GET /v5/user_account` |
| LinkedIn | token-response `scope` | `GET /v2/userinfo` |
| Others | token-response `scope` | — |

If neither the token response nor an introspection endpoint yields scopes, the result is `scopes: null` and `source: 'unavailable'`; the connection stays `action_required`. Requested scopes are never promoted to granted scopes.

`CORE_CONNECTION_SCOPES` defines the minimum permission set per provider (e.g. Meta requires `pages_manage_posts`; X requires `tweet.write`; LinkedIn requires `w_organization_social`). `missingCoreScopes()` drives the dashboard's "missing permissions" state.

## 5. Resource discovery, selection and verification

- **Discovery** (`POST .../connections/{id}/discover`) previously required `status === 'connected'`, which was unreachable because the callback writes `action_required`. It now requires a stored credential and refuses only revoked/expired connections. All calls go through `requestProviderJson` (HTTPS, public DNS, DNS-pinned, no redirects, bounded body, timeout).
- **Selection** (`POST .../connections/{id}/resources`) is explicit; nothing is auto-selected. Only resource ids the backend previously returned are accepted.
- **Verification** (`POST .../connections/{id}/validate`) probes the provider and only then decides the status. New in this change: a live credential is necessary but **not sufficient** — the connection stays `action_required` unless the required scopes are granted *and* at least one selected resource exists. The response now reports `verified`, `blockers[]`, `core_scopes`, and `selected_resources`.
- **LinkedIn discovery was rewritten.** The old `q=organizationRoleAssignments` query is not a valid LinkedIn parameter and always failed; it now uses `organizationalEntityAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED` with the required `LinkedIn-Version` header.

## 6. Refresh and revocation (`src/lib/oauth-lifecycle.ts`)

- Refresh now uses the same provider-specific client authentication as the callback (TikTok `client_key`, Pinterest/X HTTP Basic).
- Refresh no longer promotes an unverified connection to `connected`: it returns `connected` only if the row was already `connected`, otherwise `action_required`.
- Rotation: a returned `refresh_token` replaces the stored one.
- `invalid_grant` → `revoked`; other failures → `expired`/`error`.
- Remote revocation is still **Google-only**. For every other provider the local tokens are deleted and the status becomes `revoked`, with `providerNotified: false` reported to the operator.

## 7. Dashboard surface

`SocialAccountsView` is now driven entirely by `GET /api/v1/integrations/connections` (new route), which returns, per provider: whether this deployment holds client credentials, stored status, provider-confirmed scopes, missing core scopes, blocker codes, token expiry, refresh support, last validation, masked credential hints, and every discovered resource with its selection state.

The UI renders one of: **Not configured · Setup required · Authorization pending · Connected · verified · Connected · missing permissions · Action required · Token expired · Revoked · Error**, plus buttons for Connect/Reconnect, Discover resources, Select, Verify, Refresh token, Disconnect. The popup is opened synchronously inside the click; completion requires a same-origin message, the same `window` source, and a matching `state_id`.

## 8. Provider registry corrections

- LinkedIn: dropped retired `r_liteprofile`; added `openid profile email` and the publish scope `w_organization_social`; removed the duplicated `r_organization_social`.
- X: added `tweet.write` (publishing was impossible without it) and kept `offline.access` for refresh.
- `oauth-lifecycle` no longer sends identical refresh parameters to every provider.

## 9. What is still NOT done

- **No provider is `CONNECTED AND VERIFIED`.** No client credentials, app review, test account, consent or live token exists in this environment.
- Meta Page tokens: the discovered Page access token is not yet stored separately; publishing through a Page token is unimplemented.
- Instagram: discovery finds linked Professional accounts, but the Facebook-linked-Page association is not validated before selection.
- YouTube: no upload, resumable-chunk, processing-status or thumbnail path wired to this connection model.
- TikTok: no creator-info query gate on privacy level, no publish-status polling, no audit check.
- Remote revocation: Google only.
- Browser E2E covers rendering and boundaries only: CI's 5 Playwright tests render the Social Accounts view and prove the API fails closed unauthenticated, but none clicks Connect, opens a popup, or completes a callback (see `ADMIN-DASHBOARD-E2E-REPORT.md`).

## 10. Verification performed in this session

| Check | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | PASS (0 errors) |
| Lint | `npx eslint .` | PASS (0 errors, 0 warnings) |
| Unit/contract suite | `node scripts/run-unit-tests.mjs` | PASS — 546 tests |
| Migration verifier | `npm run verify:migrations` | PASS — 180 models, 2368 columns, 108 expression defaults |
| CI (run 46665940687) | secret scan, validate, Docker smoke, Browser E2E | **all PASS** |
| Production build | `npm run build` | PASS (standalone build + release SHA written) |
| Route auth (live boot) | `curl` against the built server | `/api/v1/integrations/connections`, `/api/social`, `/api/social-accounts`, `POST /api/social` → **401** unauthenticated |
| Callback error paths (live boot) | `curl` | unknown provider → `error=unknown_provider`; denied consent → `error=access_denied`; missing params → `error=missing_params`; with code+state and no datastore → **503 `datastore_unavailable`** |

**Status: `PARTIAL — IMPLEMENTED, SOME TESTS OR PROVIDERS BLOCKED`.**
