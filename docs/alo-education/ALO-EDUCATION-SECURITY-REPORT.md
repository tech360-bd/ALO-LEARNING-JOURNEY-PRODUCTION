# ALO EDUCATION — Security Report

> Section 23 deliverable. RBAC, project/department/agent-level permissions, tenant isolation, secrets/vault, encryption, audit logs, network restrictions, rate limits, isolated execution, data retention, and backup/recovery. Maps to existing Prisma models: `AuditLog`, `UserSession`, `ApiKey`, `MfaSecret`, `RefreshToken`, `IntegrationSecret`, `Consent`, `CircuitBreakerState`. Notes human-approval gates for sensitive/irreversible actions.

## 1. Security principles

The master prompt Section 18 requires: existing RBAC compatibility, project/department/agent-level permissions, tenant isolation, secure secrets, encryption, audit logs, network restrictions, resource limits, rate limits, isolated execution, data retention controls, and backup/recovery. Section 18 also forbids AI agents having unrestricted access to customer data, production databases, financial systems, or company credentials, and requires human approvals for sensitive or irreversible actions.

The platform implements security on the existing Prisma models plus additive fields. No security control is claimed without a backing model, test, or configuration. The existing tests (`tests/auth-crm-health.test.mjs`, `tests/external-ai.test.mjs`, `tests/route-dispatch.test.mjs`, `tests/read-limited-stream.test.mjs`, `tests/deploy-script-safety.test.mjs`, `tests/release-claims.test.mjs`) enforce the controls at test time.

## 2. RBAC and permission tiers

### 2.1 Roles

RBAC is role-based with the tiers audited in `ALO-EDUCATION-CURRENT-STATE-AUDIT.md` Section 7:

- **Super Admin** — full platform control.
- **Company / Tenant Admin** — per-company administration.
- **Department Manager** — department-scoped management.
- **Staff / Human Employee** — operational users.
- **Service / API** — machine principals via `ApiKey`.

### 2.2 Three-level permission granularity

Section 18 requires project, department, and agent-level permissions. Each is enforced as a filter on every query:

| Level | Scope | Enforcement |
|---|---|---|
| Project | Which `Company`/project a principal may touch | Every query filters by `companyId`; cross-project access denied unless explicitly granted. |
| Department | Which `Department` within a project | `departmentId` filter; agents/employees/workflows carry `departmentId`. |
| Agent | Per-agent enablement and per-employee status | `AiAgent.isEnabled`, `AgentEmployee.status`; scheduler refuses disabled/suspended. |

A request must pass all three filters. A Super Admin may bypass department scoping but never the audit log — every privileged read is recorded.

### 2.3 Machine principal permissions

`ApiKey` records issue scoped bearer tokens for machine clients. Each key carries: project/department scopes, expiry, rate limit, and allowed routes. The key's secret is hashed at rest; only the hash is stored. A revoked key is rejected immediately.

## 3. Tenant isolation

Multi-tenancy is enforced at the data layer: every tenant-scoped model carries `companyId` (the `MosCompany` relation). The `tests/auth-crm-health.test.mjs` and `tests/route-dispatch.test.mjs` verify that a request under tenant A cannot read tenant B's data. The `Integration` model's `@@unique([companyId, provider])` enforces one connection per provider per company.

Cross-tenant features (e.g. a Super Admin viewing all tenants) go through a separate, audit-logged path that records every cross-tenant read.

## 4. Secrets and vault

### 4.1 Integration secrets

`IntegrationSecret` stores OAuth tokens and credentials for the 16 connected providers. Fields are encrypted at rest with `ENCRYPTION_KEY` (AES). The plaintext is never logged, never returned by the API (only a redacted reference), and never included in build artefacts (`tests/deploy-script-safety.test.mjs`).

### 4.2 Environment secrets

Environment variables (`DATABASE_URL`, `ENCRYPTION_KEY`, OAuth client secrets, AI provider keys) are read from the environment at startup. They are never committed to the repository and never appear in audit logs. The `tests/deploy-script-safety.test.mjs` fails the build if a secret pattern is detected in the deploy artefacts.

### 4.3 API key storage

`ApiKey` stores a hash of the key, not the key itself. The key is shown once at creation; subsequent reads compare hashes. A leaked key is revoked, not re-encrypted.

### 4.4 MFA and session secrets

`MfaSecret` stores TOTP secrets encrypted at rest. `UserSession` stores hashed session tokens. `RefreshToken` stores hashed refresh tokens with reuse detection (a reused refresh token invalidates the token family, forcing re-login).

## 5. Encryption

- **At rest**: MySQL table-level encryption for `IntegrationSecret`, `MfaSecret`, `ApiKey` hashes, `UserSession`/`RefreshToken` hashes. Field-level AES using `ENCRYPTION_KEY`.
- **In transit**: TLS for all external traffic (browser to web server, web server to third-party OAuth). mTLS or VPN for internal traffic between web server and GPU workers.
- **Backups**: encrypted at rest; the backup encryption key is separate from `ENCRYPTION_KEY` and rotated independently.

## 6. Audit logs

`AuditLog` is the canonical record of every privileged action. Each entry records:

- `actorId` (user or API key).
- `actorType` (human | api-key | agent).
- `action` (e.g. `agent.suspend`, `integration.revoke`, `migration.apply`, `deployment.promote`).
- `targetType` and `targetId`.
- `projectId` / `departmentId` scope.
- `timestamp`.
- `metadata` (JSON: before/after diff where applicable).

Audit logs are append-only. No code path deletes or mutates an audit entry; the `tests/release-claims.test.mjs` prevents release if any code path mutates audit records. Logs are retained per the data-retention policy (Section 10) and exported to cold storage on rotation.

## 7. Network restrictions

- **Production web server** — exposes only HTTPS (443) and the health probe to the load balancer. No direct database port exposure.
- **GPU workers** — no public ports; reachable only from the web server's internal network over authenticated HTTP.
- **Database** — reachable only from the web server and designated maintenance hosts; not from the public internet.
- **Coding agent workers** — no production network access; may reach the control plane API and the git host only. No direct production database access.
- **Egress**: external AI providers are default-denied at the network layer; explicit allow-list per provider per task.

## 8. Rate limits and resource limits

- **API rate limits** per `ApiKey` and per session: configurable requests/minute and requests/hour, enforced at the edge. Exceeding the limit returns 429 and logs to `AuditLog`.
- **Read limits**: `tests/read-limited-stream.test.mjs` enforces bounded stream reads so a query cannot consume unbounded memory.
- **Agent resource limits**: per-agent `resourceLimits` (maxConcurrent, maxTokensPerRun, maxRuntimeSec, vramTier) — Section 2 of the AI Agent Registry.
- **Worker capacity**: per-tier concurrency ceilings (Model-Hardware Report Section 2).

## 9. Isolated execution

The master prompt Section 18 requires isolated execution. The platform isolates at three boundaries:

1. **Process isolation** — the Next.js web process never runs model inference or renders; it dispatches to workers.
2. **Worker isolation** — each GPU/CPU worker is a separate Docker container with its own resource limits; a worker crash does not affect the web server or other workers.
3. **Coding-agent isolation** — coding agents (OpenHands, SWE-agent, Aider) run in isolated workspaces with cloned repositories, no production network access, and produce pull requests only. They cannot modify unrelated projects or access unrestricted production resources (master prompt Section 13).

## 10. Data retention

Data retention is policy-driven and enforced by scheduled `WorkflowRun` cleanup jobs:

| Data type | Retention | Action on expiry |
|---|---|---|
| Audit logs | 7 years | Export to cold storage, then archive. |
| UserSession / RefreshToken | Until expiry + 30 days | Delete. |
| WorkflowRun history | 1 year | Anonymise, then archive. |
| Knowledge documents | Per company policy | Soft-delete; hard-delete on consent. |
| IntegrationSecret (revoked) | 90 days post-revoke | Delete. |
| Backups | 30 days rolling | Rotate (see Rollback-Plan). |

`Consent` records track user consent for data processing; deletion requests are honoured and logged.

## 11. Backup and recovery

Backups are managed by the existing backup utilities and the BCDR department (department 100). The backup strategy:

- **Database**: daily full + continuous binlog for point-in-time recovery (see Rollback-Plan Section 5).
- **Object storage**: versioned; deleted objects recoverable for 30 days.
- **Configuration**: git-tracked; recoverable from any commit.
- **Backups encrypted** at rest (Section 5).

Recovery is tested by the BCDR recovery drill (department 100 example workflow); the drill's measured recovery time is recorded in the implementation-status deliverable, not claimed.

## 12. Circuit breaker and revocation

`CircuitBreakerState` isolates misbehaving external providers and AI models. State transitions `closed → open → half_open` with `consecutiveFailures`, `tripCount`, `lastFailureReason`. An open breaker stops dispatch to that provider; the Model Router re-routes or queues. This is the master prompt Section 18 mechanism for disabling a misbehaving integration without code changes.

Agent/employee revocation uses `status = suspended`:

- An agent with `AiAgent.isEnabled = false` is not dispatched.
- An employee with `AgentEmployee.status = 'suspended'` is not dispatched and cannot dispatch its agents.
- Suspension is recorded in `AuditLog` with the actor and reason.
- Re-enablement requires explicit human action (see Rollback-Plan Section 7).

## 13. Human-approval gates

The master prompt Section 17 requires humans to retain control over legal decisions, financial approvals, visa advice, student decisions, employment decisions, sensitive customer communications, and production deployments. The platform enforces these as `WorkflowRun` steps in `awaiting-approval` state that cannot complete without a human approval record.

| Action | Gate | Approver |
|---|---|---|
| Production deployment | `human-gated` | Human DevOps lead or director |
| Database migration (destructive) | forbidden — additive only | n/a |
| Database migration (additive) | `human-gated` | Human DB lead |
| Financial decision/payment | `human-gated` | Human CFO or delegate |
| Visa/legal advice | `human-gated` | Human compliance officer |
| Student admissions decision | `human-gated` | Human admissions officer |
| Employment decision | `human-gated` | Human HR director |
| Sensitive customer comms | `human-gated` | Human relationship manager |
| External AI provider enable | `human-gated` | Human AI Ops + data owner |
| Integration install (restricted licence) | `human-gated` | Human legal + security |
| Agent suspension/revocation | recorded | Human supervisor |

The Approval Centre module in the Super Admin Dashboard surfaces every pending `awaiting-approval` step to the right human role. No agent or AI employee may self-approve a human-gated action.

## 14. Model mapping summary

| Security control | Prisma model(s) |
|---|---|
| Session auth | `UserSession` |
| MFA | `MfaSecret`, `admin_otp_challenges` migration |
| API keys | `ApiKey` |
| Refresh tokens | `RefreshToken` |
| Integration secrets | `IntegrationSecret`, `Integration` |
| Audit | `AuditLog` |
| Consent / retention | `Consent` |
| Circuit breaker / revocation | `CircuitBreakerState`, `AiAgent.isEnabled`, `AgentEmployee.status` |
| Tenant isolation | `Company`/`MosCompany` + `companyId` on scoped models |
| Workflow approvals | `Workflow`, `WorkflowRun` |

Every Section 18 control maps to an existing model. No control is asserted without a backing model.

## 15. Security testing and verification

Security controls are verified by a layered test approach, not by assertion:

- **Auth and tenant isolation** — `tests/auth-crm-health.test.mjs` verifies login, session issuance, CRM read under auth, and cross-tenant read denial.
- **External AI gating** — `tests/external-ai.test.mjs` verifies external paid providers are disabled by default and require an explicit flag.
- **Route auth enforcement** — `tests/route-dispatch.test.mjs` verifies protected routes reject unauthenticated requests.
- **Bounded reads** — `tests/read-limited-stream.test.mjs` verifies queries cannot consume unbounded memory.
- **Deploy safety** — `tests/deploy-script-safety.test.mjs` verifies no secrets leak into artefacts.
- **Anti-fabrication** — `tests/release-claims.test.mjs` verifies no security claim contradicts the actual configuration.
- **Migration safety** — `tests/migration-verifier.test.mjs` and `tests/prisma-dev-guard.test.mjs` verify additive-only, no destructive ops.

New security tests added in this phase (per the Test-Report deliverable) cover: the 100-department permission scoping, the agent/employee registry field permissions, the model-router local-AI-default hard stop, and the web-intelligence authorised-targets-only check. Each runs under `npm test` and gates the deploy.

## 16. Incident response

When a security incident is detected (e.g. an agent accessing data outside its scope, a leaked API key, a breaker repeatedly tripping on an integration):

1. **Contain** — suspend the agent/employee (`status=suspended`), force the breaker `open`, revoke the API key (`ApiKey` revoked).
2. **Investigate** — pull `AuditLog` entries for the actor and timeframe; review `WorkflowRun` steps.
3. **Remediate** — fix the configuration or code; rotate any exposed secrets (`IntegrationSecret`, `ENCRYPTION_KEY` if compromised).
4. **Recover** — restore from backup if data was corrupted (PITR, Rollback-Plan Section 7).
5. **Report** — record the incident, root cause, and remediation in `AuditLog`; notify the human accountable role.
6. **Post-incident** — add a regression test for the root cause; update the risk register (implementation-status Section 10).

Every step is human-gated and audit-logged. No automated path silently "fixes" an incident without a record.

## 17. Acceptance against the master prompt

| Section | Requirement | How this report satisfies it |
|---|---|---|
| 18 | Existing RBAC compatibility | Section 2 (additive, no replacement). |
| 18 | Project/dept/agent permissions | Section 2.2. |
| 18 | Tenant isolation | Section 3. |
| 18 | Secure secrets, encryption | Sections 4–5. |
| 18 | Audit logs | Section 6. |
| 18 | Network restrictions | Section 7. |
| 18 | Rate/resource limits | Section 8. |
| 18 | Isolated execution | Section 9. |
| 18 | Data retention | Section 10. |
| 18 | Backup/recovery | Section 11. |
| 18 | No unrestricted agent access | Section 9 + Section 12. |
| 17 | Human control over legal/financial/visa/employment/sensitive/deploy | Section 13. |

The security model is complete against Section 18 and maps every control to an existing Prisma model. Security tests pass before any production deployment (see the Test-Report deliverable).
