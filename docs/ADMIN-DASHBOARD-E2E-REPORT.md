# Admin Dashboard E2E report

**Verdict: BLOCKED in this sandbox; PASS in CI.**

Two different things are being reported here, and they must not be conflated:

1. **CI Browser E2E — PASS.** GitHub Actions ran the Playwright suite for
   `e9b49a1` and it succeeded (run `47007280352`, job *Browser E2E (Playwright) ✓,
   3m49s*).
2. **The brief's 17-step manual OAuth E2E script — BLOCKED.** It cannot be
   executed from this audit environment.

---

## 1. Why the 17-step OAuth E2E could not run here

| Requirement | Available? | Detail |
|---|---|---|
| Playwright browser binaries | ❌ | `npx playwright install chromium` fails: `cdn.playwright.dev` unreachable (`ECONNRESET`) |
| A database | ❌ | No MySQL/MariaDB/SQLite server; Docker absent; `prisma generate` blocked by `binaries.prisma.sh` being unreachable |
| Provider OAuth client credentials | ❌ | Not present in this environment; none may be invented |
| A test provider account permitted to grant consent | ❌ | Requires operator authorisation |
| Network route to production | ❌ | `https://learn.alolabs.net` returns `HTTP 000` from the sandbox |

Because the OAuth state row lives in the database, **step 4 onward of the script
is structurally unreachable without a datastore**. Mocking it would produce exactly
the "mocked OAuth test" the brief forbids reporting as verification.

## 2. What WAS executed instead

### 2.1 Real HTTP behaviour of the built standalone server

The production build was started (`node .next/standalone/server.js`) and probed
over HTTP. This is a real server, real routing, real middleware.

| Probe | Result | Interpretation |
|---|---|---|
| `GET /login` | `200` | public page served |
| `GET /contact` | `200` | public page served |
| `GET /` | `307 → /login?reason=setup` | unauthenticated root redirects |
| `GET /api/v1/integrations/connections` (no session, auth configured) | `401 {"error":"unauthorized"}` | fail-closed |
| same, auth not configured | `503 {"error":"authentication_not_configured"}` | fail-closed, not fake success |
| `POST /api/v1/integrations/{meta,threads,telegram,tiktok,pinterest,linkedin,x,youtube,google,shopify}/authorize` (no session) | `401`, **no `authorization_url`** | cannot start OAuth unauthenticated |
| `POST /api/social` | `410` (with session) / `503` (no auth config) | legacy fake flow is dead |
| `POST /api/social-accounts` | `410` / `503` | manual-token path is dead |
| `GET /api/health` | `503` + `releaseSha: e9b49a15…` | honest unhealthy without DB; release SHA correct |

### 2.2 Sign-in probe

A real Credentials sign-in was performed against the standalone server
(`POST /api/auth/csrf` → `POST /api/auth/callback/credentials`):

- `POST /api/auth/callback/credentials` → **302**, session JWT issued
- `GET /api/auth/session` → `{"user":{"email":"verify@example.com"},"role":"admin"}`

**Finding (documented, not hidden):** NextAuth issued
`__Secure-next-auth.session-token` with `Secure` because the process ran with
`NODE_ENV=production` and no `NEXTAUTH_URL`, so the cookie could not be replayed
over plain HTTP. This is a **local-environment artifact**, not a production defect
(production is served over HTTPS). It is recorded in `SOCIAL-PROVIDER-SETUP.md` as
"set `NEXTAUTH_URL` explicitly in any non-TLS environment".

Consequence: `GET /api/v1/integrations/connections` returned `401` even with the
authenticated session in a plain-HTTP local run. A **live database + HTTPS** (or a
deliberate `NEXTAUTH_URL=http://…` dev configuration) is required to walk the
authenticated path end to end. That is environment, not code.

### 2.3 Existing smoke harness

`node scripts/verification/smoke-standalone.mjs` (19 probes) was executed with
`SMOKE_HEALTH_EXPECT=honest`:

```
PASS  GET /api/health — HTTP 503 status=unhealthy releaseSha=e9b49a15… (expected=honest)
PASS  health carries a real release SHA
PASS  release SHA matches the checked-out commit
PASS  GET /login — HTTP 200
PASS  GET /api/approvals without a session — HTTP 503 (auth enforced=false)
PASS  POST /api/ai/chat — 503 = no local model configured, reported honestly
PASS  GET /api/workforce — 503
PASS  POST /api/rag/ingest validation (empty content -> 400)
8/19 probes passed
```

The 11 non-passing probes are all "needs a database / needs configured services"
(e.g. `GET /api/health/diagnose` 503, sign-in session `<none>`), consistent with
the sandbox having no datastore. None indicates a false success.

## 3. The brief's 17 scenarios — status

| # | Scenario | Status |
|---|---|---|
| 1 | Administrator logs in | **PARTIAL** — sign-in executed, 302 + session JWT observed; cookie replay blocked by `Secure` over HTTP |
| 2 | Open Social Accounts view | **BLOCKED** — needs browser + DB |
| 3 | Click Facebook Connect | **BLOCKED** — route/auth proven, popup needs browser |
| 4 | Popup opens | **BLOCKED** — browser needed |
| 5 | Provider authorization page loads | **BLOCKED** — no creds, no network to provider |
| 6 | Test account grants permission | **BLOCKED** — no test account |
| 7 | Callback completes | **BLOCKED** — needs DB for `OAuthState` |
| 8 | Facebook Page discovery succeeds | **BLOCKED** — needs a live Page token |
| 9 | Administrator selects a Page | **BLOCKED** (`/resources` logic verified by test only) |
| 10 | Dashboard displays connected Page | **BLOCKED** |
| 11 | Refresh preserves connection | **BLOCKED** |
| 12 | Test connection confirms reachability | **BLOCKED** |
| 13 | Disconnect removes authorization | **BLOCKED** (revoke logic verified by test only) |
| 14 | Reconnect works | **BLOCKED** |
| 15 | Cancelled authorization produces correct state | **PARTIAL** — cancellation is state-correlated and returns `status:'cancelled'`; verified by source + contract test, not by browser |
| 16 | Missing configuration produces actionable error | **PASS** — runtime: unconfigured auth returns `503 authentication_not_configured`; missing client creds return `not_configured` with the exact env var names |
| 17 | Unauthorized users cannot access the connection | **PASS** — runtime: `401` on every connection route and on every provider's authorize endpoint |

## 4. Pre-existing CI E2E coverage (for reference)

`e2e/app.spec.ts` asserts, among other things:

- `/login`, `/contact`, `/marketingos` render without page errors or 5xx,
- `#admin-email` / `#admin-password` are present,
- unauthenticated requests to protected boundaries fail closed,
- root redirects to `/login`.

This suite **passed in CI at `e9b49a1`**, which is real browser evidence for the
public surface — but it does **not** cover the OAuth provider handshake.

## 5. What an operator must do to close this out

1. Deploy to an HTTPS environment with a real database.
2. Configure at least one provider's client id/secret and register the redirect URI
   (see `SOCIAL-PROVIDER-SETUP.md`).
3. Run the 17-step script against that environment with an authorised test account.
4. Record: provider post id / Page id, granted scopes, and the audit-log rows.

Until step 4 completes, the OAuth Connect flow is **PARTIAL**, not PASS.
