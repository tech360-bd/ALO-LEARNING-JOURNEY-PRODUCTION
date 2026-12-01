# Admin Dashboard functionality audit

**Code baseline:** `e4d3a4113d8240b66e27b98183b93fd15b8d04d5`, branch `arena/22242227-alo-learning-journey-productio`.
**Nature of this audit:** source-level inspection of every view mounted by `src/app/dashboard/page.tsx`, plus automated contract tests, a production build, and live HTTP probes against the built server with authentication enforced. **No control was clicked in a browser** (see §7).

**Overall verdict: `PARTIAL — IMPLEMENTED, SOME TESTS OR PROVIDERS BLOCKED`.**
No feature is called fully verified. Browser E2E and live provider verification are `BLOCKED`.

## 1. What is actually mounted

`src/app/dashboard/page.tsx` lazy-mounts 23 views through a `views` map; the sidebar exposes 24 nav entries (two point at `settings-view`). Views not in this map — students, admissions, fees, attendance, exams, departments, HR/payroll, backups, Super Admin screens — are **not reachable from this dashboard** and are therefore out of scope for a click-through audit of this surface.

| # | Nav item (section) | View module | API surface used | Interactive controls (`onClick`) | Status |
|---|---|---|---|---|---|
| 1 | CEO Dashboard (Main) | `dashboard-view` | `/api/dashboard` | 1 | PARTIAL — read-only metrics; not browser-exercised |
| 2 | AI Workforce (Workforce) | `workforce-view` | `/api/workforce/{stats,employees,departments,employees/[id],chat,tasks}` | 11 | PARTIAL — endpoints resolve and are tested by `ui-api-contract`; no browser run |
| 3 | Integrations (Connect) | `integrations-view` | `/api/tools`, `/api/tools/[id]` | 13 | **PARTIAL — fake `active` removed**, real `action=test` added; provider probes exist only for Google/Meta/Stripe |
| 4 | Social Accounts (Connect) | `social-accounts-view` | `/api/v1/integrations/connections`, `…/[provider]/authorize`, `…/connections/[id]/{discover,resources,validate,refresh,revoke}` | 11 | **PARTIAL — canonical OAuth wired**; no provider credentials |
| 5 | AI Command (AI) | `ai-command-view` | `/api/ai/chat` | 6 | PARTIAL — not browser-exercised |
| 6 | Media Studio (AI) | `media-studio-view` | `/api/ai/generate-image`, `/api/ai/chat` | 6 | PARTIAL |
| 7 | AI Agents (AI) | `ai-agents-view` | `/api/ai-agents`, `/api/ai/agents/[id]/run` | 5 | PARTIAL |
| 8 | AI Models (AI) | `ai-models-view` | `/api/v1/admin/ai-models` | 17 | PARTIAL |
| 9 | CRM (Marketing) | `crm-view` | `/api/crm/leads`, `/api/crm/deals`, `/api/leads/{import,export}` | 19 | PARTIAL |
| 10 | SEO Engine (Marketing) | `seo-view` | `/api/seo` | 10 | PARTIAL |
| 11 | Campaigns (Marketing) | `campaigns-view` | `/api/campaigns` | 5 | PARTIAL |
| 12 | Content (Marketing) | `content-view` | `/api/content` | 10 | PARTIAL — publishing semantics fixed (see SOCIAL-PUBLISHING-VERIFICATION) |
| 13 | Voice Agents (Voice Center) | `voice-agents-view` | `/api/v1/voice-agents`, `/api/v1/voice-agents/[id]`, `/api/v1/tts` | 11 | PARTIAL |
| 14 | Call Center (Voice Center) | `calls-view` | `/api/v1/calls`, `/api/v1/calls/[id]`, `/originate`, `/hangup`, `/transfer` | 12 | PARTIAL |
| 15 | Voice Studio (Voice Center) | `voice-studio-view` | `/api/v1/tts`, `/api/v1/asr`, `/api/v1/voice-clone-authorizations…` | 12 | PARTIAL |
| 16 | Contact Center (Voice Center) | `contact-center-view` | `/api/v1/agent-status`, `/api/v1/calls/*` | 17 | PARTIAL |
| 17 | Analytics (Reports) | `analytics-view` | `/api/analytics` | 6 | PARTIAL |
| 18 | Messages (Reports) | `messages-view` | `/api/messages`, `/api/users`, `/api/messages/[id]/read` | 7 | PARTIAL |
| 19 | Announcements (Reports) | `announcements-view` | `/api/announcements`, `/api/announcements/[id]` | 6 | PARTIAL |
| 20 | Audit Logs (Reports) | `audit-logs-view` | `/api/audit-logs` | 3 | PARTIAL |
| 21 | Team (Management) | `team-view` | `/api/team` | 7 | PARTIAL |
| 22 | Billing (Management) | `billing-view` | `/api/v1/billing/{credits,subscribe,usage,plans,invoices,payments}` | 13 | PARTIAL — `PlanDialog` posts to `/subscribe`; no live transaction |
| 23 | Subscription (Management) | `settings-view` | `/api/settings/company`, `…/sessions`, `…/webhooks`, `…/api-keys`, `…/security/password` | 15 | PARTIAL |
| 24 | Settings (Management) | `settings-view` | as above | 15 | PARTIAL |

**Why nothing here is `PASS`:** a `PASS` in this audit's terms requires a click-through with server-side authorisation, database, success *and* failure feedback, persistence after refresh, and a cross-tenant denial test. Without a browser and a seeded datastore only the source-level half is provable.

## 2. Duplicate / fake flows found and removed

| Location | Fake behaviour | Resolution |
|---|---|---|
| `POST /api/social-accounts` | Stored a pasted token and marked it `active` | 410 `oauth_required` |
| `POST /api/social` | Mutated `SocialConnection` locally; reported success | 410 `legacy_social_flow_disabled` |
| `SocialView.tsx` | "Connect via OAuth" called the fake endpoint | Now routed to the canonical dashboard flow and reads real `Integration` status |
| `POST /api/tools` | Any submitted credential ⇒ `status: 'active'` | `credentials_submitted`; never `active` |
| `PATCH /api/tools/[id]` | Client could send `status: 'active'` | Rejected (`status_not_client_settable`); only `action=test` can activate |
| `integrations-view` | Errors swallowed with `// silent`; no test/disconnect | Toasts on failure, real Test and Disconnect actions |
| `GET /api/social` | Returned **all tenants'** connection rows | Session-scoped to the caller's company |

## 3. Verification actually performed

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** — 0 errors |
| `npx eslint .` | **PASS** — 0 errors, 0 warnings |
| `node scripts/run-unit-tests.mjs` | **PASS** — 540 tests, 0 failures |
| `npm run build` (standalone + release SHA) | **PASS** |
| Live boot, `NODE_ENV=production`, auth enforced | `/api/health` → 503 (no DB, no in-app secrets); dashboard → 307 to `/login`; all audited APIs → 401 |
| OAuth callback error paths (live) | `unknown_provider`, `access_denied`, `missing_params` redirects correct; code+state with no datastore → 503 `datastore_unavailable` |
| Browser E2E | **BLOCKED** — Playwright's Chromium download fails in this sandbox and no system browser exists |
| Cross-tenant adversarial test | **BLOCKED** — needs two seeded tenants and a browser/API session |

Two pre-existing failures were found and fixed while running the suite:
- `tests/content-writers-defaults.test.mjs` asserted 48 dbgenerated models; the schema has 52, and it did not follow `...spread` identifiers. It also exposed a real omission: `marketplaceConnection.create` did not supply `errorLog`/`retryConfig` (MySQL 1364 on databases created before those defaults). Fixed in `src/app/api/v1/marketplace/projects/[projectId]/connections/route.ts`.
- `tsc` failed on five pre-existing errors where Prisma's delegate types are `any` (untyped `Map`); fixed with explicit local types in `supervisor/agents` and `production/jobs-and-growth`.

## 4. Security posture relevant to this audit

- Canonical integrations are tenant-scoped from the session (`getSessionContext`), never from a client-supplied `companyId`; every new/changed route re-checks `companyId` in its `where`.
- OAuth state is single-use, TTL-bounded, bound to user+company+provider, and claimed before the token exchange.
- Tokens are AES-256-GCM encrypted; only masked hints are returned. `vault.ts` fails closed in production when `VAULT_MASTER_KEY` is absent.
- All provider traffic goes through `requestProviderJson` (HTTPS, public DNS, DNS-pinned sockets, no redirects, bounded body, timeout).
- `POST /api/tools` now encrypts submitted credentials instead of storing plaintext JSON.

## 5. Deployment / CI evidence (unchanged from baseline)

Latest observed run `46309469400` on the baseline SHA: secret scan PASS; network preflight SKIPPED (credentials unusable); Docker build/runtime FAIL at the isolated migration step; CI validation FAIL at the migration step; Browser E2E FAIL before Playwright ran; deployment SKIPPED. `gh run view --log-failed` returned EOF, so the exact migration error is **unknown** — it is not guessed here.

## 6. What a reviewer must still do

1. Run the Playwright suite on a machine with a browser and a seeded MySQL database.
2. Click every control in the 24 nav entries, with success, failure, persistence and cross-tenant denial.
3. Provide provider credentials + approved test accounts to move any provider past `BLOCKED`.
4. Follow `PRODUCTION-ACCEPTANCE-REPORT.md` before any deploy.
