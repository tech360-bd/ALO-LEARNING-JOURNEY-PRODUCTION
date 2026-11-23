# ALO EDUCATION — Database Impact Report

> Section 23 deliverable. Shared control plane versus project-specific data (do NOT merge production DBs). Additive-migrations-only policy. Lists the existing migrations and the additive plan for the new registries. Maps to existing Prisma models.

## 1. Database architecture principle

The master prompt Section 20 requires a shared control plane and independent project execution environments, and explicitly forbids merging independent production databases to create a central dashboard. Section 20 also requires additive migrations only.

The platform uses a single MySQL instance (the existing one) with logical separation: the control plane's registry tables are distinct from each project's business-data tables. No production database is merged. The control plane reads across project data only through controlled service functions that enforce project/department permissions (see the Master-Architecture and Security deliverables).

If a future project requires a physically separate database (e.g. a regulated student-records database), a second Prisma datasource is added without touching the control-plane schema.

## 2. Existing migrations (additive, verified)

The repository currently has five migration directories, all additive:

1. `20261001000000_initial_baseline` — baseline schema.
2. `20261007000000_human_avatar_ownership` — links human-staffed avatars to ownership records.
3. `20261010000000_admissions_crm_quotes` — admissions and CRM quote tables.
4. `20261010000001_admin_otp_challenges` — admin OTP challenge storage (MFA).
5. `20261018000000_v2_additive_mysql_tables` — v2 additive additions.
6. `20261111000000_marketingos_workforce_tables` — MarketingOS and workforce tables (latest).

A `migration_lock.toml` pins the provider to `mysql`. The `tests/migration-verifier.test.mjs` and `tests/prisma-history.test.mjs` enforce additive-only policy at test time. The `scripts/prisma-dev-guard.mjs` script guards every `prisma` invocation against destructive resets.

## 3. Additive-migrations-only policy

Every new migration in this phase is additive. The rules, enforced by `prisma-dev-guard.mjs` and the migration-verifier test:

- New tables and new columns are allowed.
- New nullable columns are allowed.
- New indexes are allowed.
- Renaming a column or table is forbidden (use additive rename + backfill + deprecate-old).
- Dropping a column or table is forbidden in a forward migration; deprecation is done by stopping writes, not by dropping.
- Changing a column type destructively is forbidden; add a new column and migrate data.

This guarantees every migration is reversible by stopping using the new column — no destructive rollback is ever required (see the Rollback-Plan deliverable).

## 4. Existing Prisma models (control plane)

The 141 existing models include the registries the new phase extends. The most relevant for the new work:

| Area | Existing models |
|---|---|
| Organisation | `Company` (MosCompany), `Department`, `User` |
| AI agents | `AiAgent`, `AgentProfile`, `AgentModelAssignment` |
| AI employees | `AgentEmployee` |
| Skills | `Skill` |
| Models | `AiModelProvider`, `AiModelEntry` |
| Knowledge | `KnowledgeBase`, `KnowledgeDocument` |
| Workflows | `Workflow`, `WorkflowRun` |
| Integrations | `Integration`, `IntegrationSecret`, `IntegrationManifest`, `IntegrationResource`, `IntegrationLog` |
| Voice | `VoiceAgent`, `PhoneNumber`, `Call` |
| Security | `AuditLog`, `UserSession`, `ApiKey`, `MfaSecret`, `RefreshToken`, `Consent`, `OAuthState` |
| Resilience | `CircuitBreakerState` |
| Billing | `Subscription`, `TenantSubscription`, `UsageCredit` |

## 5. Additive plan for the new registries

The new phase adds tables and additive columns to support the 100-department catalogue, the 49-skill registry, the 117-repo integration registry, the web-intelligence checks, and the agent/employee registry extensions. Each is a separate additive migration so it can be applied and rolled back independently.

### Migration M1 — `20261124000000_alo_departments_catalogue`

Adds the 100-department catalogue seed and a `DepartmentCatalogue` table (if not already covered by `Department`) plus additive columns on `Department`:

- `group` (VARCHAR) — Group A–J.
- `directorRole` (VARCHAR).
- `aiManagerRole` (VARCHAR).
- `keySkills` (JSON).
- `primaryTools` (JSON).
- `seeded` (BOOLEAN default false) — marks catalogue-seeded departments.

No existing `Department` column is dropped or renamed.

### Migration M2 — `20261125000000_alo_skills_registry_49`

Seeds the 49 skills into the existing `Skill` model (which already has `name`, `displayName`, `category`, `subcategory`, `description`, `proficiencyLevels`, `prerequisites`, `tools`, `isActive`). Additive columns:

- `permission` (VARCHAR) — `open | department-scoped | human-gated | restricted`.
- `evaluationTestId` (VARCHAR, nullable) — references the evaluation test definition.
- `supportedModels` (JSON) — model capabilities this skill supports.

No existing `Skill` column is dropped.

### Migration M3 — `20261126000000_alo_integration_registry_117`

Adds the machine-readable 117-repo catalogue as a `IntegrationCatalogueEntry` table (mirroring `src/lib/catalogs/integration-registry-117.ts`) so runtime state (commit SHA, availability, health) can be stored alongside the static catalogue. Additive columns:

- `repoName`, `url`, `owner`, `category`, `licence`, `commercialUse`, `runtime`, `hardware`, `integrationMethod`, `selectionStatus`, `reason`.
- `currentCommitSha`, `availability`, `healthStatus`, `lastSuccessfulTest` — populated by the audit job.

This table is independent of the existing `Integration` model (which stores live OAuth connections). The catalogue feeds the Integration Manager UI; `Integration` stores installed connections.

### Migration M4 — `20261127000000_alo_web_intelligence_checks`

Adds tables for the web-intelligence service (Section 12):

- `WebsiteCheck` — id, companyId, url, checkType (availability/dns/ssl/ssl-expiry/domain-expiry/http/broken-links/forms/seo/core-web-vitals/security-headers/api-health/db-connectivity/server-errors/dependency-vulns), status, evidence (JSON), sourceLinks (JSON), timestamp, confidence.
- `WebsiteCheckSchedule` — id, url, cron, checkTypes (JSON), authorised (BOOLEAN), lastRunAt.

No existing table is modified.

### Migration M5 — `20261128000000_alo_ai_agent_registry_fields`

Adds the additive `AiAgent` columns for the 14-field registry (see the AI Agent Registry deliverable Section 2):

- `departmentId` (VARCHAR, nullable, FK to `Department`).
- `managerEmployeeId` (VARCHAR, nullable, FK to `AgentEmployee`).
- `skillIds` (JSON).
- `tools` (JSON).
- `projectScopes` (JSON).
- `memoryScopes` (JSON).
- `resourceLimits` (JSON).
- `securityRules` (JSON).

All nullable; existing `AiAgent` rows default to null and continue to work.

### Migration M6 — `20261129000000_alo_ai_employee_registry_fields`

Adds the additive `AgentEmployee` columns for the 17-field registry (see the AI Employee Registry deliverable Section 2):

- `jobLevel` (INT, nullable) — 1–6.
- `jobTitle` (VARCHAR, nullable).
- `managerEmployeeId` (VARCHAR, nullable, self-FK).
- `jobDescription` (TEXT, nullable).
- `responsibilities` (JSON).
- `skillIds` (JSON).
- `experienceLevel` (VARCHAR, nullable).
- `assignedAgentIds` (JSON).
- `workSchedule` (JSON).
- `maxConcurrentTasks` (INT, default 1).
- `performanceTargets` (JSON).
- `trainingHistory` (JSON).
- `permissionScopes` (JSON).

All nullable; existing `AgentEmployee` rows default to null.

### Migration M7 — `20261130000000_alo_model_registry_fields`

Adds additive columns on `AiModelEntry` for the Section 14 model registry (see Model-Hardware Report Section 6):

- `weightSource`, `licence`, `quantisation`, `contextLength`, `capabilities` (JSON), `vramTier`, `downloadStatus`, `health`, `perfStats` (JSON).

All nullable.

## 6. Shared control plane versus project-specific data

The separation required by Section 20:

| Control-plane tables (shared, central) | Project-specific tables (independent, not merged) |
|---|---|
| `Department`, `DepartmentCatalogue` | MarketingOS data (MosCompany-related tables) |
| `AiAgent`, `AgentEmployee`, `AgentProfile` | CRM contacts, leads, deals |
| `Skill`, skill evaluations | Student records, applications |
| `Workflow`, `WorkflowRun`, `AuditLog` | Financial records |
| `Integration`, `IntegrationCatalogueEntry` | Website records |
| `AiModelProvider`, `AiModelEntry` | Project-specific content/media assets |
| `WebsiteCheck` (control-plane owned, references project by companyId) | |
| `UserSession`, `ApiKey`, `MfaSecret`, `RefreshToken`, `Consent` | |

The control plane owns registries, permissions, tasks, workflows, approvals, logs, and the integration registry. Project-specific data stays in its own tables. The control plane reads project data through controlled service functions (typed Prisma access under `src/lib/`) that enforce project/department permissions — never by merging tables.

## 7. Do-not-merge rule

Section 20's "do not merge independent production databases" is respected:

- No `VIEW` is created that joins control-plane and project tables for read convenience without a permission check.
- No ETL job copies project data into control-plane tables.
- The Super Admin Dashboard reads project data through the controlled API, which adds the `companyId`/`departmentId` filter and the audit-log entry.

If a dashboard needs an aggregated view (e.g. "all departments' task counts"), the aggregation is computed at read time from the control-plane `WorkflowRun` table (which is control-plane owned), not by copying project data.

## 8. Rollback of additive migrations

Because every migration is additive, rollback is structural and safe:

- To undo M5/M6/M7 (registry fields): set the new columns back to null and stop using them. No data is lost; the columns can be dropped in a later cleanup migration only after a deprecation window.
- To undo M4 (web-intelligence): stop the scheduled checks; the tables can be dropped later.
- To undo M3 (catalogue): the catalogue is seed data; dropping it removes the catalogue only, not live integrations.
- To undo M2/M1 (skills/departments): the seed is reversible by deleting seeded rows where `seeded = true`.

No rollback requires restoring from a database backup. The Rollback-Plan deliverable covers the full procedure including the backup-verify-rotate safety net.

## 9. Verification

Every migration is verified by:

- `tests/migration-verifier.test.mjs` — checks the migration applies cleanly and is additive (no destructive ops).
- `tests/prisma-history.test.mjs` — checks the migration history is consistent and ordered.
- `scripts/prisma-dev-guard.mjs` — blocks destructive `prisma` invocations in non-production.
- `scripts/verify-migrations.mjs` — pre-deploy verification that migrations are applied.

A migration that fails verification is not deployed. The Test-Report deliverable covers the test pyramid that gates this.

## 10. Acceptance against the master prompt

| Section | Requirement | How this report satisfies it |
|---|---|---|
| 20 | Shared control plane + independent execution | Section 6 separation. |
| 20 | Do not merge production DBs | Section 7 do-not-merge rule. |
| 20 | Additive migrations only | Section 3 policy + Section 5 plan. |
| 2 | Preserve existing DBs/records | All migrations additive; no existing column dropped. |

The database impact is additive and reversible. No production database is merged, and no existing schema is destructively altered.
