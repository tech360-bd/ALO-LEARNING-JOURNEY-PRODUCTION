# Production acceptance report

**Candidate:** branch `arena/22242227-alo-learning-journey-productio`, based on `e4d3a4113d8240b66e27b98183b93fd15b8d04d5`.
**Production acceptance: `BLOCKED — EXTERNAL CREDENTIALS, APPROVAL OR INFRASTRUCTURE REQUIRED`.**
Nothing was deployed, migrated, or written to production. No production endpoint, VPS, database or provider console was accessed.

## 1. What is proven about the candidate

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **PASS** (0 errors) |
| Lint | `npx eslint .` | **PASS** (0 errors, 0 warnings) |
| Unit/contract tests | `node scripts/run-unit-tests.mjs` | **PASS** — 540 tests, 0 failures |
| Production build | `npm run build` | **PASS** — standalone build; `RELEASE_SHA` written |
| Workflow lint | covered by `tests/workflows.test.mjs` inside the suite | **PASS** |
| Live boot with auth enforced | `NODE_ENV=production ALO_REQUIRE_AUTH=true` on the built server | App boots; `/dashboard` → 307 `/login`; audited APIs → 401; `/api/health` → 503 without a datastore |

## 2. What is NOT proven — and why it blocks release

1. **No CI/deploy pass exists.** The latest observed `Deploy to VPS` run (`46309469400`) on the baseline SHA: secret scan PASS, network preflight SKIPPED (unusable credentials), **Docker build/runtime FAIL** at the isolated migration step, **CI validation FAIL** at the migration step, **Browser E2E FAIL** before Playwright started, deployment SKIPPED. `gh run view --log-failed` returned EOF, so the underlying migration error is **unknown** — it must be retrieved, not guessed.
2. **No datastore was available here.** `prisma generate` cannot fetch its engine in this sandbox, and no MySQL/MariaDB/Docker exists, so the Prisma client in this checkout is the `any`-typed stub (`node_modules/.prisma/client` has no model types) and the generated views are not type-checked against real model shapes. Migrations, schema drift, backup/restore and the local JSON fallback path are **unverified**.
3. **Schema drift is unverified.** `npm run verify:migrations` and the `prisma migrate diff` gate require a database; neither ran.
4. **No browser E2E** (see `ADMIN-DASHBOARD-E2E-REPORT.md`).
5. **No provider credential, app review, or test account** exists for any platform in `SOCIAL-PROVIDER-SETUP.md`; no provider is `CONNECTED AND VERIFIED`.
6. **The running production SHA is unknown.** `DEPLOYMENT.md` states production is intentionally blocked pending backup, isolated restore, schema/history review, migration rehearsal, exact-SHA evidence and human approval.

## 3. Release gate (unchanged, must not be bypassed)

1. Retrieve and fix the failing CI/deploy jobs on this exact branch; get a green run for lint, typecheck, tests, migration drift, Docker smoke and Playwright.
2. Provide an isolated MySQL for migration rehearsal; produce a full backup and prove an isolated restore.
3. Review and rehearse every pending migration; confirm `prisma/schema.prisma` matches the migration chain.
4. Confirm the production source commit and running SHA through approved read-only access.
5. Obtain explicit human approval for the production window.
6. Deploy only the verified commit through the guarded workflow; never toggle the guard variables.
7. Verify `/api/health`, `RELEASE_SHA`, and run authorised live E2E afterwards.

## 4. Data-safety notes specific to this change

- No destructive schema change was introduced. One writer was fixed to supply `errorLog`/`retryConfig` explicitly, which is a **safety** fix for databases created before those `dbgenerated` defaults existed (MySQL 1364 / P2011 on insert).
- OAuth callbacks now write `action_required` rather than `connected`. Existing rows that were previously (wrongly) `connected` without verified scopes/resources will be re-evaluated on their next `validate` call; nothing rewrites them automatically.
- Existing `SocialAccount`, `SocialConnection` and `ToolConnection` rows are **not migrated or deleted**. They simply stop being read as proof of a live connection.
