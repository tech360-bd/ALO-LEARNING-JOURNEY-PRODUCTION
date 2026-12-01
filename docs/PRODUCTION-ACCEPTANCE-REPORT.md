# Production acceptance report

**Candidate:** branch `arena/22242227-alo-learning-journey-productio`, based on `e4d3a4113d8240b66e27b98183b93fd15b8d04d5`.
**Production acceptance: `BLOCKED — EXTERNAL CREDENTIALS, APPROVAL OR INFRASTRUCTURE REQUIRED`.**
Nothing was deployed, migrated, or written to production. No production endpoint, VPS, database or provider console was accessed.

## 1. What is proven about the candidate

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **PASS** (0 errors) |
| Lint | `npx eslint .` | **PASS** (0 errors, 0 warnings) |
| Unit/contract tests | `node scripts/run-unit-tests.mjs` | **PASS** — 546 tests, 0 failures |
| Migration verifier | `npm run verify:migrations` | **PASS** — 180 models, 2368 columns, 108 expression defaults, no destructive SQL |
| Production build | `npm run build` | **PASS** — standalone build; `RELEASE_SHA` written |
| CI (all jobs) | `gh pr checks 59` | **PASS** — secret scan, validate, Docker smoke, Browser E2E |
| Live boot with auth enforced | `NODE_ENV=production ALO_REQUIRE_AUTH=true` on the built server | App boots; `/dashboard` → 307 `/login`; audited APIs → 401; `/api/health` → 503 without a datastore |

## 2. CI is now green (first time on this repository)

The previously red pipeline was **not** caused by the social changes. The check-run annotations finally made the cause readable (the log archive returns EOF from this environment):

```
Migration name: 20261128000000_marketplace_and_business_directory
Database error code: 1101
Database error: BLOB, TEXT, GEOMETRY or JSON column 'retryConfig' can't have a default value
```

A literal default on a TEXT column. MySQL/MariaDB require the expression form `DEFAULT ('{}')`; this was the **only** such line across all eleven migrations. Fixing it revealed a second, independent breakage: `EXPECTED_MIGRATIONS` still listed 9 of the 11 migrations, so the isolated-MySQL check failed on its own bookkeeping (`applied=11, failed=0`) even after the schema applied cleanly.

Both are fixed, each with a test that catches the regression on a machine with no database.

| Job | Before | After |
|---|---|---|
| Secret scan | PASS | PASS |
| validate (lint, typecheck, unit tests, isolated migrations + drift, backup/restore) | **FAIL** (1101, then count) | **PASS** |
| Docker build & runtime smoke | **FAIL** | **PASS** |
| Browser E2E (Playwright) | **FAIL** (never reached Playwright) | **PASS** (3m55s) |
| Deploy | SKIPPED | SKIPPED (no approval) |

Run: https://github.com/tech360-bd/ALO-LEARNING-JOURNEY-PRODUCTION/actions/runs/46665940687

## 3. What CI's green does NOT prove

1. **Browser E2E is narrow.** `e2e/app.spec.ts` is 5 tests: public pages render, unauthenticated protected boundaries fail closed (including `/api/social-accounts`), the contact form, admin sign-in, and a tenant sign-up that navigates Billing, Social Accounts and Contact Center. It asserts the Social Accounts **view renders** — it does **not** click Connect, open a provider popup, complete a callback, discover a resource, or verify a connection.
2. **No provider credential, app review, or test account** exists for any platform in `SOCIAL-PROVIDER-SETUP.md`; no provider is `CONNECTED AND VERIFIED`, and no real post was published.
3. **No production datastore or environment was touched.** CI uses an ephemeral MySQL; production schema history, data and restore capability are still unconfirmed.
4. **The running production SHA is unknown.** `DEPLOYMENT.md` still requires backup, isolated restore, schema/history review, migration rehearsal, exact-SHA evidence and human approval.
5. **The local checkout still cannot `prisma generate`** (engine download blocked), so local typechecking runs against the `any`-typed Prisma stub. CI's `validate` job does generate properly and passes.

## 4. Release gate (unchanged, must not be bypassed)

1. ~~Retrieve and fix the failing CI/deploy jobs~~ — **done**: the 1101 default and the stale `EXPECTED_MIGRATIONS` were the cause; the branch is green.
2. Provide an isolated MySQL for migration rehearsal against a **production-shaped copy**; produce a full backup and prove an isolated restore. (CI already applies the chain twice to an empty database; that is not a rehearsal against real data.)
3. Review and rehearse every pending migration; confirm `prisma/schema.prisma` matches the migration chain.
4. Confirm the production source commit and running SHA through approved read-only access.
5. Obtain explicit human approval for the production window.
6. Deploy only the verified commit through the guarded workflow; never toggle the guard variables.
7. Verify `/api/health`, `RELEASE_SHA`, and run authorised live E2E afterwards.

## 5. Data-safety notes specific to this change

- No destructive schema change was introduced. One writer was fixed to supply `errorLog`/`retryConfig` explicitly, which is a **safety** fix for databases created before those `dbgenerated` defaults existed (MySQL 1364 / P2011 on insert).
- OAuth callbacks now write `action_required` rather than `connected`. Existing rows that were previously (wrongly) `connected` without verified scopes/resources will be re-evaluated on their next `validate` call; nothing rewrites them automatically.
- Existing `SocialAccount`, `SocialConnection` and `ToolConnection` rows are **not migrated or deleted**. They simply stop being read as proof of a live connection.
