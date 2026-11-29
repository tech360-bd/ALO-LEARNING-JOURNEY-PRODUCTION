/**
 * Single connection: detail + test + revoke.
 *
 * GET    /api/v1/marketplace/connections/[connectionId]              detail + masked creds
 * POST   /api/v1/marketplace/connections/[connectionId]/test         run a real connection test
 * POST   /api/v1/marketplace/connections/[connectionId]/revoke       revoke (→ discovered)
 *
 * Credential ACL: only super_admin or a member of the connection's
 * company may see the masked credential view. The plaintext is NEVER
 * returned by any path.
 */
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import {
  getSessionContext,
  unauthorized,
  forbidden,
  ok,
  notFound,
} from '@/lib/v1-middleware';
import {
  assertConnectionInScope,
  canViewCredentials,
} from '@/lib/marketplace/marketplace-access';
import {
  testConnectionWithRetry,
  revokeConnection,
} from '@/lib/marketplace/marketplace-engine';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ connectionId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  const { connectionId } = await params;
  const scope = await assertConnectionInScope(ctx, connectionId);
  if (!scope.ok) {
    return scope.status === 404 ? notFound(scope.reason) : forbidden(scope.reason);
  }

  const conn = await db.marketplaceConnection.findUnique({
    where: { id: connectionId },
    include: { provider: true },
  });
  if (!conn) return notFound('connection not found');

  // Masked credential view — only if the caller passes the credential ACL.
  let maskedCredentials: { kind: string; maskedValue: string | null }[] = [];
  if (conn.integrationId && canViewCredentials(ctx, conn.companyId)) {
    const integration = await db.integration.findUnique({
      where: { id: conn.integrationId },
      include: { secrets: { select: { kind: true, maskedValue: true } } },
    });
    if (integration) {
      maskedCredentials = integration.secrets.map((s) => ({
        kind: s.kind,
        maskedValue: s.maskedValue,
      }));
    }
  }

  return ok({
    connection: {
      id: conn.id,
      companyId: conn.companyId,
      projectId: conn.projectId,
      providerId: conn.providerId,
      slug: conn.provider.slug,
      name: conn.provider.name,
      category: conn.provider.category,
      currentState: conn.currentState,
      integrationId: conn.integrationId,
      authMethod: conn.authMethod,
      lastTestedAt: conn.lastTestedAt?.toISOString() || null,
      lastTestOutcome: conn.lastTestOutcome,
      lastTestError: conn.lastTestError,
      healthStatus: conn.healthStatus,
      lastHealthCheck: conn.lastHealthCheck?.toISOString() || null,
      maskedCredentials,
      createdAt: conn.createdAt.toISOString(),
      updatedAt: conn.updatedAt.toISOString(),
    },
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ connectionId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  const { connectionId } = await params;
  const scope = await assertConnectionInScope(ctx, connectionId);
  if (!scope.ok) {
    return scope.status === 404 ? notFound(scope.reason) : forbidden(scope.reason);
  }

  const url = new URL(request.url);
  const action = url.pathname.split('/').pop(); // "test" | "revoke"

  if (action === 'test') {
    const result = await testConnectionWithRetry(connectionId);
    return ok({
      outcome: result.outcome,
      error: result.error || null,
      attempts: result.attempts,
    });
  }

  if (action === 'revoke') {
    const result = await revokeConnection(connectionId, ctx.userId, ctx.role);
    return ok({ currentState: result.newStage, ok: result.ok, reason: result.reason });
  }

  return notFound('unknown connection action');
}
