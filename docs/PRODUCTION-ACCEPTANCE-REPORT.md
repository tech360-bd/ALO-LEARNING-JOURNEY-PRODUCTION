# Production acceptance report

**Code under review:** `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65` + this change.
**Overall: PARTIAL — IMPLEMENTED, SOME TESTS OR PROVIDERS BLOCKED.**

Nothing in this report was deployed to production by this work. No production data,
session, user, integration, file or setting was touched.

---

## 1. Baseline — corrected against the brief

The brief stated the latest observed `main` commit was
`e4d3a4113d8240b66e27b98183b93fd15b8d04d5` and that the Deploy to VPS workflow was
failing (Docker build FAIL, CI FAIL, Browser E2E FAIL, deploy SKIPPED).

**That baseline is stale.** Verified via GitHub Actions on 2026-12-03:

| Fact | Value |
|---|---|
| `origin/main` HEAD | `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65` |
| That commit | *Merge pull request #72 from tech360-bd/arena/22242227-…* |
| Run `47007280352` (CI, main, `e9b49a1`) | **✓ success** — `validate`, `Docker build & runtime smoke`, `Browser E2E (Playwright)`, `Secret scan` |
| Run `47007280359` (Deploy to VPS, main, `e9b49a1`) | **✓ success** — `validate`, `network-preflight`, `Secret scan`, `Docker build & runtime smoke`, `Browser E2E (Playwright)` all ✓ |

So, at the commit this branch is based on, **CI is green and the deploy workflow's
verification stage is green**. The specific failures named in the brief no longer
reproduce. Only warnings remain (actions pinned to moving refs — advisories, not
failures).

The `deploy` job itself was not observed executing in that run (it is gated on
`vars.VPS_DEPLOY_ENABLED` and the production approval gate), which is separate from
"verification failed".

## 2. What this change verifies (local, reproducible)

| Gate | Command | Result |
|---|---|---|
| Unit/integration tests | `npm test` | **666 / 666 pass** |
| TypeScript | `npx tsc --noEmit` | **clean** |
| ESLint | `npm run lint` | **clean** |
| Production build | `npx next build` | **✓ compiled**, 170/170 static pages |
| Standalone boot | `node .next/standalone/server.js` | **✓ ready**, serves on the bound port |
| Smoke harness | `scripts/verification/smoke-standalone.mjs` | 8/19 probes pass; all 11 others require a database/service and return honest 503s |
| Release SHA honesty | embedded marker | `releaseSha` equals the checked-out commit |

New tests added by this change (30 total): `oauth-authorization-url.test.mjs` (11),
`provider-oauth-protocol.test.mjs` (13), `oauth-security-controls.test.mjs` (6).

### CI on this exact change (PR #73, run `47010875626`)

| Job | Result |
|---|---|
| `validate` (migrations, schema drift, lint, typecheck, full unit suite, real-DB tenant workflows, production build, standalone smoke) | **pass** — 5m16s |
| `Docker build & runtime smoke` | **pass** — 4m53s |
| `Browser E2E (Playwright)` | **pass** — 3m36s |
| `Secret scan` | **pass** |

This is the strongest available evidence that the change is not broken: the unit
suite ran inside CI, the container builds and boots, and a **real Chromium** drove
the built application. It is still not provider evidence — CI has no social OAuth
credentials, so the OAuth handshake itself remains BLOCKED.

## 3. Status by acceptance criterion

| Criterion (brief §15) | Status | Evidence |
|---|---|---|
| OAuth authorization works | **BLOCKED** | URL construction proven by executed tests per provider; no live consent possible here |
| Correct provider identity obtained | **PARTIAL** | introspection implemented (Google `tokeninfo` w/ audience check, Meta `/me/permissions` + `/me`, X/TikTok/Pinterest/LinkedIn/Threads identity calls) — never executed against a live provider |
| Actual account/resource discovered | **PARTIAL** | discoverers for Meta Pages/IG, Google, YouTube, TikTok, Pinterest, LinkedIn ACLs, X, Threads, Telegram; unproven live |
| Required scopes verified | **PARTIAL** | requested ≠ granted enforced; `parseGrantedScopes` returns `null` when absent |
| Tokens securely stored | **PASS** | AES-256-GCM, random IV, tamper detection — executed test |
| Connection survives page refresh | **BLOCKED** | requires DB + browser |
| Test API call succeeds | **BLOCKED** | no credentials |
| Refresh/revocation verified | **PARTIAL** | rotation + `invalid_grant → revoked` logic; Google-only remote revoke; not executed live |
| Tenant isolation passes | **PARTIAL** | every query scoped by session `companyId`; two-tenant execution blocked |
| An authorized test post is accepted by a provider | **BLOCKED** | no posts were made |
| Every visible feature documented with a test result | **PARTIAL** | 24 views inventoried; source-level mapping complete; browser execution blocked |

## 4. Deployment blockers (unchanged and respected)

Do **not** bypass these:

1. **No access to the production host.** `learn.alolabs.net` returns `HTTP 000`
   from the audit sandbox; the deploy job needs Tailscale + VPS SSH secrets.
2. **No production database.** The authorize route refuses to issue an OAuth URL
   when state cannot be persisted (503 `datastore_unavailable`) — correct behaviour,
   but it means an OAuth connection cannot be created without the DB.
3. **No provider credentials or App Review.** Meta, TikTok, LinkedIn, Threads and
   Pinterest need review/approval before real accounts can be connected.
4. **No approval to publish real content.**
5. **Production approval gate** is configured in `deploy.yml` and was not invoked.

## 5. What is required to move from PARTIAL to PASS

In order, with the safeguards already documented in `DEPLOYMENT.md`:

1. Confirm the running commit on the VPS matches the released SHA
   (`/api/health` → `releaseSha`); the smoke probe already checks this contract.
2. Take a full database backup and rehearse restore in an isolated database.
3. Review and rehearse migrations; `npm run verify:migrations` must pass.
4. Set production env: `NEXT_PUBLIC_SITE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`,
   `VAULT_ENCRYPTION_KEY`, and at least one provider's client pair.
5. Register the provider redirect URIs exactly (`SOCIAL-PROVIDER-SETUP.md`).
6. Deploy only the verified release; confirm health + `releaseSha`.
7. Run the 17-step browser E2E against production with an authorized test account
   (`ADMIN-DASHBOARD-E2E-REPORT.md` §5).
8. Publish one approved test post per platform; record provider post ids.

## 6. Honest bottom line

- The social connection path is **no longer fake**: legacy endpoints return 410,
  the ledger derives `verified` only from stored provider facts, and the callback
  never promotes requested scopes to granted scopes.
- This change fixed **five protocol-level defects** that would have made real
  connections fail at the provider (scope delimiters, Pinterest scope set, X Basic
  auth, X mandatory PKCE, LinkedIn ACL permission) and **implemented Threads OAuth
  end-to-end** and **Telegram as a truthful manual provider**.
- **No provider is marked CONNECTED AND VERIFIED. No publishing is marked LIVE AND
  VERIFIED. The dashboard is NOT FULLY VERIFIED.**
- Remaining work is external-credential and infrastructure bound, not code bound.
