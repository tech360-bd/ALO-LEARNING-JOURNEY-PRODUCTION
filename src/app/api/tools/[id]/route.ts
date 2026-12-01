/**
 * GET  /api/tools/{id}        → tool + this tenant's connection (no secrets)
 * PATCH /api/tools/{id}       → update config / run a real connection test
 * DELETE /api/tools/{id}      → remove stored credentials
 *
 * Status contract for `ToolConnection.status`:
 *   disconnected            nothing stored
 *   credentials_submitted   secrets stored (encrypted), never verified
 *   active                  a provider HTTP call accepted the credential
 *   error                   the provider call failed (lastError explains it)
 *   revoked                 credentials deleted
 *
 * `credentials_submitted` must never be rendered as "Connected".
 */
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken } from '@/lib/auth';
import { encryptSecret } from '@/lib/vault';
import { runToolConnectionTest } from '@/lib/tool-connection-test';

/** Resolve tool by either Prisma CUID id or numeric toolNumber */
async function resolveTool(id: string) {
  // Try numeric toolNumber first
  const num = parseInt(id, 10);
  if (!isNaN(num)) {
    return db.toolDefinition.findUnique({ where: { toolNumber: num } });
  }
  // Fall back to CUID
  return db.toolDefinition.findUnique({ where: { id } });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Invalid token' }, { status: 401 });

    const { id } = await params;
    const tool = await resolveTool(id);

    if (!tool) return NextResponse.json({ error: 'Tool not found' }, { status: 404 });

    const connections = await db.toolConnection.findMany({
      where: { companyId: payload.companyId, toolId: tool.id },
      select: {
        id: true,
        status: true,
        connectedAt: true,
        lastSyncedAt: true,
        lastError: true,
        totalCalls: true,
        errorCount: true,
        scopes: true,
      },
    });

    return NextResponse.json({
      ...tool,
      requiredCredentials: JSON.parse(tool.requiredCredentials),
      connections,
    });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Invalid token' }, { status: 401 });

    const { id } = await params;
    const tool = await resolveTool(id);
    if (!tool) return NextResponse.json({ error: 'Tool not found' }, { status: 404 });

    await db.toolConnection.deleteMany({
      where: { companyId: payload.companyId, toolId: tool.id },
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Invalid token' }, { status: 401 });

    const { id } = await params;
    const tool = await resolveTool(id);
    if (!tool) return NextResponse.json({ error: 'Tool not found' }, { status: 404 });

    const body = (await req.json().catch(() => null)) as
      | { credentials?: Record<string, unknown>; config?: Record<string, unknown>; status?: string; action?: string }
      | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'body must be a JSON object' }, { status: 400 });
    }

    const existing = await db.toolConnection.findFirst({
      where: { companyId: payload.companyId, toolId: tool.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'No connection found' }, { status: 404 });
    }

    // A client may never declare its own connection `active`. Only the provider
    // test below can do that.
    if (body.status !== undefined) {
      return NextResponse.json(
        {
          error: 'status_not_client_settable',
          message:
            'Connection state is derived from a provider check. Use action="test" to verify, or DELETE to remove the connection.',
        },
        { status: 400 }
      );
    }

    if (body.action === 'test') {
      const test = await runToolConnectionTest({ tool, connection: existing });
      await db.toolConnection.update({
        where: { id: existing.id },
        data: {
          status: test.ok ? 'active' : 'error',
          connectedAt: test.ok ? new Date() : existing.connectedAt,
          lastSyncedAt: test.ok ? new Date() : existing.lastSyncedAt,
          lastError: test.ok ? null : test.detail.slice(0, 500),
          errorCount: test.ok ? existing.errorCount : existing.errorCount + 1,
        },
      });
      return NextResponse.json({
        success: test.ok,
        connection_state: test.ok ? 'active' : 'error',
        verified: test.ok,
        detail: test.detail,
        http_status: test.httpStatus,
      });
    }

    const updateData: Record<string, unknown> = {};
    if (body.credentials && typeof body.credentials === 'object') {
      const encrypted: Record<string, string> = {};
      for (const [key, value] of Object.entries(body.credentials)) {
        if (typeof value === 'string' && value.length > 0) {
          encrypted[key] = encryptSecret(value).ciphertext;
        }
      }
      updateData.credentials = JSON.stringify(encrypted);
      // Newly submitted secrets are unverified again.
      updateData.status = 'credentials_submitted';
      updateData.connectedAt = null;
      updateData.lastError = null;
    }
    if (body.config && typeof body.config === 'object') {
      updateData.config = JSON.stringify(body.config);
    }
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'nothing to update' }, { status: 400 });
    }

    const connection = await db.toolConnection.update({
      where: { id: existing.id },
      data: updateData,
      select: { id: true, status: true, connectedAt: true, lastError: true },
    });

    return NextResponse.json({
      connection,
      success: true,
      connection_state: connection.status,
      verified: connection.status === 'active',
      next_step: 'Run action="test" so the provider confirms the credential before this tool is used.',
    });
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
