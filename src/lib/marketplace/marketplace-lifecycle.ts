/**
 * Marketplace integration lifecycle state machine.
 *
 * Enforces the 9-stage flow from spec §4:
 *
 *   DISCOVERED → VERIFIED → CONFIGURED → CREDENTIALS_CONNECTED
 *      → AUTHENTICATED → CAPABILITIES_TESTED → SYNC_TESTED
 *      → PRODUCTION_ENABLED → MONITORING
 *
 * Rules (these are what make the lifecycle HONEST, not a facade):
 *
 *  1. Forward transitions only move to the next stage. A jump like
 *     discovered → authenticated is rejected: you cannot skip credential
 *     connection and a real handshake.
 *  2. AUTHENTICATED and beyond REQUIRE a real integrationId — i.e. a real
 *     OAuth or API-key handshake that produced a credential. The machine
 *     refuses to advance past CONFIGURED without one. This is the rule
 *     that prevents fake "connected" claims.
 *  3. Re-verify / re-test (same stage) is allowed (idempotent health check).
 *  4. Reset (revoke) drops back to DISCOVERED and clears integrationId.
 *  5. Every transition is recorded in the connection's errorLog when it
 *     fails, so failures leave an honest trail.
 *
 * This module is PURE (no DB, no I/O) so it is fully unit-testable without
 * MySQL — the lifecycle tests in tests/marketplace-lifecycle.test.mjs
 * exercise every transition.
 */
import {
  MARKETPLACE_LIFECYCLE_STAGES,
  lifecycleStageIndex,
  isValidLifecycleStage,
  type MarketplaceLifecycleStage,
} from './marketplace-constants.ts';

export interface LifecycleTransitionInput {
  from: string;
  to: string;
  /** Must be set when advancing to AUTHENTICATED or beyond. */
  integrationId?: string | null;
  /** Outcome of the test that triggered this transition. */
  testOutcome?: 'success' | 'failure' | 'pending';
}

export interface LifecycleTransitionResult {
  ok: boolean;
  newStage: MarketplaceLifecycleStage;
  /** When ok=false, the human-readable reason the transition was rejected. */
  reason?: string;
  /** Whether the integrationId should be cleared (on revoke/reset). */
  clearIntegrationId?: boolean;
}

/**
 * Validate + apply a lifecycle transition. Pure: returns the decision, does
 * not touch the DB. The caller persists newStage + side-effects.
 */
export function validateTransition(
  input: LifecycleTransitionInput
): LifecycleTransitionResult {
  const { from, to } = input;

  if (!isValidLifecycleStage(from)) {
    return { ok: false, newStage: 'discovered', reason: `invalid current stage: ${from}` };
  }
  if (!isValidLifecycleStage(to)) {
    return { ok: false, newStage: from as MarketplaceLifecycleStage, reason: `invalid target stage: ${to}` };
  }

  const fromIdx = lifecycleStageIndex(from);
  const toIdx = lifecycleStageIndex(to);

  // Reset / revoke: any stage → discovered (clears the link to Integration)
  if (to === 'discovered') {
    return { ok: true, newStage: 'discovered', clearIntegrationId: true };
  }

  // A failed test never advances the stage.
  if (input.testOutcome === 'failure') {
    return {
      ok: false,
      newStage: from as MarketplaceLifecycleStage,
      reason: 'test failed — connection stays at current stage',
    };
  }

  // Same-stage re-test (re-verify, re-sync) is idempotent and allowed.
  if (toIdx === fromIdx) {
    return { ok: true, newStage: from as MarketplaceLifecycleStage };
  }

  // Backwards (non-reset) transitions are rejected: you cannot demote a
  // production connection to "configured" without revoking it first.
  if (toIdx < fromIdx) {
    return {
      ok: false,
      newStage: from as MarketplaceLifecycleStage,
      reason: `cannot move backwards from ${from} to ${to} — revoke to 'discovered' first`,
    };
  }

  // Forward jumps must be exactly one step. No skipping credential connect.
  if (toIdx > fromIdx + 1) {
    return {
      ok: false,
      newStage: from as MarketplaceLifecycleStage,
      reason: `cannot skip stages: ${from} → ${to} (advance one stage at a time)`,
    };
  }

  // The honesty gate: AUTHENTICATED and beyond REQUIRE a real integrationId.
  // This is what stops a provider from claiming "connected" without a real
  // OAuth/API handshake having produced a credential.
  if (toIdx >= lifecycleStageIndex('authenticated')) {
    if (!input.integrationId || input.integrationId.length === 0) {
      return {
        ok: false,
        newStage: from as MarketplaceLifecycleStage,
        reason: `cannot advance to ${to} without a real integrationId (a credential handshake must have succeeded)`,
      };
    }
  }

  return { ok: true, newStage: to };
}

/**
 * The next legal stage after the current one, or null if at the end.
 */
export function nextStageAfter(stage: string): MarketplaceLifecycleStage | null {
  const idx = lifecycleStageIndex(stage);
  if (idx < 0 || idx >= MARKETPLACE_LIFECYCLE_STAGES.length - 1) return null;
  return MARKETPLACE_LIFECYCLE_STAGES[idx + 1];
}

/**
 * Append a structured error entry to the JSON errorLog array, capped at
 * MAX_ENTRIES to keep the column bounded. Returns the new JSON string.
 */
export const MAX_ERROR_LOG_ENTRIES = 50;

export function appendErrorLog(
  currentErrorLogJson: string,
  entry: { ts: string; stage: string; message: string }
): string {
  let arr: Array<{ ts: string; stage: string; message: string }> = [];
  try {
    const parsed = JSON.parse(currentErrorLogJson || '[]');
    if (Array.isArray(parsed)) arr = parsed;
  } catch {
    arr = [];
  }
  arr.push(entry);
  // Cap: drop oldest entries beyond the limit.
  if (arr.length > MAX_ERROR_LOG_ENTRIES) {
    arr = arr.slice(arr.length - MAX_ERROR_LOG_ENTRIES);
  }
  return JSON.stringify(arr);
}

/**
 * Parse + clamp a retry config. Defaults: max=3, backoffMs=1000, attempts=0.
 */
export interface RetryConfig {
  max: number;
  backoffMs: number;
  attempts: number;
}

export function parseRetryConfig(json: string | null | undefined): RetryConfig {
  const def: RetryConfig = { max: 3, backoffMs: 1000, attempts: 0 };
  if (!json) return def;
  try {
    const p = JSON.parse(json);
    return {
      max: Number.isFinite(p?.max) ? Math.max(0, Math.min(10, p.max)) : def.max,
      backoffMs: Number.isFinite(p?.backoffMs)
        ? Math.max(0, Math.min(60000, p.backoffMs))
        : def.backoffMs,
      attempts: Number.isFinite(p?.attempts) ? Math.max(0, p.attempts) : def.attempts,
    };
  } catch {
    return def;
  }
}

/**
 * Decide whether a retry should be attempted based on the retry config and
 * current attempt count. Pure — the caller does the actual sleep + retry.
 */
export function shouldRetry(retry: RetryConfig): boolean {
  return retry.attempts < retry.max;
}

/**
 * Compute the backoff delay for the next attempt (exponential, capped).
 */
export function nextBackoffMs(retry: RetryConfig): number {
  const exp = Math.min(retry.attempts, 6); // cap exponent to avoid overflow
  return Math.min(retry.backoffMs * Math.pow(2, exp), 60000);
}
