# Admin Dashboard E2E report

**Baseline:** `e4d3a4113d8240b66e27b98183b93fd15b8d04d5`, branch `arena/22242227-alo-learning-journey-productio`.
**Target:** the locally built standalone server (`NODE_ENV=production`, `ALO_REQUIRE_AUTH=true`), not production.

**Headline: browser E2E runs in CI and passes; it is `BLOCKED` only in this authoring sandbox.** Playwright 1.65.1 is installed locally, but `npx playwright install chromium` fails here (`Download failure, code=1`) because this sandbox has no outbound access to the browser CDN, and no system Chrome/Chromium exists. CI **does** install a browser and runs `npm run test:e2e`, which is now green (3m55s) on run `46665940687`.

Scope caveat that must not be overstated: `e2e/app.spec.ts` contains **5 tests**. It renders the Social Accounts view and asserts the unauthenticated boundary fails closed, but it does **not** click Connect, open a provider popup, complete a callback, discover a resource, or verify a connection. So "Browser E2E passes" does **not** mean the OAuth connection flow is browser-verified end to end.

The probes below are live HTTP checks against the locally built server, plus source-level contract tests.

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

## 2. CI browser run (what actually executes)

`e2e/app.spec.ts` → `ALO Learning Journey E2E`:

| Test | Covers | OAuth relevance |
|---|---|---|
| public pages render without client or server errors | marketing surface, console-error guard | none |
| unauthenticated requests fail closed on protected boundaries | includes `/api/social-accounts` | confirms the audited endpoints are not public |
| public contact form validates and submits cleanly | contact form | none |
| admin signs in at `/login` and opens primary ALO console | real login + navigation | prerequisite for the flow, not the flow |
| tenant signs up and navigates Billing, Social Accounts, Contact Center | renders each view, asserts no fake "simulation" button and no `Support #1234` mock | **renders** Social Accounts only |

## 3. Required scenario matrix

| # | Scenario | Result | Blocking cause |
|---|---|---|---|
| 1 | Administrator logs in | **PASS (CI)** | `e2e/app.spec.ts` signs in at `/login` and opens the console; not runnable in the authoring sandbox |
| 2 | Opens Social Accounts | **PASS (CI)** | The view renders and the unauthenticated API boundary returns 401 |
| 3 | Clicks Facebook Connect | **PARTIAL** | Source contract proves `window.open("about:blank")` runs before the authorize `fetch` |
| 4 | Browser popup opens | **BLOCKED** | CI has a browser but no test opens a popup; the authoring sandbox has neither |
| 5 | Provider authorization page loads | **BLOCKED** | No `META_APP_ID`/`META_APP_SECRET`, no Meta test account |
| 6 | Test account grants permission | **BLOCKED** | Same |
| 7 | Callback completes | **BLOCKED** | Same; the route's own error branches were exercised live |
| 8 | Facebook Page discovery | **BLOCKED** | Needs a real token; discovery path now runs from `action_required` (it previously required `connected`) |
| 9 | Administrator selects a Page | **PARTIAL** | Route + UI contract tested; no live resource list |
| 10 | Dashboard shows the actual Page | **BLOCKED** | No provider data |
| 11 | Refresh preserves the connection | **BLOCKED** | CI has an ephemeral datastore but no provider connection to persist |
| 12 | Test connection reaches the provider | **BLOCKED** | Needs credentials; `validate` now refuses to say `connected` without scopes + a selected resource |
| 13 | Disconnect removes the authorization | **PARTIAL** | Local revoke path tested by contract; remote revoke exists for Google only |
| 14 | Reconnect works | **PARTIAL** | Authorize resets prior scopes/resources; no live round-trip |
| 15 | Cancelled authorization produces the right state | **PARTIAL** | Live redirect verified; popup `status: 'cancelled'` path is state-correlated but unbrowsed |
| 16 | Missing configuration → actionable error | **PARTIAL** | `notConfigured()` returns the env-var names; the ledger marks the provider "Not configured" |
| 17 | Unauthorized user cannot access the connection | **PARTIAL** | All routes return 401 unauthenticated (live); cross-tenant isolation needs two seeded tenants |

## 4. Automated coverage that did run

- `tests/social-oauth-contract.test.mjs` — 13 tests: authorize PKCE/state/HTTPS/`client_key`, callback "only provider-confirmed scopes", state claimed before exchange, refresh client-auth + no promotion, validate requires scope **and** resource, ledger derived from stored facts, legacy routes cannot write, popup-before-fetch + state correlation, datastore-outage classification, publishing never claims provider activity.
- `tests/social-connection-state.test.mjs` — 6 tests over `missingCoreScopes`, `verifyProviderGrant` fallbacks, and probe selection.
- `tests/social-accounts-and-calls-fixes.test.mjs` — legacy endpoint refusal, popup contract, billing/contact-centre/voice/TTS/proxy contracts.
- Full suite: `node scripts/run-unit-tests.mjs` → **546 passing, 0 failing**.

These are deterministic source/logic tests. They are **not** live provider verification and must not be reported as such.

## 5. To unblock

1. **Extend `e2e/app.spec.ts`** to cover the OAuth flow with a mocked provider: assert the popup opens synchronously, the authorize request fires, a crafted `postMessage` with the wrong `state_id` is rejected, a matching one is accepted, and the view then shows "Action required" rather than "Connected". This is runnable in CI today without any credentials.
2. A seeded MySQL so persistence-after-refresh and cross-tenant denial can be asserted.
3. Provider apps with approved credentials and test accounts for each platform in `SOCIAL-PROVIDER-SETUP.md` — required before any provider can leave `BLOCKED`.

**Verdict: `PARTIAL — IMPLEMENTED, SOME TESTS OR PROVIDERS BLOCKED`.** CI browser E2E passes but does not exercise the connection flow; provider verification remains `BLOCKED`.
