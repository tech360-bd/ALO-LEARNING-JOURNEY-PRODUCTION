# ALO EDUCATION — Deployment Plan

> Section 23 deliverable. The 13 phases from master prompt Section 22, staging-first, with explicit human approval before production. References existing deploy artefacts: Dockerfile, docker-compose.yml, deploy.sh, ecosystem.config.js, cpanel config, standalone Next build.

## 1. Deployment principles

The master prompt Section 22 requires implementation in controlled phases, staging-first, with explicit human approval before production. Section 2 forbids deploying untested changes to production. Section 13 requires staging verification and production approval as steps 17–20 of the software development lifecycle.

This plan defines the 13 phases, the deploy artefacts, the staging-first flow, and the human-approval gates. No phase is marked complete until its exit criterion is met with evidence (see the implementation-status deliverable).

## 2. Existing deploy artefacts

The repository already carries the deploy tooling (audited in `ALO-EDUCATION-CURRENT-STATE-AUDIT.md` Section 12):

- `Dockerfile` — container image build for the Next.js standalone server.
- `docker-compose.yml` — local and staging orchestration (web + worker processes).
- `deploy.sh` — deployment entry script; safety-tested by `tests/deploy-script-safety.test.mjs`.
- `ecosystem.config.js` — PM2 process manager config (web + worker processes).
- `scripts/cpanel-start.mjs`, `scripts/cpanel-health.mjs` — cPanel shared-hosting entry and health probe.
- `scripts/prisma-dev-guard.mjs` — guards every `prisma` invocation against destructive operations.
- `scripts/verify-migrations.mjs` — pre-deploy migration verification.
- Standalone Next build: `npm run build` produces `.next/standalone/server.js`, started by `npm start` or `scripts/cpanel-start.mjs`.

`package.json` scripts:

- `build` — `next build && cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/`.
- `build:prod` — `prisma generate && next build && ...`.
- `start` — `NODE_ENV=production node .next/standalone/server.js`.
- `cpanel:build` — `npm ci && prisma generate && npm run build`.
- `cpanel:start` — `node scripts/cpanel-start.mjs`.
- `cpanel:health` — `node scripts/cpanel-health.mjs`.
- `verify` — `npm run typecheck && npm run lint && npm test`.

## 3. Environments

- **Development** — local `npm run dev` on port 3000; MySQL local or dev container.
- **Staging** — Docker Compose or cPanel staging tenant; full stack including GPU worker(s) where provisioned; runs the full `verify` + integration smoke tests before promotion.
- **Production** — standalone server behind a reverse proxy; deployed only after staging verification and explicit human approval.

## 4. The 13 phases (master prompt Section 22)

Each phase has: scope, exit criterion (measured), deploy artefacts touched, and human-approval gates.

### Phase 1 — Existing System Audit

- **Scope**: Inventory every existing project, repository, database, API, service, and deployment. Delivered as `ALO-EDUCATION-CURRENT-STATE-AUDIT.md`.
- **Exit criterion**: Audit document complete and grounded in measured counts (314 routes, 141 models, 5 migrations, 17 test artefacts).
- **Deploy impact**: None. Documentation only.
- **Human gate**: None.

### Phase 2 — Architecture and Repository Assessment

- **Scope**: Evaluate all 117 GitHub repositories; prepare the integration compatibility matrix; select components. Delivered as the Master-Architecture, GitHub-Integration-Report, Open-Source-Licence-Report, and Model-Hardware-Report documents.
- **Exit criterion**: 117-repo catalogue in `src/lib/catalogs/integration-registry-117.ts` with licence/runtime/hardware/method/status per entry; selection status recorded.
- **Deploy impact**: Additive TypeScript file only; no route or schema change.
- **Human gate**: Licence review for any `restricted` repo before status flip to `selected`.

### Phase 3 — Central Control Plane

- **Scope**: Implement organisation, project, department, permission, task, and integration registries. Migrations M1 (departments catalogue), M2 (skills registry), M3 (integration catalogue table).
- **Exit criterion**: 100 departments seeded; 49 skills seeded; integration catalogue table created and populated from the TS file; permission checks enforced.
- **Deploy impact**: Additive migrations; new catalogue routes under `/api/catalogues/*`.
- **Human gate**: Migration approval (additive); production deploy approval.

### Phase 4 — AI Model Infrastructure

- **Scope**: Implement local model management, routing, health checks, resource controls. Migration M7 (model registry fields). Model Router implementation.
- **Exit criterion**: Model Router routes a `cpu-ok` task to a local model; refuses a task requiring `40gb+` when no such worker exists; refuses external routing without explicit flag.
- **Deploy impact**: Additive migration; new `/api/models/*` routes; GPU worker Docker services (where provisioned).
- **Human gate**: External AI provider enable requires human approval + data-owner sign-off.

### Phase 5 — AI Employee and Agent System

- **Scope**: Implement registries, roles, skills, reporting lines, assignments, task execution. Migrations M5 (agent fields) and M6 (employee fields). Phased registration begins (Phase A of the agent/employee phased plans).
- **Exit criterion**: Agent registry carries 14 fields; employee registry carries 17 fields; scheduler activates agents task-by-task with resource-aware concurrency; reporting lines enforce human-in-the-loop.
- **Deploy impact**: Additive migrations; new `/api/agents/*` and `/api/employees/*` extensions.
- **Human gate**: Agent/employee suspension is human-recorded; sensitive task approvals gate.

### Phase 6 — Super Admin Dashboard

- **Scope**: Connect all management modules to real backend services. New dashboard pages for AI Command Centre, Skills Registry, 100-dept catalogue, 117-repo catalogue, web-intelligence monitoring, model-router control.
- **Exit criterion**: Every dashboard module reads from a real API route; no static demo pages; `route-dispatch.test.mjs` covers new routes.
- **Deploy impact**: New App Router pages under `src/app/admin/`; new API routes.
- **Human gate**: None for staging; production deploy approval.

### Phase 7 — MarketingOS Integration

- **Scope**: Connect marketing agents, campaign management, CRM, SEO, research, content production. Shared access to MarketingOS data through controlled API (no merge).
- **Exit criterion**: Agents assignable to MarketingOS tasks; every task carries project ID, department ID, owner, permissions, execution history.
- **Deploy impact**: New `/api/marketing/agents/*` routes; no MarketingOS schema change.
- **Human gate**: Spend-related actions (ad budget, email send) human-gated.

### Phase 8 — Web Intelligence

- **Scope**: Website audits, monitoring, browser automation, research. Migration M4 (web-intelligence checks). Playwright worker.
- **Exit criterion**: Authorised websites checked for availability, SSL, broken links, SEO, security headers, Core Web Vitals; evidence and timestamps recorded; no intrusive tests without authorisation.
- **Deploy impact**: Additive migration; new `/api/web-intel/*` routes; browser-automation worker.
- **Human gate**: Intrusive test authorisation; production deploy approval.

### Phase 9 — Software Engineering Agents

- **Scope**: Repository analysis, coding, testing, pull requests, staging, approval workflows. Coding-agent worker (OpenHands/SWE-agent/Aider) in isolated workspace.
- **Exit criterion**: Coding agent produces a PR against an authorised repo; PR-only (no production write); human review required before merge.
- **Deploy impact**: Coding-agent worker Docker service; no production network access.
- **Human gate**: PR review (human); production deploy approval.

### Phase 10 — Media Production

- **Scope**: Image, video, audio, document, long-form production. Media render worker (ComfyUI, FFmpeg, video models).
- **Exit criterion**: Short-form video produced; long-form video pipeline runs scene-by-scene up to 60 minutes; individual scenes regeneratable.
- **Deploy impact**: Media render worker Docker service on GPU worker(s).
- **Human gate**: Long-form video publish human-gated; GPU worker procurement required (REMAINS if not provisioned).

### Phase 11 — Department Automation

- **Scope**: Build and test department-specific workflows for representative departments.
- **Exit criterion**: At least one workflow per group (10 workflows) runs end to end with audit trail and approval gates.
- **Deploy impact**: Workflow definitions (data, not schema).
- **Human gate**: Per-workflow approval gates per Section 13.

### Phase 12 — Security and Quality

- **Scope**: Permission tests, security checks, regression tests, backups, recovery tests.
- **Exit criterion**: All security controls from the Security Report verified by test; backup-verify-rotate drill completed; recovery-sweep completed; BCDR recovery drill timed.
- **Deploy impact**: New tests; no schema change.
- **Human gate**: Security sign-off before production.

### Phase 13 — Staging and Production

- **Scope**: Deploy to staging first; require verified tests and explicit human approval before production.
- **Exit criterion**: Staging passes `verify` + integration smoke tests; human approval recorded; production deployed; health probe green; rollback plan ready.
- **Deploy impact**: Production deployment.
- **Human gate**: Explicit human approval for production (master prompt Section 24 criterion 20).

## 5. Staging-first flow

Every deploy to production follows this flow:

1. **Build** — `npm run build:prod` (or `cpanel:build`) on a clean checkout.
2. **Verify** — `npm run verify` (typecheck + lint + test).
3. **Migrate (staging)** — `npm run db:migrate:deploy` on staging; `verify:migrations` passes.
4. **Deploy (staging)** — `deploy.sh` to staging; `cpanel:health` green.
5. **Smoke (staging)** — `npm run test:integration` (login, integrations, ollama, SMS, voice) on staging.
6. **Approval** — human approval recorded in `AuditLog` (action `deployment.promote`).
7. **Migrate (production)** — `db:migrate:deploy` on production; `verify:migrations` passes.
8. **Deploy (production)** — `deploy.sh` to production; `cpanel:health` green.
9. **Monitor** — Super Admin Dashboard monitoring modules watch for errors; rollback plan ready.

No step is skipped. Step 6 is the hard human gate; no automated path promotes to production.

## 6. Blue/green for the Next.js app

The standalone Next.js build supports blue/green deployment:

- Two production targets (blue, green) behind the load balancer.
- New build deployed to the inactive target; health probe checked.
- Load balancer switches traffic to the new target.
- Old target kept warm for immediate rollback if errors spike.

This is the application-level rollback mechanism; see the Rollback-Plan deliverable for the full procedure.

## 7. Database migration deploy

- `db:migrate:deploy` applies pending additive migrations.
- `verify-migrations.mjs` runs pre-deploy to confirm migrations apply cleanly.
- `prisma-dev-guard.mjs` blocks any destructive migration in non-production.
- Migrations are additive only (Database-Impact Report); rollback is structural, not destructive.

## 8. Worker deployment

GPU/CPU workers deploy independently of the web app:

- Worker images built from their Dockerfiles (Ollama, vLLM, ComfyUI, etc.).
- Workers register with the control plane on start; the Model Router discovers them.
- A worker can be drained (stop accepting new tasks, finish in-flight) and restarted without affecting the web app.
- `CircuitBreakerState` opens on a failing worker; traffic re-routes.

## 9. Rollback readiness

Every deployment ships with rollback readiness (see the Rollback-Plan deliverable):

- Database: additive migrations are reversible by nulling new columns; point-in-time recovery available.
- Application: blue/green switch back to the previous target.
- Integrations: `CircuitBreakerState` opens to disable a misbehaving integration; `status=suspended` revokes an agent.
- Feature flags: new features behind flags, disabled if issues arise.

## 10. Environment variable and configuration management

Each environment (development, staging, production) has its own configuration set, managed through environment variables read at startup. The deployment plan treats configuration as a first-class artefact:

- **Development** — `.env.local` and `.env` (git-ignored); local MySQL and local AI endpoints (Ollama on localhost).
- **Staging** — environment variables injected by the Docker Compose or cPanel staging tenant; staging database; staging OAuth credentials (separate from production).
- **Production** — environment variables injected by the deployment platform; production database; production OAuth credentials; `ENCRYPTION_KEY` and `DATABASE_URL` provisioned via the secrets manager, never in the repository.

The `tests/deploy-script-safety.test.mjs` fails the build if any secret pattern appears in deploy artefacts. The `scripts/prisma-dev-guard.mjs` ensures the production `DATABASE_URL` is never used for a destructive `prisma` command. Configuration drift between environments is detected by a pre-deploy diff that compares the staged environment against the production template and flags any missing variables.

## 11. Health and post-deploy monitoring

After every production deployment, the following checks run automatically and feed the Super Admin Dashboard monitoring modules:

- `cpanel:health` (or load-balancer health probe) returns 200 within 60 seconds.
- Auth smoke: a synthetic login succeeds and issues a session.
- CRM smoke: a read of a known record succeeds under auth.
- Migration smoke: `verify:migrations` reports all migrations applied.
- Worker heartbeat: each registered GPU/CPU worker reports healthy within 5 minutes.
- Error rate: the error rate over the first 30 minutes stays below threshold; if it spikes, the rollback decision tree (Rollback-Plan Section 12) triggers.

A deployment is not considered complete until these checks pass. If any check fails and cannot be remedied quickly, the blue/green switch reverts traffic to the previous target.

## 12. Acceptance against the master prompt

| Section | Requirement | How this plan satisfies it |
|---|---|---|
| 22 | 13 controlled phases | Section 4. |
| 22 Phase 13 | Staging first, human approval before production | Section 5 steps 3–6. |
| 2 | Never deploy untested changes to production | Section 5 verify + smoke gates. |
| 13 SDLC steps 17–20 | Staging, verify, approve, deploy, monitor | Section 5. |
| 24 | Staging works; production has explicit human approval | Section 5 step 6. |

The deployment plan is staging-first and human-gated. No production deployment occurs without verified tests and an explicit approval record in `AuditLog`.
