# ALO EDUCATION — Rollback Plan

> Section 23 deliverable. Additive-migration rollback (never destructive), feature-flag approach, backup-verify-rotate, recovery-sweep, blue/green for the Next.js app, database point-in-time recovery, how to disable a misbehaving integration (CircuitBreakerState), and how to revoke an agent (status=suspended).

## 1. Rollback principles

The master prompt Section 2 forbids deleting, resetting, or overwriting working systems, and forbids destructive database operations. Section 20 requires additive migrations only. Section 18 requires human approvals for sensitive/irreversible actions. The rollback plan therefore:

- Is **additive-first**: roll back by disabling the new path, not by deleting data.
- Is **non-destructive**: no `DROP`, `TRUNCATE`, or destructive migration is part of any rollback. Old columns are nulled and deprecated, not dropped, until a later cleanup migration after a deprecation window.
- Is **evidence-based**: every rollback step is recorded in `AuditLog`; verification follows every rollback.
- Has **human gates** for irreversible rollback decisions (e.g. promoting a rollback to production).

## 2. Rollback scenarios

| Scenario | Mechanism | Reversibility |
|---|---|---|
| Bad code deploy (app) | Blue/green switch to previous target | Immediate, no data loss |
| Bad additive migration | Null new columns; stop using them | No data loss; columns kept for deprecation window |
| Bad data write (app bug) | Database point-in-time recovery | Loss limited to writes after PITR target time |
| Misbehaving integration | `CircuitBreakerState` open | Immediate; re-routes traffic |
| Misbehaving agent | `AiAgent.isEnabled = false` | Immediate; agent stops dispatch |
| Misbehaving AI employee | `AgentEmployee.status = 'suspended'` | Immediate; employee + its agents stop |
| Feature regression | Feature flag off | Immediate; code path disabled |
| Failed worker | Worker drained + restarted | In-flight tasks queued; no loss |
| Corrupt backup detected | Recovery-sweep; promote verified backup | Verified restore |

## 3. Additive-migration rollback (never destructive)

Every migration in this phase is additive (Database-Impact Report Section 3). Rolling back an additive migration:

1. **Stop writes** to the new column/table at the application layer (feature flag off).
2. **Null the data** in the new column for affected rows (a backfill-to-null script, not a drop).
3. **Leave the column/table in place** for the deprecation window (default 30 days). This allows re-enablement if the rollback was premature.
4. **After the deprecation window**, a separate cleanup migration may drop the column — but only after verification that no code path reads it and a human approval is recorded.

No rollback step executes `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or `DELETE` on production data. The `prisma-dev-guard.mjs` script and `tests/migration-verifier.test.mjs` enforce this.

### 3.1 Worked example: rolling back M5 (agent registry fields)

If the `AiAgent` additive columns (departmentId, managerEmployeeId, skillIds, tools, etc.) cause a regression:

1. Set the feature flag `agent_registry_fields_enabled = false`.
2. The scheduler stops reading the new columns; agents dispatch using the existing `isEnabled` flag only.
3. Optionally run a backfill-to-null script: `UPDATE "AiAgent" SET "departmentId" = NULL WHERE ...` (only if needed for isolation; usually not required).
4. The columns remain in place; existing agent rows continue to work.
5. After 30 days, if no re-enablement, a cleanup migration drops the columns with human approval.

No agent data is lost; no existing `AiAgent` row is affected.

## 4. Feature-flag approach

New features ship behind feature flags stored in configuration (environment or database). Each flag has:

- `name`, `enabled` (boolean), `rolledOutAt` (timestamp), `rolledBackAt` (timestamp, nullable).
- A `percentage` rollout (0–100) for gradual rollout.
- An owner (the human accountable for the flag).

Rolling back a feature:

1. Set `enabled = false` (or `percentage = 0`).
2. The code path checks the flag and falls back to the previous behaviour.
3. The flag change is recorded in `AuditLog`.
4. Verification: the previous behaviour works; no errors from the disabled path.

Feature flags are the primary rollback lever for application behaviour because they are instant and non-destructive.

## 5. Backup-verify-rotate

The backup strategy (Security Report Section 11) is:

- **Daily full** database backup + **continuous binlog** for point-in-time recovery.
- **Versioned object storage** for media/assets (30-day recovery).
- **Git-tracked configuration** (any commit is recoverable).
- **Encrypted at rest** with a key separate from `ENCRYPTION_KEY`.

### 5.1 Verify

Every backup is verified after creation:

- Database backup: restore to a test instance, run `verify-migrations.mjs`, run a smoke query. A backup that fails verification is flagged and not counted in the retention window.
- Object storage: checksum verification on write.
- The `tests/db-fallback-policy.test.mjs` covers the fallback path.

### 5.2 Rotate

Backups rotate on a 30-day rolling window. Older backups are exported to cold storage and eventually purged per the data-retention policy (Security Report Section 10). Rotation is automated and logged.

### 5.3 Recovery-sweep

A recovery-sweep is a scheduled `WorkflowRun` that:

1. Picks a random recent backup.
2. Restores it to an isolated test instance.
3. Runs `verify` + integration smoke tests against the restored instance.
4. Records the recovery time and any failures.

The recovery-sweep proves backups are usable, not just present. Its measured recovery time is recorded in the implementation-status deliverable, not claimed.

## 6. Blue/green for the Next.js app

The standalone Next.js build supports blue/green (Deployment-Plan Section 6):

1. Two production targets (blue, green) behind the load balancer.
2. New build deployed to the inactive target; `cpanel:health` (or load-balancer health probe) checked.
3. Load balancer switches traffic to the new target.
4. Old target kept warm.

Rollback:

1. Switch the load balancer back to the previous target.
2. The previous target is still running the last-known-good build.
3. Traffic returns to the previous build within seconds.
4. Record the rollback in `AuditLog` (action `deployment.rollback`).
5. Investigate the failed build on the inactive target without affecting users.

Blue/green is the fastest application rollback (seconds, no data loss) and is the default for application deploys.

## 7. Database point-in-time recovery

If a bad data write occurs (e.g. an app bug corrupts rows):

1. Identify the target recovery time (just before the bad write).
2. Restore the most recent full backup to a new instance.
3. Replay binlog up to the target time (MySQL `mysqlbinlog --stop-datetime`).
4. Verify the restored instance (`verify` + smoke).
5. With human approval, switch the application to the restored instance (blue/green at the database level: point the app at the new instance).
6. Record the PITR in `AuditLog`.

PITR loses writes between the target time and the switch; this is unavoidable and is why the target time is chosen carefully. The recovery-sweep proves PITR is usable.

## 8. Disabling a misbehaving integration (CircuitBreakerState)

`CircuitBreakerState` is the automatic mechanism. When an integration (OAuth provider, AI provider, external API) fails repeatedly:

1. `consecutiveFailures` increments on each failure.
2. When it exceeds threshold, the breaker transitions `closed → open`.
3. `tripCount` increments; `lastFailureReason` recorded; `trippedAt` set.
4. The Model Router and Integration Manager stop dispatching to that provider.
5. After a cooldown, the breaker transitions `open → half_open` and permits one probe.
6. If the probe succeeds, `consecutiveSuccesses` increments and the breaker returns to `closed`.
7. If the probe fails, the breaker returns to `open`.

Manual override: a human may force a breaker `open` (to disable a provider proactively) or `closed` (to re-test). Both are recorded in `AuditLog`. This is the master prompt Section 18 mechanism for disabling a misbehaving integration without code changes.

## 9. Revoking an agent (status=suspended)

To revoke a misbehaving AI agent:

1. Set `AiAgent.isEnabled = false` (the agent is no longer eligible for dispatch).
2. In-flight `WorkflowRun` steps for that agent are allowed to complete (or are cancelled if the behaviour is dangerous — see step 4).
3. Optionally set the linked `AgentEmployee.status = 'suspended'` if the supervising employee is also implicated.
4. If the agent is actively causing harm, cancel its in-flight `WorkflowRun` steps (status `cancelled`) and force the breaker `open` for any provider it was using.
5. Record the revocation in `AuditLog` (action `agent.suspend`, actor, reason).
6. Re-enablement requires explicit human action and a new `AuditLog` entry (action `agent.reenable`).

Suspension is instant and non-destructive: the registry row remains; the agent simply stops being dispatched. This satisfies the master prompt's requirement that a misbehaving agent be revocable without code changes.

## 10. Revoking an AI employee

Identical to agent revocation but on `AgentEmployee.status = 'suspended'`:

1. Set `AgentEmployee.status = 'suspended'`.
2. The scheduler stops dispatching to the employee and to agents the employee supervises (or re-assigns supervisory scope if a deputy exists).
3. In-flight tasks under the employee complete or are cancelled.
4. Record in `AuditLog` (action `employee.suspend`).
5. Re-enablement is explicit and human-gated.

## 11. Worker rollback

GPU/CPU workers can be rolled back independently:

1. Drain the worker (stop accepting new tasks; finish in-flight).
2. Stop the worker container.
3. Start the previous worker image version.
4. The worker re-registers with the control plane; the Model Router discovers it.
5. Record in `AuditLog`.

Because workers are stateless between tasks (state lives in `WorkflowRun`), a worker rollback loses no work — in-flight tasks resume from their last checkpoint on the new worker.

## 12. Rollback decision tree

```
Issue detected in production
   |
   +-- Is it a code regression?
   |     +-- YES --> Blue/green switch to previous target. Verify. Done.
   |
   +-- Is it a feature flag?
   |     +-- YES --> Flag off. Verify. Done.
   |
   +-- Is it an integration?
   |     +-- YES --> Force CircuitBreakerState open. Verify re-route. Done.
   |
   +-- Is it an agent/employee?
   |     +-- YES --> status=suspended. Verify dispatch stopped. Done.
   |
   +-- Is it a worker?
   |     +-- YES --> Drain + restart previous image. Done.
   |
   +-- Is it bad data (app bug)?
   |     +-- YES --> PITR to target time. Human approval. Switch. Verify.
   |
   +-- Is it a bad migration?
         +-- YES --> Null new columns + flag off. Deprecation window.
                     Cleanup migration later with human approval.
```

Every leaf ends with verification and an `AuditLog` entry. No leaf executes a destructive operation.

## 13. Verification after rollback

After any rollback:

1. Run `cpanel:health` (or load-balancer health probe); must be green.
2. Run the relevant smoke test (auth, CRM, integrations) against the rolled-back target.
3. Confirm the user-facing issue is resolved.
4. Record the rollback and verification in `AuditLog`.
5. If the rollback was premature (the issue was elsewhere), re-enable the new path with a new `AuditLog` entry.

## 14. Human-approval gates for rollback

Most rollbacks (blue/green, feature flag, circuit breaker, agent suspension) are operational and do not require human approval to execute — they are the safe default. The irreversible rollbacks that require human approval:

- Database point-in-time recovery (loses writes after target time).
- Promoting a rollback to production if the rollback itself is risky.
- Dropping a deprecated column after the deprecation window.
- Re-enabling a suspended agent/employee.

These are recorded in `AuditLog` with the approver.

## 15. Acceptance against the master prompt

| Section | Requirement | How this plan satisfies it |
|---|---|---|
| 2 | No destructive operations | Section 1 + Section 3. |
| 18 | Disable misbehaving integration without code changes | Section 8 CircuitBreakerState. |
| 18 | Revoke agent | Section 9 status=suspended. |
| 20 | Additive migrations only | Section 3. |
| 22 Phase 12 | Backups and recovery tests | Section 5 + recovery-sweep. |
| 24 | Recovery from failures (criterion 15) | Section 12 decision tree. |

The rollback plan is non-destructive, evidence-based, and human-gated for irreversible steps. Every rollback ends with verification and an audit-log entry.
