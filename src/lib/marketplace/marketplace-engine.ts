/**
 * Marketplace integration lifecycle engine.
 *
 * Wires the pure state machine (marketplace-lifecycle.ts) to the DB +
 * vault + the existing Integration subsystem. Enforces the HONESTY rules:
 *
 *  - A connection only advances to AUTHENTICATED+ when a real OAuth or
 *    API-key handshake succeeded and produced a credential stored in the
 *    encrypted Integration row. The state machine rejects the transition
 *    otherwise (see validateTransition).
 *  - Connection testing performs a REAL call to the provider when an
 *    integrationId + base URL exist. If no real integration exists, the
 *    test outcome is honestly "pending" (not "success") and the stage
 *    does NOT advance.
 *  - Errors are appended to the connection errorLog (capped) and a
 *    MarketplaceAuditLog row is written.
 *
 * This module touches the DB, so it is NOT imported by the pure unit
 * tests. The pure logic is in marketplace-lifecycle.ts.
 */
import { db } from '@/lib/db';
import {
  validateTransition,
  appendErrorLog,
  parseRetryConfig,
  shouldRetry,
  type RetryConfig,
} from './marketplace-lifecycle.ts';
import type { MarketplaceLifecycleStage } from './marketplace-constants.ts';

export interface AdvanceInput {
  connectionId: string;
  toStage: MarketplaceLifecycleStage;
  /** Set when this advance is backed by a real Integration handshake. */
  integrationId?: string | null;
  /** Outcome of the test that triggered this advance. */
  testOutcome?: 'success' | 'failure' | 'pending';
  actorUserId?: string;
  actorRole?: string;
}

export interface AdvanceResult {
  ok: boolean;
  newStage: string;
  reason?: string;
}

/**
 * Advance a connection to the next lifecycle stage. Loads the connection,
 * validates the transition via the pure state machine, persists the new
 * stage, and writes an audit log entry. Returns the decision.
 */
export async function advanceConnection(
  input: AdvanceInput
): Promise<AdvanceResult> {
  const conn = await db.marketplaceConnection.findUnique({
    where: { id: input.connectionId },
  });
  if (!conn) {
    return { ok: false, newStage: 'discovered', reason: 'connection not found' };
  }

  const decision = validateTransition({
    from: conn.currentState,
    to: input.toStage,
    integrationId: input.integrationId ?? conn.integrationId,
    testOutcome: input.testOutcome,
  });

  if (!decision.ok) {
    // Record the failed attempt in the error log + audit trail.
    const errorLog = appendErrorLog(conn.errorLog, {
      ts: new Date().toISOString(),
      stage: input.toStage,
      message: decision.reason || 'transition rejected',
    });
    await db.marketplaceConnection.update({
      where: { id: conn.id },
      data: { errorLog },
    });
    await db.marketplaceAuditLog.create({
      data: {
        companyId: conn.companyId,
        projectId: conn.projectId,
        providerId: conn.providerId,
        connectionId: conn.id,
        action: 'connection_advance',
        outcome: 'failure',
        message: decision.reason || 'transition rejected',
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
      },
    });
    return { ok: false, newStage: decision.newStage, reason: decision.reason };
  }

  await db.marketplaceConnection.update({
    where: { id: conn.id },
    data: {
      currentState: decision.newStage,
      // Bind the real integrationId when supplied (credential handshake).
      integrationId:
        decision.clearIntegrationId === true
          ? null
          : input.integrationId ?? conn.integrationId,
      // A successful advance clears the last test error.
      lastTestedAt: new Date(),
      lastTestOutcome: input.testOutcome === 'failure' ? 'failure' : 'success',
      lastTestError: null,
    },
  });
  await db.marketplaceAuditLog.create({
    data: {
      companyId: conn.companyId,
      projectId: conn.projectId,
      providerId: conn.providerId,
      connectionId: conn.id,
      action: 'connection_advance',
      outcome: 'success',
      message: `advanced to ${decision.newStage}`,
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
    },
  });
  return { ok: true, newStage: decision.newStage };
}

export interface ConnectionTestResult {
  outcome: 'success' | 'failure' | 'pending';
  error?: string;
}

/**
 * Test a connection honestly. If the connection has a real integrationId
 * (a credential exists), perform a REAL lightweight call to verify it.
 * Otherwise return "pending" — never fake success.
 *
 * The actual probe is delegated to the adapter for the provider's
 * integration method (testAdapter below). When no adapter is registered,
 * the test is "pending" (manual verification required).
 */
export async function testConnection(
  connectionId: string
): Promise<ConnectionTestResult> {
  const conn = await db.marketplaceConnection.findUnique({
    where: { id: connectionId },
    include: { provider: true },
  });
  if (!conn) return { outcome: 'failure', error: 'connection not found' };

  // No real credential → honest "pending", never "success".
  if (!conn.integrationId) {
    return {
      outcome: 'pending',
      error: 'no real integration yet — credential handshake required before testing',
    };
  }

  const integration = await db.integration.findUnique({
    where: { id: conn.integrationId },
    include: { secrets: true },
  });
  if (!integration || integration.status !== 'connected') {
    return {
      outcome: 'failure',
      error: 'linked integration is not in connected status',
    };
  }

  // Delegate to the registered adapter for this integration method.
  const adapter = testAdapters[conn.provider.integrationMethod];
  if (!adapter) {
    return {
      outcome: 'pending',
      error: `no test adapter registered for method "${conn.provider.integrationMethod}" — manual verification required`,
    };
  }

  try {
    const res = await adapter({ provider: conn.provider, integration });
    return res;
  } catch (e) {
    return { outcome: 'failure', error: (e as Error).message };
  }
}

// --- adapter registry -----------------------------------------------------

export interface TestAdapterInput {
  provider: { slug: string; name: string; apiUrl: string | null; website: string };
  integration: {
    id: string;
    provider: string;
    authMethod: string;
    status: string;
    secrets: { kind: string; maskedValue: string | null }[];
  };
}

export type TestAdapter = (input: TestAdapterInput) => Promise<ConnectionTestResult>;

/**
 * Registry of test adapters keyed by integration method. Adapters perform a
 * REAL, lightweight, read-only call to the provider. They must NEVER report
 * success without a real round-trip. Adapters are registered at module load
 * (see below) and via registerTestAdapter() from workspace modules.
 */
export const testAdapters: Record<string, TestAdapter> = {};

export function registerTestAdapter(method: string, adapter: TestAdapter): void {
  testAdapters[method] = adapter;
}

/**
 * Run a connection test with retry per the connection's retry config.
 * The retry loop is bounded (max 10) and uses exponential backoff. On
 * exhaustion, the final outcome is returned (failure or pending).
 */
export async function testConnectionWithRetry(
  connectionId: string
): Promise<ConnectionTestResult & { attempts: number }> {
  const conn = await db.marketplaceConnection.findUnique({
    where: { id: connectionId },
  });
  if (!conn) return { outcome: 'failure', error: 'connection not found', attempts: 0 };

  let retry: RetryConfig = parseRetryConfig(conn.retryConfig);
  let attempts = 0;
  let last: ConnectionTestResult = { outcome: 'pending' };

  while (shouldRetry(retry) || attempts === 0) {
    attempts++;
    last = await testConnection(connectionId);
    if (last.outcome === 'success') break;

    // Persist the failed attempt count.
    retry = { ...retry, attempts };
    await db.marketplaceConnection.update({
      where: { id: connectionId },
      data: {
        retryConfig: JSON.stringify(retry),
        lastTestedAt: new Date(),
        lastTestOutcome: last.outcome,
        lastTestError: last.error || null,
      },
    });

    if (!shouldRetry(retry)) break;
    // Backoff (bounded). Real sleep is acceptable here — this runs in a
    // background job context, not a request handler.
    const { nextBackoffMs } = await import('./marketplace-lifecycle.ts');
    await new Promise((r) => setTimeout(r, nextBackoffMs(retry)));
  }

  return { ...last, attempts };
}

/**
 * Revoke a connection: drop back to DISCOVERED and clear the integrationId.
 * Does NOT delete the underlying Integration row (the operator may want to
 * re-grant); the caller can do that separately via the integrations API.
 */
export async function revokeConnection(
  connectionId: string,
  actorUserId?: string,
  actorRole?: string
): Promise<AdvanceResult> {
  return advanceConnection({
    connectionId,
    toStage: 'discovered',
    actorUserId,
    actorRole,
  });
}
