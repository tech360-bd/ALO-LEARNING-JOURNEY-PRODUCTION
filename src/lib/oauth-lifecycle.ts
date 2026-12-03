import { db } from "@/lib/db";
import { getProvider, resolveOAuthClientId, resolveOAuthClientSecret } from "@/lib/providers";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/vault";
import { readLimitedStream } from "@/lib/read-limited-stream.mjs";

export interface OAuthRefreshResult {
  refreshed: boolean;
  status: "connected" | "action_required" | "expired" | "revoked" | "unavailable" | "error";
  tokenExpiresAt: string | null;
  detail: string;
}

export interface OAuthRevokeResult {
  revoked: boolean;
  providerNotified: boolean;
  status: "revoked";
  detail: string;
}

export async function refreshOAuthConnectionToken(params: {
  integrationId: string;
  companyId?: string;
}): Promise<OAuthRefreshResult> {
  const integration = await db.integration.findFirst({
    where: params.companyId
      ? { id: params.integrationId, companyId: params.companyId }
      : { id: params.integrationId },
  });
  if (!integration) {
    return { refreshed: false, status: "unavailable", tokenExpiresAt: null, detail: "Integration connection not found." };
  }

  const provider = getProvider(integration.provider);
  if (!provider || !provider.tokenUrl) {
    return { refreshed: false, status: "unavailable", tokenExpiresAt: null, detail: "Provider does not define an OAuth token endpoint." };
  }

  const clientId = resolveOAuthClientId(provider);
  const clientSecret = resolveOAuthClientSecret(provider);
  if (!clientId || !clientSecret) {
    return { refreshed: false, status: "unavailable", tokenExpiresAt: null, detail: "OAuth client credentials are not configured in server environment." };
  }

  const refreshSecret = await db.integrationSecret.findUnique({
    where: { integrationId_kind: { integrationId: integration.id, kind: "refresh_token" } },
  });
  if (!refreshSecret) {
    return { refreshed: false, status: "expired", tokenExpiresAt: null, detail: "No stored refresh_token available for this connection." };
  }

  let refreshToken = "";
  try {
    refreshToken = decryptSecret(refreshSecret.ciphertext);
  } catch {
    return { refreshed: false, status: "error", tokenExpiresAt: null, detail: "Could not decrypt stored refresh token." };
  }

  // Provider-specific client authentication, matching the callback exchange.
  // The registry is authoritative: Pinterest/X require HTTP Basic and reject a
  // body client_secret; TikTok names the pair client_key.
  const refreshBody = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const refreshHeaders: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };

  // Threads does not implement grant_type=refresh_token. It rotates a long-lived
  // token with a GET to /refresh_access_token, and the token must be at least
  // 24 hours old. Sending the standard body would fail every time and leave the
  // stored token to expire permanently after 60 days.
  let res: Response;
  try {
    if (provider.refreshKind === "threads_long_lived") {
      const rotateUrl = new URL("https://graph.threads.net/refresh_access_token");
      rotateUrl.searchParams.set("grant_type", "th_refresh_token");
      rotateUrl.searchParams.set("access_token", refreshToken);
      res = await fetch(rotateUrl, {
        method: "GET",
        signal: AbortSignal.timeout(15_000),
        redirect: "error",
        headers: { Accept: "application/json" },
      });
    } else {
      if (provider.usesBasicAuthForToken) {
        refreshHeaders.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
      } else if (provider.slug === "tiktok") {
        refreshBody.set("client_key", clientId);
        refreshBody.set("client_secret", clientSecret);
      } else {
        refreshBody.set("client_id", clientId);
        refreshBody.set("client_secret", clientSecret);
      }
      res = await fetch(provider.tokenUrl, {
        method: "POST",
        signal: AbortSignal.timeout(15_000),
        redirect: "error",
        headers: refreshHeaders,
        body: refreshBody,
      });
    }
  } catch (err) {
    return {
      refreshed: false,
      status: "error",
      tokenExpiresAt: integration.tokenExpiresAt?.toISOString() ?? null,
      detail: `Token refresh network error: ${err instanceof Error ? err.message : "unknown"}`.slice(0, 200),
    };
  }

  const raw = await readLimitedStream(res.body, 256 * 1024).catch(() => Buffer.alloc(0));
  const parsed = (() => {
    try {
      return JSON.parse(raw.toString("utf8")) as Record<string, unknown>;
    } catch {
      return {} as Record<string, unknown>;
    }
  })();

  if (!res.ok || typeof parsed.access_token !== "string") {
    const errCode = typeof parsed.error === "string" ? parsed.error : `http_${res.status}`;
    const nextStatus = errCode === "invalid_grant" ? "revoked" : "expired";
    await db.integration.update({
      where: { id: integration.id },
      data: { status: nextStatus, lastValidatedAt: new Date() },
    });
    return {
      refreshed: false,
      status: nextStatus,
      tokenExpiresAt: null,
      detail: `OAuth refresh rejected (${errCode}). Re-authorization required.`,
    };
  }

  const accessEncrypted = encryptSecret(parsed.access_token);
  await db.integrationSecret.upsert({
    where: { integrationId_kind: { integrationId: integration.id, kind: "access_token" } },
    update: {
      ciphertext: accessEncrypted.ciphertext,
      keyVersion: accessEncrypted.keyVersion,
      maskedValue: maskSecret(parsed.access_token),
      rotatedAt: new Date(),
    },
    create: {
      integrationId: integration.id,
      kind: "access_token",
      ...accessEncrypted,
      maskedValue: maskSecret(parsed.access_token),
    },
  });

  if (typeof parsed.refresh_token === "string" && parsed.refresh_token.trim()) {
    const rotatedRefresh = encryptSecret(parsed.refresh_token);
    await db.integrationSecret.upsert({
      where: { integrationId_kind: { integrationId: integration.id, kind: "refresh_token" } },
      update: {
        ciphertext: rotatedRefresh.ciphertext,
        keyVersion: rotatedRefresh.keyVersion,
        maskedValue: maskSecret(parsed.refresh_token),
        rotatedAt: new Date(),
      },
      create: {
        integrationId: integration.id,
        kind: "refresh_token",
        ...rotatedRefresh,
        maskedValue: maskSecret(parsed.refresh_token),
      },
    });
  }

  const expiresIn = typeof parsed.expires_in === "number" ? parsed.expires_in : 3600;
  const expiresAt = new Date(Date.now() + Math.max(60, expiresIn) * 1000);
  // A refresh proves the credential is live; it does not prove that provider
  // identity, resource selection and required scopes were ever verified. Keep
  // an unverified connection at action_required instead of promoting it.
  const nextStatus = integration.status === "connected" ? "connected" : "action_required";
  await db.integration.update({
    where: { id: integration.id },
    data: {
      status: nextStatus,
      tokenExpiresAt: expiresAt,
      lastValidatedAt: new Date(),
      refreshSupported: true,
    },
  });

  return {
    refreshed: true,
    status: nextStatus,
    tokenExpiresAt: expiresAt.toISOString(),
    detail: "OAuth access token refreshed and rotated in encrypted vault.",
  };
}

export async function revokeOAuthConnection(params: {
  integrationId: string;
  companyId?: string;
}): Promise<OAuthRevokeResult> {
  const integration = await db.integration.findFirst({
    where: params.companyId
      ? { id: params.integrationId, companyId: params.companyId }
      : { id: params.integrationId },
  });
  if (!integration) {
    throw new Error("Integration connection not found.");
  }

  let providerNotified = false;
  if (integration.provider === "google" || integration.provider === "youtube") {
    const tokenRow =
      (await db.integrationSecret.findUnique({
        where: { integrationId_kind: { integrationId: integration.id, kind: "refresh_token" } },
      })) ??
      (await db.integrationSecret.findUnique({
        where: { integrationId_kind: { integrationId: integration.id, kind: "access_token" } },
      }));

    if (tokenRow) {
      try {
        const plain = decryptSecret(tokenRow.ciphertext);
        const revokeRes = await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          signal: AbortSignal.timeout(10_000),
          redirect: "error",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: plain }),
        });
        providerNotified = revokeRes.ok;
      } catch {
        providerNotified = false;
      }
    }
  }

  await db.integrationSecret.deleteMany({ where: { integrationId: integration.id } });
  await db.integration.update({
    where: { id: integration.id },
    data: {
      status: "revoked",
      refreshSupported: false,
      tokenExpiresAt: null,
      lastValidatedAt: new Date(),
    },
  });

  return {
    revoked: true,
    providerNotified,
    status: "revoked",
    detail: providerNotified
      ? "Tokens revoked with OAuth provider and removed from encrypted vault."
      : "Stored OAuth tokens removed locally and connection marked revoked.",
  };
}
