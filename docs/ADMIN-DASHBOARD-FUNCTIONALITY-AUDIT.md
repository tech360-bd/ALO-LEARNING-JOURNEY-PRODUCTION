# Admin Dashboard functionality audit

**Commit audited:** `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65` (`origin/main`,
merge of PR #72), plus the working-tree changes listed in
`docs/SOCIAL-OAUTH-IMPLEMENTATION-REPORT.md` §7.
**Date:** 2026-12-03.

## Method, and what this audit can and cannot claim

This audit is **honest about its own limits**. It was performed in an isolated
sandbox with:

- no production database (Prisma engines unreachable: `binaries.prisma.sh` blocked),
- no MySQL/MariaDB/Docker available,
- no provider OAuth credentials,
- no browser binaries (Playwright CDN blocked), and
- no network route to `learn.alolabs.net`.

Therefore:

| Claim type | Can I make it? |
|---|---|
| Source-level mapping of component → route → DB model | ✅ Yes, done exhaustively |
| Executed unit/integration tests against real modules | ✅ Yes (666 tests) |
| Build, typecheck, lint reproduce | ✅ Yes |
| HTTP behaviour of the built server (auth gates, status codes) | ✅ Partly — 401/503/redirect paths proven |
| Clicking every button in a real browser | ❌ **No** — reported BLOCKED |
| Confirming a provider connection is live | ❌ **No** — reported BLOCKED |
| Confirming a post was published | ❌ **No** — reported BLOCKED |

The brief explicitly forbids claiming functionality from a successful build or a
green button. So no row below is marked PASS on that basis.

---

## 1. Dashboard navigation inventory

24 views are mounted in `src/app/dashboard/page.tsx` (`const views`, lazy-loaded):

| # | View id | Label | Component |
|---|---|---|---|
| 1 | `dashboard` | CEO Dashboard | `dashboard-view` |
| 2 | `workforce` | AI Workforce | `workforce-view` |
| 3 | `integrations` | Integrations | `integrations-view` |
| 4 | `social-accounts` | Social Accounts | `social-accounts-view` |
| 5 | `ai-command` | AI Command | `ai-command-view` |
| 6 | `media-studio` | Media Studio | `media-studio-view` |
| 7 | `ai-agents` | AI Agents | `ai-agents-view` |
| 8 | `ai-models` | AI Models | `ai-models-view` |
| 9 | `crm` | CRM | `crm-view` |
| 10 | `seo` | SEO Engine | `seo-view` |
| 11 | `campaigns` | Campaigns | `campaigns-view` |
| 12 | `content` | Content | `content-view` |
| 13 | `voice-agents` | Voice Agents | `voice-agents-view` |
| 14 | `calls` | Call Center | `calls-view` |
| 15 | `voice-studio` | Voice Studio | `voice-studio-view` |
| 16 | `contact-center` | Contact Center | `contact-center-view` |
| 17 | `analytics` | Analytics | `analytics-view` |
| 18 | `messages` | Messages | `messages-view` |
| 19 | `announcements` | Announcements | `announcements-view` |
| 20 | `audit-logs` | Audit Logs | `audit-logs-view` |
| 21 | `team` | Team | `team-view` |
| 22 | `billing-voice` | Billing | `billing-view` |
| 23 | `subscriptions` | Subscription | `settings-view` |
| 24 | `settings` | Settings | `settings-view` |

`?view=` deep links are validated against this registry
(`Object.prototype.hasOwnProperty.call(views, requested)`), so an unknown view id
is ignored rather than crashing `setActiveView`. Proven by
`tests/social-oauth-ui-flow.test.mjs`.

---

## 2. Social Accounts — full mapping

Component: `src/components/views/social-accounts-view.tsx` (817 lines).

| Control | API endpoint | Backend | DB operation | Env required | Provider | Result | Status |
|---|---|---|---|---|---|---|---|
| Load ledger | `GET /api/v1/integrations/connections` | tenant-scoped read | `Integration.findMany` + `secrets` + `resources` | `NEXTAUTH_SECRET` | — | returns `verified` only from stored facts | **PARTIAL** — mapping verified, live render BLOCKED |
| Connect / Reconnect | `POST /api/v1/integrations/{provider}/authorize` | `startAuthorization()` | `OAuthState.create` + `Integration.upsert(pending)` | provider `*_CLIENT_ID`/`_SECRET`, `NEXT_PUBLIC_SITE_URL` | provider-hosted | popup → consent | **BLOCKED** — no creds |
| Popup return | `GET /api/v1/integrations/{provider}/callback` | `handleCallback()` | `OAuthState.updateMany(consumed)` → `IntegrationSecret.upsert` → `Integration.update(action_required)` | `VAULT_ENCRYPTION_KEY` | token + introspection | posts `{type,provider,state_id,status}` | **PARTIAL** — logic tested; live unproven |
| Discover resources | `POST .../connections/{id}/discover` | `runDiscovery()` | `IntegrationResource.createMany` | — | Meta/Google/TikTok/Pinterest/LinkedIn/X/Threads/Telegram | lists Pages/channels/boards | **PARTIAL** |
| Select resources | `POST .../connections/{id}/resources` | explicit selection | `IntegrationResource.update(selected)` | — | — | only previously-returned ids accepted | **PARTIAL** |
| Verify connection | `POST .../connections/{id}/validate` | `probeProvider()` | `Integration.update(status)` | — | provider probe | `connected` only if probe ok **and** core scopes granted **and** a resource selected | **PARTIAL** |
| Refresh token | `POST .../connections/{id}/refresh` | `refreshOAuthConnectionToken()` | `IntegrationSecret.upsert` (rotation) | provider secret | token endpoint | `invalid_grant` → `revoked` | **PARTIAL** |
| Disconnect | `POST .../connections/{id}/revoke` | `revokeOAuthConnection()` | secrets deleted, `status=revoked` | — | Google revoke only | `providerNotified:false` reported for others | **PARTIAL** |
| Status badge | derived | `statusPresentation()` | — | — | — | 9 distinct states, never optimistic | **PASS — code path verified by test** |

**Nine UI states** are distinguishable (brief §6 requirement): *Not configured*
(creds missing), *Setup required*, *Authorization pending*, *Connected · verified*,
*Connected · missing permissions*, *Token expired*, *Revoked*, *Error*, and
*Action required* with blocker copy. Publishing-unavailable is surfaced via the
capability matrix, not this badge.

---

## 3. Integrations view (`/api/tools`)

Component: `src/components/views/integrations-view.tsx`.

| Control | Endpoint | Notes | Status |
|---|---|---|---|
| List tools | `GET /api/tools` | returns connection status; `active` only after a successful provider test | **PARTIAL** |
| Connect (credentials) | `POST /api/tools` | stores as `credentials_submitted`, **never** `active` | **PARTIAL** |
| Test connection | `PATCH /api/tools/{id}` with `action=test` | rejects client-supplied `status` (`status_not_client_settable`) | **PARTIAL** |
| Disconnect | `DELETE /api/tools/{id}` | | **PARTIAL** |

This view covers non-social tools (ads, email, commerce). It is **not** a second
social-account path: it cannot create a social OAuth connection, and it cannot
mark one connected. Enforcement is asserted by
`tests/social-oauth-contract.test.mjs` → *"integrations view cannot declare a
tool connected without a provider test"*.

---

## 4. Legacy surfaces removed from the connection path

| Surface | Before | After | Evidence |
|---|---|---|---|
| `POST /api/social` | flipped a `SocialConnection` row to `connected` locally | **410** `legacy_social_flow_disabled` | runtime probe (503 without auth, 410 with) + unit test |
| `GET /api/social` | listed **every tenant's** rows | tenant-scoped by session JWT | source + test |
| `POST /api/social-accounts` | stored a pasted token as `active` | **410** `oauth_required` | source + test |
| `src/components/alo/SocialView.tsx` | had a fake Connect | no Connect; links to canonical view | source + test |
| `capability-matrix` | counted `SocialAccount.status==='active'` as connected | counts only verified `Integration` rows | **fixed in this change** |
| `capability-matrix` | counted `TELEGRAM_BOT_TOKEN` env as connected | env var is not a connection | **fixed in this change** |

---

## 5. Non-social dashboard areas

These were inspected for **dead controls and false-success responses** at source
level. None were exercised in a browser (BLOCKED — see §0).

| Area | Route surface | Observation | Status |
|---|---|---|---|
| CEO Dashboard metrics | `/api/dashboard*`, `/api/analytics` | reads DB; fails closed on outage | **BLOCKED** (live) |
| AI Workforce | `/api/workforce*` | returns honest 503 when no local model | **PARTIAL** — verified by smoke probe |
| AI Command / Agents / Models | `/api/v1/ai/*`, `/api/workforce/models` | provider-backed, no fake success | **BLOCKED** (live) |
| Media Studio / video | `/api/video/*` | offline pipeline smoke test exists (`verify-media-pipeline.mjs`) | **PARTIAL** |
| CRM / leads | `/api/crm*` | tenant-scoped | **BLOCKED** (live) |
| SEO Engine | growth-os routes | SSRF guard proven by executed test (`127.0.0.1` refused) | **PARTIAL** |
| Campaigns / Content | `/api/content*` | publish status labels are honest (see §6) | **PARTIAL** |
| Analytics | `/api/analytics` | | **BLOCKED** (live) |
| Voice / Call Center / Contact Center | `/api/voice*`, `/api/voip/*` | 503 when unconfigured, reported honestly | **BLOCKED** (live) |
| Messages / Announcements | `/api/messages`, `/api/announcements` | | **BLOCKED** (live) |
| Audit Logs | `/api/audit-logs` | `IntegrationLog` rows written on callback/validate/revoke | **PARTIAL** |
| Team / RBAC | `/api/team`, settings admin auth | role gating in `proxy.ts` + `requireOwnerOrResponse()` | **PARTIAL** |
| Billing / Subscription | `/api/billing*` | | **BLOCKED** (live) |
| Settings / API keys / Webhooks | `/api/settings*` | secrets redacted in responses (smoke probe asserts `secretRedacted`) | **PARTIAL** |
| Super Admin | `/super-admin`, `/api/super-admin/*` | dedicated test files (`super-admin-*.test.mjs`) | **PARTIAL** |
| Backup / recovery | `/api/backups`, `/api/recovery/sweep` | `CRON_SECRET` constant-time gate | **PARTIAL** |

---

## 6. Publishing status honesty

`src/app/api/v1/social/publish/route.ts` distinguishes:

`draft` · `scheduled_local` · `scheduled` · `publishing` · `published` ·
`rejected` · `outcome_unknown` · `failed`.

Notable correct behaviours confirmed in source and in
`tests/social-publish-claims.test.mjs`:

- **Postiz absent** → `{ status: "scheduled_local", published: false,
  providerStatus: "not_configured", warning: "Saved locally only..." }`. It does
  **not** report a publication.
- A local DB write alone never sets `published`.
- `outcome_unknown` returns **202** with `retryAllowed: false` — an ambiguous
  provider response is not auto-resent.
- Duplicate-publish protection via `claimContentForPublish` /
  `markClaimSending` / `finalizeClaim` leases (`content_publish_busy` → 409).

Status: **PARTIAL** — logic verified by tests; no real post was published (and none
should be without explicit approval).

---

## 7. Authorization and tenant isolation

| Check | Evidence | Status |
|---|---|---|
| Unauthenticated API access refused | runtime: `401` with auth configured, `503 authentication_not_configured` without | **PASS** (runtime) |
| Authorize refuses before emitting a URL when unauthenticated | runtime: `{"error":"unauthorized"}` for every provider | **PASS** (runtime) |
| Every ledger query tenant-scoped | `companyId: ctx.companyId` in `connections/route.ts`, `validate`, `discover`, `revoke` | **PASS** (source) |
| No client-supplied `companyId` trusted | session context is the only source | **PASS** (source) |
| Secrets never returned | ledger returns `maskedValue` only; test asserts no plaintext token in responses | **PASS** (test) |
| SSRF guard on provider calls | executed test rejects loopback/private/metadata | **PASS** (test) |
| Token encryption + tamper detection | executed test (AES-256-GCM, both tamper cases) | **PASS** (test) |
| OAuth state single-use + TTL + provider binding | source + `social-oauth-contract` test | **PASS** (test) |
| Cross-tenant access attempt | **not executed** — requires a seeded two-tenant DB | **BLOCKED** |

---

## 8. Summary

| Status | Count |
|---|---|
| PASS — LIVE AND VERIFIED | **0** (nothing can be, without a provider or a browser) |
| PASS (runtime/test-verified, not live-provider) | 6 security/authorization checks |
| PARTIAL — IMPLEMENTED, SOME TESTS OR PROVIDERS BLOCKED | 20 areas |
| BLOCKED — EXTERNAL CREDENTIALS, APPROVAL OR INFRASTRUCTURE REQUIRED | 11 areas |
| FAIL — REQUIRED FUNCTIONALITY OR SECURITY TEST FAILED | **0** |

**The Admin Dashboard is NOT "FULLY VERIFIED".** It is *implemented and internally
consistent*, with the social connection path verified at code and test level and
unverified at provider level. The blockers are external, not code defects.
