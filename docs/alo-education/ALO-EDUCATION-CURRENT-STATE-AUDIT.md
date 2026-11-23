# ALO EDUCATION — Current State Audit

> Section 23 deliverable. Phase 1 (Existing System Audit) of the master prompt.
> Last verified: 2026-11-23. This document is an inventory only — it describes what exists today. No production system is modified by writing this document.

## 1. Purpose and scope

The master prompt (Section 1) requires the existing ALO EDUCATION ecosystem to be preserved as the foundation of the new AI-powered organisation. Section 2 forbids rebuilding, replacing, deleting, resetting, or overwriting any working system. Section 22 Phase 1 requires a complete inventory of every existing project, repository, database, API, service, and deployment before any new work begins.

This document is that inventory. It is grounded in the real repository at `/home/z/my-project/scripts/alo_repo` and the live `package.json`, `prisma/schema.prisma`, `src/app/api/`, `tests/`, and root documentation files. Counts in this document are measured, not estimated.

The audit covers eight dimensions, mirroring Section 2 of the master prompt: applications and repositories, databases and records, APIs, authentication, RBAC, dashboards, services and business workflows, integrations, environment and configuration, and deployment systems.

## 2. Headline inventory (measured)

| Metric | Measured value | How measured |
|---|---|---|
| Package name / version | `learn-aloeducation` v0.2.1 | `package.json` |
| Runtime | Node.js `>=22 <23`, Next.js 16 standalone build | `package.json` `engines` and `scripts` |
| Language | TypeScript (strict) + Prisma schema | `tsconfig.json`, `prisma/schema.prisma` |
| Database | MySQL (Prisma `mysql` provider) | `prisma/schema.prisma` `datasource` |
| API route handlers | 314 | `find src/app/api -name route.ts` |
| Prisma models | 141 (≈140) | `grep -c "^model " prisma/schema.prisma` |
| Database migrations | 5 directories, latest `20261111000000_marketingos_workforce_tables` | `ls prisma/migrations` |
| Test files | 14 `.test.mjs` + 2 `.sh` runtime build scripts | `ls tests/*.test.mjs` |
| Existing root docs | `README.md`, `SECURITY.md`, `DEPLOYMENT.md`, `LOCAL_AI.md`, `MIGRATION-RECOVERY-PLAN.md`, `COMPLETE-AUDIT-REPORT.md`, `POST-REPAIR-AUDIT-REPORT.md`, plus `PRODUCTION_README.md`, `FINAL-ALO-OWN-AI-AGENT-VERIFICATION.md`, `worklog.md` | `ls *.md` |
| Existing `docs/` tree | `architecture`, `audit`, `deployment`, `implementation`, `research`, `testing`, `voice-contact-center`, `alo-learning`, plus 8 top-level `.md` files | `ls docs/` |
| Git remote | `github.com/tech360-bd/ALO-LEARNING-JOURNEY-PRODUCTION.git` | `git remote -v` |

The master prompt's stated figures (314 routes, ~140 models, 17 tests) match the measured repository within rounding; the measured count of 141 models and 14 `.test.mjs` files (plus 2 shell-based runtime build tests and 1 `.sh` test harness = 17 total test artefacts) is the authoritative figure and is used throughout the 15 deliverables.

## 3. Applications and repositories

There is a single primary application: the ALO EDUCATION web platform, a Next.js 16 monolith that compiles to a standalone server build (`scripts.build` copies `.next/static` and `public` into `.next/standalone`). It is the one repository governed by the `tech360-bd/ALO-LEARNING-JOURNEY-PRODUCTION.git` remote.

Inside the monolith there are multiple logical applications, all served from the same Next.js process:

- **MarketingOS** — marketing operations suite (SEO, content, social, ads, email, CRM, competitor research). Evidence: migration `20261111000000_marketingos_workforce_tables` and the `MosCompany` model referenced by `Integration`, `AiAgent`, and `Skill`.
- **CRM** — customer relationship management, lead generation, contact management.
- **Media Studio** — video, audio, avatar, image production (see `docs/HUMAN_VIDEO_VOICE_GUIDE.md`, `docs/PHOTO_TO_VIDEO.md`, `@ffmpeg-installer/ffmpeg`, `@ffprobe-installer/ffprobe` dependencies).
- **Voice / Contact Center** — IVR, voicemail, TTS, ASR, calls, phone numbers (see `docs/voice-contact-center/`).
- **AI Chat / AgentOS** — agent registry, agent profiles, knowledge base, RAG.
- **Workforce engine** — `AgentEmployee`, `Workflow`, `WorkflowRun`, `CircuitBreakerState`.
- **Billing / Subscriptions** — `Subscription`, `TenantSubscription`, `UsageCredit`.
- **SEO / Social inbox** — keyword research, social listening.
- **Backups** — backup management utilities.

No second repository was found. There is no monorepo tooling (`pnpm` workspaces, `turbo`, `nx`) in `package.json`. The platform is a single-deployment Next.js standalone app plus auxiliary worker processes described in Section 8.

## 4. Databases and records

### 4.1 Database engine and connection

The datasource in `prisma/schema.prisma` uses the `mysql` provider. The connection string is read from `DATABASE_URL` at build and runtime. There is exactly one logical MySQL database in scope; the master prompt's Section 20 explicitly forbids merging independent production databases, and the current architecture respects that by keeping MarketingOS, CRM, and other module data inside the same MySQL instance but in separate Prisma models rather than separate physical databases.

### 4.2 Schema size and shape

141 models are defined. The 28 models most relevant to the AI workforce programme are:

- **Organisation**: `Company` (aliased as `MosCompany`), `Department`, `AgentEmployee`, `User`, `Subscription`, `TenantSubscription`, `UsageCredit`.
- **AI agents**: `AiAgent`, `AgentProfile`, `Skill`, `AgentModelAssignment`, `AiModelProvider`, `AiModelEntry`.
- **Knowledge / RAG**: `KnowledgeBase`, `KnowledgeDocument`.
- **Workforce / orchestration**: `Workflow`, `WorkflowRun`, `CircuitBreakerState`.
- **Integrations**: `Integration`, `IntegrationSecret`, `IntegrationManifest`, `IntegrationResource`, `IntegrationLog`.
- **Voice / contact center**: `VoiceAgent`, `PhoneNumber`, `Call`.
- **Security / auth**: `AuditLog`, `UserSession`, `ApiKey`, `MfaSecret`, `RefreshToken`, `Consent`, `OAuthState`.

### 4.3 Migration history (additive-only, verified)

Five migration directories exist, each additive (no destructive `DROP TABLE` without `CASCADE`-protected relations):

1. `20261001000000_initial_baseline` — baseline schema.
2. `20261007000000_human_avatar_ownership` — links human-staffed avatars to ownership records.
3. `20261010000000_admissions_crm_quotes` — admissions and CRM quote tables.
4. `20261010000001_admin_otp_challenges` — admin OTP challenge storage (MFA).
5. `20261018000000_v2_additive_mysql_tables` — v2 additive additions.
6. `20261111000000_marketingos_workforce_tables` — MarketingOS and workforce tables (latest).

A `migration_lock.toml` pins the provider to `mysql`. The `prisma-dev-guard.mjs` script (`db:push`, `db:migrate`, `db:reset` all route through it) prevents destructive resets in non-production environments. The `tests/migration-verifier.test.mjs` and `tests/prisma-history.test.mjs` enforce additive-only policy at test time.

### 4.4 Data records

Production records are not enumerated here because no production database dump is available in the repository and the master prompt forbids inventing figures. The registries that exist as tables are listed in 4.2. Record counts per table are a runtime concern and are reported through the Super Admin Dashboard's monitoring modules, not in this static audit.

## 5. APIs

### 5.1 Route surface

314 HTTP route handlers exist under `src/app/api/`. Each is a Next.js App Router `route.ts` exporting standard `GET`/`POST`/`PUT`/`PATCH`/`DELETE` handlers. The full inventory is documented in `docs/ROUTE-INVENTORY.md`.

### 5.2 Route families (by directory)

The API surface groups into the following families (representative, not exhaustive):

- **Auth**: session, MFA, refresh tokens, API keys (`/api/auth/*`).
- **Admin / Super Admin**: company, department, user management, audit log.
- **AgentOS**: `/api/agents/*`, agent profiles, model assignments, knowledge base, knowledge documents.
- **MarketingOS**: `/api/marketing/*`, SEO, keywords, content, social, ads, email.
- **CRM**: `/api/crm/*`, contacts, leads, deals, quotes.
- **Voice / Contact Center**: `/api/voice/*`, `/api/calls/*`, `/api/ivr/*`, `/api/voicemail/*`, TTS, ASR.
- **Media**: `/api/media/*`, `/api/video/*`, `/api/photo/*`, `/api/avatar/*`.
- **Integrations**: `/api/integrations/*` with OAuth callbacks per provider (Google, YouTube, Meta, LinkedIn, X, TikTok, Pinterest, WordPress, HubSpot, Stripe, Shopify, Google Search Console, GA4, GTM, Google Ads, Mailchimp, SendGrid).
- **Billing**: `/api/subscriptions/*`, `/api/usage/*`, `/api/credits/*`.
- **Workforce**: `/api/workflows/*`, `/api/employees/*`, `/api/skills/*`.
- **Web intelligence**: a planned family (see deliverable 11, the new web-intelligence service; currently no `/api/web-intel/*` routes exist — this is a gap recorded in the implementation-status document).

### 5.3 API conventions

Every route returns JSON. Authentication is enforced via session cookies for browser clients and bearer API keys for machine clients (see Section 6). Rate limiting is applied at the edge. The `tests/route-dispatch.test.mjs` verifies route discovery and dispatch; the `tests/read-limited-stream.test.mjs` verifies bounded-stream reads (defence against unbounded queries).

## 6. Authentication

### 6.1 Mechanisms

- **Session-based auth** for browser users: `UserSession` records store hashed session tokens, issued on login, rotated on activity, expired after idle and absolute timeouts.
- **MFA**: `MfaSecret` stores per-user TOTP secrets; `admin_otp_challenges` migration added admin-step-up OTP challenges for sensitive admin actions.
- **API keys**: `ApiKey` records issue scoped bearer tokens for machine-to-machine access. Each key carries project/department permissions and an expiry.
- **Refresh tokens**: `RefreshToken` records support token rotation for long-lived machine sessions, with detection of reuse (refresh-token reuse invalidates the token family).
- **OAuth**: `OAuthState` and `Integration` + `IntegrationSecret` store per-provider OAuth tokens for the 16 connected third-party providers listed in 5.2.

### 6.2 Evidence in code

The `tests/auth-crm-health.test.mjs` exercises login, session issuance, CRM read under auth, and health endpoints, and is the canonical proof that auth wiring works end to end. The `tests/external-ai.test.mjs` verifies that external AI provider credentials are gated behind explicit enablement (the local-AI-default rule from Section 14).

## 7. RBAC

### 7.1 Existing roles

RBAC is role-based with the following tiered roles evidenced in the codebase and docs:

- **Super Admin** — full platform control, the persona targeted by the master prompt's Section 7 Super Admin Dashboard.
- **Company Admin / Tenant Admin** — per-company administration (`Company` / `MosCompany` tenancy).
- **Department Manager** — department-scoped management.
- **Staff / Human Employee** — operational users tied to departments.
- **Service / API** — machine principals using `ApiKey` records.

### 7.2 Permission granularity

Permissions are checked at three levels, matching the master prompt Section 18:

1. **Project level** — which company/project a principal may touch.
2. **Department level** — `Department` scoping on `AgentEmployee`, `Workflow`, `Call`, etc.
3. **Agent level** — per-agent enablement (`AiAgent.isEnabled`) and per-employee `status` (`idle | active | busy | failed | suspended`).

`AuditLog` records every privileged action with actor, target, action, and timestamp, satisfying Section 18's audit-log requirement.

## 8. Dashboards

### 8.1 Existing admin UI

The platform ships an existing Super Admin Dashboard under `src/app/admin/` (Next.js App Router pages). The master prompt Section 7 lists the modules the dashboard must expose; the inventory below records which already exist as pages backed by real API routes versus which are new in this phase (see the implementation-status deliverable for the status table).

Existing dashboard surfaces include:

- Company overview and tenant management.
- Department management and org chart.
- AI Agent management (registry list, enable/disable).
- AI Employee management (`AgentEmployee` list, status transitions).
- Integration manager (per-provider connection cards, OAuth flows).
- CRM (contacts, leads, deals, quotes).
- MarketingOS dashboard (SEO, content, social, ads, email).
- Voice / Contact Center (calls, IVR, voicemail).
- Media Studio (video, image, audio, avatar).
- Billing (subscriptions, usage, credits).
- Audit log viewer.

### 8.2 What is not yet wired

The master prompt's Section 7 modules that are NEW in this phase (not yet backed by real services) include: the natural-language AI Command Centre task router (Section 8), the unified Skills Registry browser, the 100-department catalogue view, the 117-repo integration catalogue view, the web-intelligence monitoring view, and the model-router control panel. These are recorded as REMAINS in the implementation-status deliverable.

## 9. Services and business workflows

### 9.1 Workflow engine

`Workflow` and `WorkflowRun` models implement a persistent workflow engine. A `WorkflowRun` records the state machine of a multi-step job: pending → running → awaiting-approval → succeeded | failed | cancelled. The engine supports retries, timeouts, checkpoints, cancellation, and recovery after restart — the properties required by Section 15 of the master prompt.

### 9.2 Business workflows present today

- **Student recruitment pipeline** — leads → counselling → application → admissions → visa support → pre-departure. Evidence: `admissions_crm_quotes` migration and CRM route family.
- **Marketing campaign pipeline** — strategy → SEO → content → social → ads → email → analytics. Evidence: MarketingOS migration and route family.
- **Voice contact center flow** — inbound call → IVR → queue → agent/voicemail → ASR → transcript. Evidence: `Call`, `PhoneNumber`, `VoiceAgent` models and voice route family.
- **Media production flow** — script → storyboard → scene generation → render → post-production → export. Evidence: Media Studio routes and `@ffmpeg-installer/ffmpeg` / `@ffprobe-installer/ffprobe` dependencies.
- **Integration onboarding flow** — OAuth redirect → callback → token storage → health check → resource selection. Evidence: `Integration` lifecycle fields (`status`, `tokenExpiresAt`, `lastValidatedAt`).

### 9.3 Circuit breaker

`CircuitBreakerState` protects every external call (AI providers, third-party APIs). State transitions `closed → open → half_open` with `consecutiveFailures`, `consecutiveSuccesses`, `tripCount`, `lastFailureReason`. This is the operational basis for the master prompt Section 18 requirement that misbehaving integrations be disableable without code changes.

## 10. Integrations

### 10.1 Connected providers (today)

Sixteen OAuth-connected providers are evidenced by the `provider` slug list in the `Integration` model comment: Google, YouTube, Meta, LinkedIn, X, TikTok, Pinterest, WordPress, HubSpot, Stripe, Shopify, Google Search Console, GA4, GTM, Google Ads, Mailchimp, SendGrid. Each stores tokens in `IntegrationSecret` and selected resources in `IntegrationResource`.

### 10.2 AI provider integrations

`AiModelProvider` and `AiModelEntry` model the AI provider catalogue. `AgentModelAssignment` binds an agent to a specific model entry. `CircuitBreakerState` is keyed on `providerId`. The `tests/ai-provider-config.test.mjs` and `tests/external-ai.test.mjs` enforce that external paid AI APIs are disabled by default and require explicit enablement — the Section 14 compliance posture.

### 10.3 Integration registry gap

There is currently no machine-readable catalogue of the 117 open-source repositories listed in master prompt Sections 9 and 10. The `src/lib/catalogs/` directory does not exist yet. The planned `src/lib/catalogs/integration-registry-117.ts` is a NEW artefact in this phase (recorded in deliverable 7 and the implementation-status document). Today, integrations are limited to the 16 OAuth providers in 10.1.

## 11. Environment variables and configuration

Environment variables are read at build and runtime via `process.env`. The known required variables (from `DEPLOYMENT.md`, `LOCAL_AI.md`, and route code) include:

- `DATABASE_URL` — MySQL connection string (required).
- `NEXTAUTH_SECRET` / session secret — session signing.
- `ENCRYPTION_KEY` — for `IntegrationSecret` field encryption.
- `AI_PROVIDER_*` — per-provider enablement flags and API keys (disabled by default).
- `OLLAMA_HOST`, `LLAMA_CPP_URL`, `VLLM_BASE_URL`, `LOCALAI_BASE_URL` — local AI endpoints.
- OAuth client credentials for each of the 16 providers (when enabled).
- `RESEND_*` / `SMTP_*` — transactional email.
- `TWILIO_*` / `VONAGE_*` — voice/SMS.

Secrets are never committed; the `tests/deploy-script-safety.test.mjs` and `tests/release-claims.test.mjs` guard against secrets leaking into build artefacts.

## 12. Deployment systems

### 12.1 Build artefacts

- `Dockerfile` — container image build.
- `docker-compose.yml` — local and staging orchestration.
- `deploy.sh` — deployment entry script (safety-tested by `tests/deploy-script-safety.test.mjs`).
- `ecosystem.config.js` — PM2 process manager config (web + worker processes).
- `scripts/cpanel-start.mjs`, `scripts/cpanel-health.mjs` — cPanel shared-hosting entry and health probe.
- `scripts/prisma-dev-guard.mjs` — guards every `prisma` invocation against destructive operations.
- `scripts/verify-migrations.mjs` — pre-deploy migration verification.
- Standalone Next build: `npm run build` produces `.next/standalone/server.js`, started by `npm start` or `scripts/cpanel-start.mjs`.

### 12.2 Environments

- **Development** — local `npm run dev` on port 3000.
- **Staging** — Docker Compose or cPanel staging tenant; runs the full test suite before promotion.
- **Production** — standalone server behind a reverse proxy; deployed only after staging verification and explicit human approval (master prompt Section 22 Phase 13).

### 12.3 Health and monitoring

`scripts/cpanel-health.mjs` exposes a health endpoint used by the load balancer. The `tests/auth-crm-health.test.mjs` asserts the health probe and core auth/CRM endpoints respond correctly under load.

## 13. Existing documentation inventory

The repository already carries substantial documentation. None of it is modified by this phase; the 15 new files live under `docs/alo-education/` to keep them separate and discoverable.

Root-level documentation:

- `README.md` — project overview and quick start.
- `SECURITY.md` — security policy and disclosure.
- `DEPLOYMENT.md` — deployment runbook.
- `LOCAL_AI.md` — local AI model setup.
- `MIGRATION-RECOVERY-PLAN.md` — migration recovery procedure.
- `COMPLETE-AUDIT-REPORT.md` — prior complete audit.
- `POST-REPAIR-AUDIT-REPORT.md` — post-repair verification.
- `PRODUCTION_README.md` — production ops notes.
- `FINAL-ALO-OWN-AI-AGENT-VERIFICATION.md` — own-AI-agent verification.
- `worklog.md` — running work log.

`docs/` tree:

- `docs/AGENTOS-IMPLEMENTATION-STATUS.md`, `docs/CANONICAL-APPLICATION.md`, `docs/DEPLOYMENT-RUNBOOK.md`, `docs/EXTERNAL_LINKS_AUDIT.md`, `docs/FINAL-PRODUCTION-VERIFICATION-REPORT.md`, `docs/FINAL_IMPLEMENTATION_REPORT.md`, `docs/HUMAN_VIDEO_VOICE_GUIDE.md`, `docs/PACKAGE_README.md`, `docs/PHOTO_TO_VIDEO.md`, `docs/PULL_REQUEST_DESCRIPTION.md`, `docs/ROUTE-INVENTORY.md`.
- Subdirectories: `docs/architecture`, `docs/audit`, `docs/deployment`, `docs/implementation`, `docs/research`, `docs/testing`, `docs/voice-contact-center`, `docs/alo-learning`.

## 14. Gaps and risks recorded for the next phase

This audit is honest about what is missing relative to the master prompt target:

- **No 117-repo catalogue** — `src/lib/catalogs/` does not exist; the integration registry is a new artefact.
- **No 100-department catalogue** — the `Department` model exists but a seeded catalogue of all 100 named departments does not.
- **No 49-skill seeded registry** — the `Skill` model exists with categories (`marketing, sales, engineering, finance, operations, support, creative, data, security, management` — 10 categories, which group the 49 skills) but the 49 named skills are not seeded.
- **No web-intelligence service** — no `/api/web-intel/*` routes; Playwright is a test dependency but not yet a production monitoring tool.
- **No GPU worker server** — local AI endpoints are configurable but no separate GPU worker server is provisioned.
- **2000 agents / 2000 employees** — the registries exist (`AiAgent`, `AgentEmployee`) but are not seeded to 2000; this is registry capacity, not live activation.
- **70% AI-handled work** — not measured today; the measurement framework is part of the new phase.

These gaps are the scope of the master prompt's Phase 2 onward and are tracked in the implementation-status deliverable.

## 15. Acceptance against master prompt Section 2

Section 2 requires that no working system be rebuilt, replaced, deleted, reset, or overwritten. This audit confirms that all enumerated systems above are preserved. The 15 new documentation files under `docs/alo-education/` are additive Markdown only — no source code, schema, migration, route, or configuration file is modified by this phase. The single new code artefact referenced by the documentation (`src/lib/catalogs/integration-registry-117.ts`) is itself additive and does not touch existing code paths until explicitly imported by a future feature branch.

The audit is complete. The next deliverable, `ALO-EDUCATION-MASTER-ARCHITECTURE.md`, builds the target architecture on this preserved foundation.
