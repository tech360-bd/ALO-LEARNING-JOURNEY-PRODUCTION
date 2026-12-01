# Admin Dashboard E2E report

**Baseline:** `e4d3a4113d8240b66e27b98183b93fd15b8d04d5`, branch `arena/22242227-alo-learning-journey-productio`.
**Target:** the locally built standalone server (`NODE_ENV=production`, `ALO_REQUIRE_AUTH=true`), not production.

**Headline: browser E2E is `BLOCKED` in this environment.** Playwright 1.65.1 is installed, but `npx playwright install chromium` fails (`Download failure, code=1`) because this sandbox has no outbound access to the browser CDN, and no system Chrome/Chromium exists. No screenshot, trace or video can be produced here. Everything below is therefore either a live HTTP probe against the running server or a source-level contract test — **not** a browser click-through.

## 1. What was executed against the running server

The app was built (`npm run build`) and booted from `.next/standalone` on port 3210 with `NODE_ENV=production`, `ALO_REQUIRE_AUTH=true`, a generated `JWT_SECRET`, `VAULT_MASTER_KEY`, `NEXTAUTH_SECRET`, an admin email and a scrypt password hash.

| Probe | Expected | Observed |
|---|---|---|
| `GET /api/health` | 503 while DB/integration secrets are absent | **503** `{"status":"unhealthy","legacyStatus":"PARTIAL",…}` |
| `GET /dashboard` unauthenticated | Redirect to login | **307** → `/login?callbackUrl=%2Fdashboard` |
| `GET /login` | Renders | **200** |
| `GET /api/v1/integrations/connections` | 401 | **401** `{"error":"unauthorized"}` |
| `GET /api/social` | 401 (previously returned all tenants' rows) | **401** |
| `GET /api/social-accounts` | 401 | **401** |
| `POST /api/social` (legacy connect) | 410 | **401** unauthenticated (410 once authenticated) |
| `POST /api/v1/integrations/meta/authorize` unauth | 401 | **401** |
| `GET …/integrations/nope/callback?code=x&state=y` | Unknown-provider redirect | **307** → `…&error=unknown_provider` |
| `GET …/integrations/meta/callback?error=access_denied` | Cancellation redirect carrying the provider error | **307** → `…&error=access_denied` |
| `GET …/integrations/meta/callback` (no params) | Missing-params redirect | **307** → `…&error=missing_params` |
| `GET …/integrations/meta/callback?code=abc&state=def` with no reachable datastore | Explain the outage, not a bare 500 | **503** `{"error":"datastore_unavailable", … "No connection state was changed."}` (previously **500**) |

## 2. Required scenario matrix

| # | Scenario | Result | Blocking cause |
|---|---|---|---|
| 1 | Administrator logs in | **BLOCKED** | No browser; login page renders 200, credentials flow untested in a browser |
| 2 | Opens Social Accounts | **BLOCKED** | Browser required; route guards verified by HTTP |
| 3 | Clicks Facebook Connect | **PARTIAL** | Source contract proves `window.open("about:blank")` runs before the authorize `fetch` |
| 4 | Browser popup opens | **BLOCKED** | Needs a browser |
| 5 | Provider authorization page loads | **BLOCKED** | No `META_APP_ID`/`META_APP_SECRET`, no Meta test account |
| 6 | Test account grants permission | **BLOCKED** | Same |
| 7 | Callback completes | **BLOCKED** | Same; the route's own error branches were exercised live |
| 8 | Facebook Page discovery | **BLOCKED** | Needs a real token; discovery path now runs from `action_required` (it previously required `connected`) |
| 9 | Administrator selects a Page | **PARTIAL** | Route + UI contract tested; no live resource list |
| 10 | Dashboard shows the actual Page | **BLOCKED** | No provider data |
| 11 | Refresh preserves the connection | **BLOCKED** | Needs a datastore and a real connection |
| 12 | Test connection reaches the provider | **BLOCKED** | Needs credentials; `validate` now refuses to say `connected` without scopes + a selected resource |
| 13 | Disconnect removes the authorization | **PARTIAL** | Local revoke path tested by contract; remote revoke exists for Google only |
| 14 | Reconnect works | **PARTIAL** | Authorize resets prior scopes/resources; no live round-trip |
| 15 | Cancelled authorization produces the right state | **PARTIAL** | Live redirect verified; popup `status: 'cancelled'` path is state-correlated but unbrowsed |
| 16 | Missing configuration → actionable error | **PARTIAL** | `notConfigured()` returns the env-var names; the ledger marks the provider "Not configured" |
| 17 | Unauthorized user cannot access the connection | **PARTIAL** | All routes return 401 unauthenticated (live); cross-tenant isolation needs two seeded tenants |

## 3. Automated coverage that did run

- `tests/social-oauth-contract.test.mjs` — 13 tests: authorize PKCE/state/HTTPS/`client_key`, callback "only provider-confirmed scopes", state claimed before exchange, refresh client-auth + no promotion, validate requires scope **and** resource, ledger derived from stored facts, legacy routes cannot write, popup-before-fetch + state correlation, datastore-outage classification, publishing never claims provider activity.
- `tests/social-connection-state.test.mjs` — 6 tests over `missingCoreScopes`, `verifyProviderGrant` fallbacks, and probe selection.
- `tests/social-accounts-and-calls-fixes.test.mjs` — legacy endpoint refusal, popup contract, billing/contact-centre/voice/TTS/proxy contracts.
- Full suite: `node scripts/run-unit-tests.mjs` → **540 passing, 0 failing**.

These are deterministic source/logic tests. They are **not** live provider verification and must not be reported as such.

## 4. To unblock

1. A runner with a Chromium/Chromium-headless install (`PLAYWRIGHT_BROWSERS_PATH` pre-populated) and `npm run test:e2e`.
2. A seeded MySQL instance (`DATABASE_URL`) so login, persistence and cross-tenant denial can be exercised.
3. Provider apps with approved credentials and test accounts for each platform in `SOCIAL-PROVIDER-SETUP.md`.

**Verdict: `BLOCKED — EXTERNAL CREDENTIALS, APPROVAL OR INFRASTRUCTURE REQUIRED`** (browser runtime, datastore, provider credentials). Static wiring has been implemented and its error paths verified over HTTP, but that is not browser E2E.
