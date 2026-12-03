/**
 * One tenant decision, for two identity systems that both exist in this app.
 *
 * The dashboard grew a second sign-in without the API following it:
 *
 *   - The legacy API accepts `Authorization: Bearer <mos_token>` and calls
 *     `verifyToken()` → `{ userId, companyId, role }` scoped to one company.
 *   - The dashboard signs in through NextAuth. Its session callback
 *     (`src/lib/auth.ts`) returns `userId = "dev-admin"` and **no companyId**.
 *
 * So a signed-in administrator's cookie reaches a route, the route looks for a
 * bearer token, and answers 401 — or, once accepted, has no company to scope a
 * query to. Twenty-three read-only endpoints behave this way, which is why the
 * dashboard asks for a session it already has.
 *
 * This module is the decision, kept pure and framework-free so it can be tested
 * without a running Next.js: no `next-auth` import, no `next/server` import.
 * The route layer injects what it verified; this decides what that means.
 *
 * The rule it enforces: a session is never silently widened. An administrator
 * with no company is *not* given the first company's data — that would turn one
 * ambiguous identity into a cross-tenant read. They are told what to configure.
 */

/** Roles that may act as the owner of a company. */
const OWNER_ROLES = new Set(["admin", "owner", "super_admin"]);

/**
 * @typedef {Object} ResolvedTenant
 * @property {string} userId
 * @property {string} email
 * @property {string} role
 * @property {string} companyId
 * @property {string} [sid] legacy session row id; absent for a NextAuth session
 * @property {"legacy"|"admin"} source
 */

/**
 * Decide the tenant for a request.
 *
 * @param {Object} input
 * @param {{userId?: string, email?: string, role?: string, companyId?: string}|null} input.nextAuth
 *   Verified NextAuth session claims, or null when the request carries no session.
 * @param {{userId?: string, email?: string, role?: string, companyId?: string}|null} input.legacy
 *   Verified legacy bearer-token claims, or null.
 * @param {string} [input.adminCompanyId] `ALO_ADMIN_COMPANY_ID`, if the owner set one.
 * @returns {{ok: true, tenant: ResolvedTenant} | {ok: false, status: 401|403|409, error: string, message: string}}
 */
export function resolveTenant({ nextAuth = null, legacy = null, adminCompanyId = "" }) {
  // A legacy bearer token is complete on its own: it already carries the tenant.
  if (legacy && typeof legacy.userId === "string" && legacy.userId) {
    if (typeof legacy.companyId !== "string" || !legacy.companyId) {
      return {
        ok: false,
        status: 403,
        error: "no_company_scope",
        message: "This token carries no company. Sign in again to receive a tenant-scoped session.",
      };
    }
    return {
      ok: true,
      tenant: {
        userId: legacy.userId,
        email: typeof legacy.email === "string" ? legacy.email : "",
        role: typeof legacy.role === "string" ? legacy.role : "viewer",
        companyId: legacy.companyId,
        sid: typeof legacy.sid === "string" ? legacy.sid : undefined,
        source: "legacy",
      },
    };
  }

  if (nextAuth && typeof nextAuth.userId === "string" && nextAuth.userId) {
    const role = typeof nextAuth.role === "string" ? nextAuth.role : "";
    if (!OWNER_ROLES.has(role)) {
      return {
        ok: false,
        status: 403,
        error: "admin_session_only",
        message: "This session is not an administrator session, and it carries no company scope.",
      };
    }
    const configured = String(adminCompanyId || "").trim();
    if (!configured) {
      // Deliberately not "pick the first company": an invented scope would read
      // another tenant's rows and look like it worked.
      return {
        ok: false,
        status: 409,
        error: "admin_company_not_configured",
        message:
          "The administrator session has no company. Set ALO_ADMIN_COMPANY_ID in the server environment " +
          "to the company this administrator should read, then restart the app.",
      };
    }
    return {
      ok: true,
      tenant: {
        userId: nextAuth.userId,
        email: typeof nextAuth.email === "string" ? nextAuth.email : "",
        role,
        companyId: configured,
        source: "admin",
      },
    };
  }

  return {
    ok: false,
    status: 401,
    error: "unauthorized",
    message: "Sign in is required.",
  };
}

/**
 * Turn a decision into an HTTP body a client can act on. Kept here so every
 * migrated route answers the same way instead of each inventing its own shape.
 *
 * @param {Exclude<ReturnType<typeof resolveTenant>, {ok: true}>} failure
 */
export function tenantErrorBody(failure) {
  return { error: failure.error, message: failure.message };
}
