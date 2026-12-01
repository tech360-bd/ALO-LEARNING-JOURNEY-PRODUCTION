/**
 * Legacy social connection metadata endpoint.
 *
 * The `SocialConnection` table holds display metadata only (account name,
 * handle, expiry). It carries no credential, so a row here is NOT proof that a
 * platform is connected. This endpoint therefore reports the *canonical*
 * `Integration` state for the caller's tenant alongside the metadata, and never
 * claims `connected` on the strength of a metadata row.
 *
 * POST is permanently disabled: it used to flip a row to `connected` without
 * contacting any provider. Everything uses /api/v1/integrations/*.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import { PLATFORMS } from "@/lib/platforms";
import { getProvider } from "@/lib/providers";

/** Legacy platform id → canonical provider slug in the integration registry. */
const PLATFORM_TO_PROVIDER: Record<string, string> = {
  facebook: "meta",
  instagram: "meta",
  linkedin: "linkedin",
  x: "x",
  youtube: "youtube",
  tiktok: "tiktok",
  pinterest: "pinterest",
  google_business: "google",
};

export async function GET(request: NextRequest) {
  // Session JWT from the Authorization header or the mos_token cookie. This
  // endpoint previously returned every tenant's connection metadata to anyone.
  const payload = await getSessionUser(request);
  if (!payload?.companyId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await ensureSeeded();

  type IntegrationState = {
    provider: string;
    status: string;
    grantedScopes: string | null;
    lastValidatedAt: Date | null;
    tokenExpiresAt: Date | null;
  };
  const [conns, integrations] = await Promise.all([
    db.socialConnection.findMany({ orderBy: { platform: "asc" } }),
    db.integration.findMany({
      where: { companyId: payload.companyId },
      select: { provider: true, status: true, grantedScopes: true, lastValidatedAt: true, tokenExpiresAt: true },
    }) as Promise<IntegrationState[]>,
  ]);

  const integrationByProvider = new Map<string, IntegrationState>(integrations.map((row) => [row.provider, row]));

  const list = PLATFORMS.map((platform) => {
    const metadata = conns.find((c) => c.platform === platform.id) ?? null;
    const providerSlug = PLATFORM_TO_PROVIDER[platform.id];
    const integration = providerSlug ? integrationByProvider.get(providerSlug) : undefined;
    const provider = providerSlug ? getProvider(providerSlug) : null;
    return {
      ...platform,
      connection: metadata,
      // The truth about connectivity lives here, not in `connection.status`.
      provider_slug: providerSlug ?? null,
      provider_status: integration?.status ?? "not_connected",
      provider_verified: integration?.status === "connected",
      last_validated_at: integration?.lastValidatedAt ?? null,
      token_expires_at: integration?.tokenExpiresAt ?? null,
      granted_scopes: integration?.grantedScopes ?? "[]",
      oauth_supported: Boolean(provider?.authorizeUrl),
    };
  });

  return NextResponse.json({
    connections: list,
    oauthImplemented: true,
    providerChecked: false,
    canonical_flow: "/api/v1/integrations/{provider}/authorize",
    message:
      "Connection rows are display metadata only and carry no credential. Connectivity is read from the tenant's Integration records; a platform is connected only after the provider verifies the account, permissions and selected resource.",
  });
}

export async function POST() {
  return NextResponse.json(
    {
      error: "legacy_social_flow_disabled",
      message:
        "This legacy endpoint no longer creates or changes connection state. Use the authenticated Admin Dashboard OAuth integration flow.",
      oauthStarted: false,
      providerChecked: false,
      canonical_flow: "/api/v1/integrations/{provider}/authorize",
    },
    { status: 410 },
  );
}
