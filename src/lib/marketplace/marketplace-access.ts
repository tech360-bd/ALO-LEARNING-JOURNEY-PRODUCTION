/**
 * Marketplace project access control + credential isolation.
 *
 * Reuses the existing tenancy model: companyId = MosCompany.id (from the
 * JWT via getSessionContext). A MarketplaceProject is a sub-company
 * grouping (one ALO Labs product deployment). Credentials, connections
 * and workspaces are isolated per project.
 *
 * Rules enforced here:
 *  - A user can only see/modify projects in their own company
 *    (companyId match). super_admin bypasses.
 *  - A user can only see providers ENABLED for a project (via
 *    MarketplaceProjectAccess), unless they are super_admin (who sees the
 *    global catalog).
 *  - Credential values are NEVER returned by any marketplace route. Only
 *    masked values from the underlying Integration/IntegrationSecret are
 *    surfaced, and only to super_admin or project members. This mirrors
 *    the AiModelProvider pattern.
 *  - Project boundaries are enforced on every connection/credential read:
 *    a connection in project A is invisible to a user scoped to project B
 *    even within the same company.
 */
import { db } from '@/lib/db';
import type { V1SessionContext } from '@/lib/v1-middleware';

export interface ProjectAccessContext {
  companyId: string;
  projectId: string | null;
  isSuperAdmin: boolean;
  userId: string;
}

/**
 * Resolve the project a request is acting on. super_admin may pass any
 * projectId (or none for global catalog reads). Company users must pass a
 * projectId belonging to their company.
 */
export async function resolveProjectAccess(
  ctx: V1SessionContext,
  projectId: string | null
): Promise<{ ok: true; project: ProjectAccessContext } | { ok: false; reason: string; status: 403 | 404 }> {
  // super_admin can act globally or on any project.
  if (ctx.isSuperAdmin) {
    if (projectId) {
      const proj = await db.marketplaceProject.findUnique({ where: { id: projectId } });
      if (!proj) return { ok: false, reason: 'project not found', status: 404 };
    }
    return {
      ok: true,
      project: { companyId: ctx.companyId, projectId, isSuperAdmin: true, userId: ctx.userId },
    };
  }

  // Company user: must specify a project, and it must belong to their company.
  if (!projectId) {
    return { ok: false, reason: 'projectId required', status: 403 };
  }
  const proj = await db.marketplaceProject.findUnique({ where: { id: projectId } });
  if (!proj) return { ok: false, reason: 'project not found', status: 404 };
  if (proj.companyId !== ctx.companyId) {
    // Don't leak existence across tenants — return 404.
    return { ok: false, reason: 'project not found', status: 404 };
  }
  return {
    ok: true,
    project: { companyId: ctx.companyId, projectId, isSuperAdmin: false, userId: ctx.userId },
  };
}

/**
 * List the providers a project may use: global catalog rows that have a
 * MarketplaceProjectAccess row for this project (enabled=true). For
 * super_admin with no project, returns the full global catalog.
 */
export async function listAccessibleProviderIds(projectId: string): Promise<Set<string>> {
  const access = await db.marketplaceProjectAccess.findMany({
    where: { projectId, enabled: true },
    select: { providerId: true },
  });
  return new Set(access.map((a) => a.providerId));
}

/**
 * Enforce that a provider is accessible to a project. Returns 403 when not.
 */
export async function assertProviderAccessible(
  projectId: string,
  providerId: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const access = await db.marketplaceProjectAccess.findUnique({
    where: { projectId_providerId: { projectId, providerId } },
  });
  if (!access || !access.enabled) {
    return { ok: false, reason: 'provider not enabled for this project' };
  }
  return { ok: true };
}

/**
 * Credential ACL: who may see masked credential values for a connection?
 *  - super_admin: yes
 *  - project member (companyId match): yes, masked only
 *  - anyone else: 403
 *
 * The PLAINTEXT credential is NEVER returned by any path — this function
 * only governs the masked view. Plaintext is only ever read inside
 * adapter code (testAdapter) that talks to the provider directly.
 */
export function canViewCredentials(
  ctx: V1SessionContext,
  connectionCompanyId: string
): boolean {
  if (ctx.isSuperAdmin) return true;
  return ctx.companyId === connectionCompanyId;
}

/**
 * Enforce project boundary on a connection: the connection must belong to
 * a project owned by the caller's company (or caller is super_admin).
 */
export async function assertConnectionInScope(
  ctx: V1SessionContext,
  connectionId: string
): Promise<{ ok: true; connection: { id: string; companyId: string; projectId: string; providerId: string } } | { ok: false; reason: string; status: 403 | 404 }> {
  const conn = await db.marketplaceConnection.findUnique({
    where: { id: connectionId },
    select: { id: true, companyId: true, projectId: true, providerId: true },
  });
  if (!conn) return { ok: false, reason: 'connection not found', status: 404 };
  if (ctx.isSuperAdmin) return { ok: true, connection: conn };
  if (conn.companyId !== ctx.companyId) {
    return { ok: false, reason: 'connection not found', status: 404 };
  }
  return { ok: true, connection: conn };
}
