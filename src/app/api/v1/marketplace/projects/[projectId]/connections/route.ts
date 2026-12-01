/**
 * Project connections — list + create/advance via the lifecycle engine.
 *
 * GET  /api/v1/marketplace/projects/[projectId]/connections
 *      list all connections in this project, with current lifecycle stage
 *
 * POST /api/v1/marketplace/projects/[projectId]/connections
 *      body: { providerId, action: "create" | "advance", toStage?, integrationId? }
 *      - create: makes a DISCOVERED connection (provider must be accessible)
 *      - advance: moves an existing connection to toStage (validated by the
 *        state machine; AUTHENTICATED+ requires a real integrationId)
 *
 * Project boundary enforced via resolveProjectAccess + assertProviderAccessible.
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  getSessionContext,
  unauthorized,
  forbidden,
  badRequest,
  ok,
  notFound,
} from '@/lib/v1-middleware';
import {
  resolveProjectAccess,
  assertProviderAccessible,
} from '@/lib/marketplace/marketplace-access';
import { advanceConnection } from '@/lib/marketplace/marketplace-engine';
import { isValidLifecycleStage, type MarketplaceLifecycleStage } from '@/lib/marketplace/marketplace-constants';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  const { projectId } = await params;
  const access = await resolveProjectAccess(ctx, projectId);
  if (!access.ok) {
    return access.status === 404 ? notFound(access.reason) : forbidden(access.reason);
  }

  const connections = await db.marketplaceConnection.findMany({
    where: { projectId },
    include: { provider: true },
    orderBy: { createdAt: 'desc' },
  });

  return ok({
    connections: connections.map((c) => ({
      id: c.id,
      providerId: c.providerId,
      slug: c.provider.slug,
      name: c.provider.name,
      category: c.provider.category,
      currentState: c.currentState,
      integrationId: c.integrationId,
      authMethod: c.authMethod,
      lastTestedAt: c.lastTestedAt?.toISOString() || null,
      lastTestOutcome: c.lastTestOutcome,
      lastTestError: c.lastTestError,
      healthStatus: c.healthStatus,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();
  const { projectId } = await params;
  const access = await resolveProjectAccess(ctx, projectId);
  if (!access.ok) {
    return access.status === 404 ? notFound(access.reason) : forbidden(access.reason);
  }

  const body = await request.json().catch(() => null);
  if (!body || !body.providerId || !body.action) {
    return badRequest('providerId and action are required');
  }

  // Provider must be accessible to this project.
  const accessible = await assertProviderAccessible(projectId, body.providerId);
  if (!accessible.ok) return forbidden(accessible.reason);

  if (body.action === 'create') {
    // Idempotent: if a connection exists, return it.
    const existing = await db.marketplaceConnection.findUnique({
      where: { projectId_providerId: { projectId, providerId: body.providerId } },
    });
    if (existing) return ok({ id: existing.id, currentState: existing.currentState, existed: true });

    const conn = await db.marketplaceConnection.create({
      data: {
        companyId: ctx.companyId,
        projectId,
        providerId: body.providerId,
        currentState: 'discovered',
        authMethod: body.authMethod || 'manual',
        // Supplied explicitly: databases created before the dbgenerated TEXT
        // default was added have no column default (MySQL 1364 / P2011).
        errorLog: '[]',
        retryConfig: '{}',
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
      },
    });
    return ok({ id: conn.id, currentState: conn.currentState, existed: false });
  }

  if (body.action === 'advance') {
    if (!body.toStage || !isValidLifecycleStage(body.toStage)) {
      return badRequest('valid toStage is required for advance');
    }
    const conn = await db.marketplaceConnection.findUnique({
      where: { projectId_providerId: { projectId, providerId: body.providerId } },
    });
    if (!conn) return notFound('connection not found; create it first');

    const result = await advanceConnection({
      connectionId: conn.id,
      toStage: body.toStage as MarketplaceLifecycleStage,
      integrationId: body.integrationId,
      testOutcome: body.testOutcome,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: 'lifecycle_error', message: result.reason, newStage: result.newStage },
        { status: 409 }
      );
    }
    return ok({ id: conn.id, currentState: result.newStage });
  }

  return badRequest('action must be "create" or "advance"');
}
