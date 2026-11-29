import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSessionContext, unauthorized, forbidden, notFound, ok } from "@/lib/v1-middleware";
import { refreshOAuthConnectionToken } from "@/lib/oauth-lifecycle";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string; connectionId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!("authenticated" in ctx && ctx.authenticated)) return unauthorized();

  const { provider, connectionId } = await params;
  const integration = await db.integration.findUnique({ where: { id: connectionId } });
  if (!integration || integration.provider !== provider) {
    return notFound("connection not found");
  }
  if (integration.companyId !== ctx.companyId) {
    return forbidden("connection belongs to another workspace");
  }

  const result = await refreshOAuthConnectionToken({
    integrationId: integration.id,
    companyId: ctx.companyId,
  });

  return ok({
    connection_id: integration.id,
    provider,
    ...result,
  });
}
