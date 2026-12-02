import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { verifyToken } from "@/lib/auth";
import { resolveTenant, tenantErrorBody } from "@/lib/tenant-session.mjs";

/**
 * Resolve the tenant for a read-only API route from *either* sign-in system.
 *
 * Why: the dashboard authenticates with NextAuth while the API only accepted the
 * legacy `Authorization: Bearer` token. A signed-in administrator therefore got
 * 401 from endpoints the dashboard itself calls. `resolveTenant` holds the rule;
 * this reads the two credentials and applies it.
 */
export interface TenantRequest {
  headers: { get(name: string): string | null };
}

export type TenantResult =
  | {
      ok: true;
      tenant: {
        userId: string;
        email: string;
        role: string;
        companyId: string;
        /**
         * The legacy session row id, when the caller presented a bearer token.
         * `/api/settings/sessions` needs it to mark which row is "current". A
         * NextAuth session has no row, so it is absent rather than invented.
         */
        sid?: string;
        source: "legacy" | "admin";
      };
    }
  | { ok: false; response: NextResponse };

/**
 * The legacy token from the Authorization header, or from the `mos_token`
 * cookie that `/api/auth/login` now sets. The cookie is httpOnly, so a script
 * cannot read or exfiltrate it, and a page reload stays signed in.
 */
function readBearer(request: TenantRequest): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (match) return match[1].trim();
  const cookie = request.headers.get("cookie") ?? "";
  const fromCookie = cookie.match(/(?:^|;\s*)mos_token=([^;]+)/);
  return fromCookie ? decodeURIComponent(fromCookie[1]) : null;
}

/**
 * @param request any Request-like object with `headers`; NextAuth's cookie
 *   parsing needs the raw `cookie` header, which `next-auth/jwt` reads itself.
 */
export async function resolveApiTenant(request: TenantRequest): Promise<TenantResult> {
  const bearer = readBearer(request);
  const legacy = bearer ? await verifyToken(bearer).catch(() => null) : null;

  // Reading the NextAuth session costs a JWT verification; skip it when a
  // legacy token already settled the question.
  let nextAuth: { userId?: string; email?: string; role?: string } | null = null;
  if (!legacy) {
    try {
      const token = await getToken({
        req: request as never,
        secret: process.env.NEXTAUTH_SECRET,
        secureCookie: process.env.NODE_ENV === "production",
      });
      if (token) {
        nextAuth = {
          userId: String((token as Record<string, unknown>).ownerId ?? token.sub ?? ""),
          email: typeof token.email === "string" ? token.email : "",
          role: String((token as Record<string, unknown>).role ?? ""),
        };
      }
    } catch {
      nextAuth = null;
    }
  }

  const verdict = resolveTenant({
    nextAuth,
    legacy,
    adminCompanyId: process.env.ALO_ADMIN_COMPANY_ID ?? "",
  });

  if (!verdict.ok) {
    return {
      ok: false,
      response: NextResponse.json(tenantErrorBody(verdict), {
        status: verdict.status,
        headers: { "Cache-Control": "no-store" },
      }),
    };
  }
  return { ok: true, tenant: verdict.tenant };
}
