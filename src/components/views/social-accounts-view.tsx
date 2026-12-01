"use client";

/**
 * Social Accounts — canonical OAuth connection surface.
 *
 * Every card here is driven by GET /api/v1/integrations/connections, which
 * reports what the provider confirmed (not what the UI hoped). A platform is
 * only shown as "Connected & verified" when the provider answered, the required
 * permissions are actually granted, and an administrator selected a resource
 * that discovery could see.
 *
 * Sequence for a new connection:
 *   1. Connect  → popup opens synchronously, then POST …/authorize
 *   2. Callback → provider-hosted consent; tokens are exchanged server-side
 *   3. Discover → POST …/discover (real provider API call)
 *   4. Select   → POST …/resources (explicit confirmation, never auto-selected)
 *   5. Verify   → POST …/validate (provider probe + scope + resource checks)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  Loader2,
  Unplug,
  Shield,
  Check,
  X as XIcon,
  Globe,
  RefreshCw,
  KeyRound,
  Lock,
  ExternalLink,
  AlertTriangle,
  CircleDot,
  ListChecks,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

// ─── Types ─────────────────────────────────────────────────────────────────────

interface ConnectionResource {
  id: string;
  type: string;
  resource_id: string;
  name: string | null;
  permission: string | null;
  selected: boolean;
  status: string;
}

interface ProviderEntry {
  slug: string;
  label: string;
  category: string;
  authMethod: string;
  docsUrl: string;
  requested_scopes: string[];
  client_id_configured: boolean;
  client_secret_configured: boolean;
  configured: boolean;
}

interface Connection {
  connection_id: string;
  provider: string;
  provider_label: string;
  auth_method: string;
  status: string;
  verified: boolean;
  blockers: string[];
  granted_scopes: string[];
  missing_core_scopes: string[];
  requested_scopes: string[];
  token_expires_at: string | null;
  refresh_supported: boolean;
  last_validated_at: string | null;
  updated_at: string;
  credential_mask: Record<string, string>;
  resources: ConnectionResource[];
  selected_resource_count: number;
}

interface ConnectionsResponse {
  providers: ProviderEntry[];
  connections: Connection[];
  summary: { total: number; verified: number; action_required: number; revoked: number };
}

// ─── Presentation helpers ──────────────────────────────────────────────────────

const PROVIDER_COLORS: Record<string, string> = {
  google: "#4285F4",
  youtube: "#FF0000",
  meta: "#1877F2",
  linkedin: "#0A66C2",
  x: "#111111",
  tiktok: "#010101",
  pinterest: "#E60023",
  hubspot: "#FF7A59",
  stripe: "#635BFF",
  shopify: "#95BF47",
};

const PROVIDER_INITIALS: Record<string, string> = {
  google: "G",
  youtube: "YT",
  meta: "M",
  linkedin: "in",
  x: "X",
  tiktok: "TK",
  pinterest: "P",
  hubspot: "H",
  stripe: "S",
  shopify: "SH",
};

const BLOCKER_COPY: Record<string, string> = {
  authorization_pending: "Authorization is still in progress.",
  provider_verification_required: "The provider has not confirmed the account, permissions, and resource yet.",
  token_expired: "The access token expired. Refresh or re-authorize.",
  authorization_revoked: "Authorization was revoked. Reconnect to restore access.",
  connection_error: "The last provider call failed. Check the details and retry.",
  no_stored_credential: "No credential is stored for this connection.",
  missing_core_scopes: "The provider did not grant the permissions required to publish.",
  no_resource_selected: "No page, channel, or board has been selected.",
  resources_not_discovered: "Run discovery to list the resources this account can access.",
};

type StatusTone = "verified" | "action" | "problem" | "pending" | "unconfigured";

function statusPresentation(connection: Connection | null, provider: ProviderEntry | undefined): {
  tone: StatusTone;
  label: string;
  detail: string;
} {
  if (!connection) {
    if (!provider) return { tone: "unconfigured", label: "Not available", detail: "No provider definition." };
    if (!provider.configured) {
      return {
        tone: "unconfigured",
        label: "Not configured",
        detail: "OAuth client credentials are missing on the server.",
      };
    }
    return { tone: "action", label: "Setup required", detail: "Not connected yet." };
  }
  if (connection.verified) {
    return {
      tone: "verified",
      label: "Connected · verified",
      detail: `${connection.selected_resource_count} resource(s) selected`,
    };
  }
  if (connection.status === "pending") {
    return { tone: "pending", label: "Authorization pending", detail: "Waiting for the provider to return." };
  }
  if (connection.status === "revoked") {
    return { tone: "problem", label: "Revoked", detail: "Access was revoked. Reconnect to restore it." };
  }
  if (connection.status === "expired") {
    return { tone: "problem", label: "Token expired", detail: "Refresh or re-authorize this connection." };
  }
  if (connection.status === "error" || connection.status === "unavailable") {
    return { tone: "problem", label: "Error", detail: "The last provider check failed." };
  }
  if (connection.missing_core_scopes.length > 0) {
    return {
      tone: "action",
      label: "Connected · missing permissions",
      detail: `${connection.missing_core_scopes.length} required permission(s) not granted`,
    };
  }
  return {
    tone: "action",
    label: "Action required",
    detail: connection.blockers.map((b) => BLOCKER_COPY[b] ?? b).join(" "),
  };
}

const TONE_CLASSES: Record<StatusTone, string> = {
  verified: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  action: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  problem: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
  pending: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  unconfigured: "bg-muted text-muted-foreground",
};

function ProviderIcon({ slug, size = "md" }: { slug: string; size?: "sm" | "md" | "lg" }) {
  const sizeClasses = size === "sm" ? "h-6 w-6 text-[10px]" : size === "lg" ? "h-12 w-12 text-base" : "h-10 w-10 text-sm";
  return (
    <div
      className={`${sizeClasses} rounded-lg flex items-center justify-center font-bold text-white shadow-sm shrink-0`}
      style={{ backgroundColor: PROVIDER_COLORS[slug] || "#6B7280" }}
      aria-hidden
    >
      {PROVIDER_INITIALS[slug] || slug.charAt(0).toUpperCase()}
    </div>
  );
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window === "undefined" ? null : window.localStorage.getItem("mos_token");
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (body && typeof body === "object" && (body.message || body.error || body.hint)) || `HTTP ${response.status}`;
    throw new Error(String(message));
  }
  // Unwrap the { ok, data } envelope produced by the v1 helpers.
  if (body && typeof body === "object" && "data" in body) return (body as { data: T }).data;
  return body as T;
}

// ─── Main component ────────────────────────────────────────────────────────────

export function SocialAccountsView() {
  const [data, setData] = useState<ConnectionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<ProviderEntry | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const [resourceDialog, setResourceDialog] = useState<Connection | null>(null);
  const [resourceSelection, setResourceSelection] = useState<Set<string>>(new Set());
  const [connectionMethod] = useState<"oauth">("oauth");

  const pollRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const payload = await requestJson<ConnectionsResponse>("/api/v1/integrations/connections");
      setData(payload);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load connections.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [load]);

  const connectionsByProvider = useMemo(() => {
    const map = new Map<string, Connection>();
    for (const connection of data?.connections ?? []) map.set(connection.provider, connection);
    return map;
  }, [data?.connections]);

  const providers = data?.providers ?? [];

  const refreshUntilSettled = useCallback(
    (providerSlug: string, stateId: string) => {
      if (pollRef.current) window.clearInterval(pollRef.current);
      const started = Date.now();
      pollRef.current = window.setInterval(async () => {
        try {
          const payload = await requestJson<ConnectionsResponse>("/api/v1/integrations/connections");
          setData(payload);
          const connection = payload.connections.find((c) => c.provider === providerSlug);
          if (connection && connection.status !== "pending" && connection.status !== undefined) {
            if (pollRef.current) window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
        } catch {
          // Keep the last good snapshot; the caller surfaces the real error.
        }
        if (Date.now() - started > 120_000 && pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
          setPendingMessage(
            `Still waiting for ${providerSlug} to return an authorization for state ${stateId.slice(0, 6)}… Refresh the page to re-check.`,
          );
        }
      }, 3000);
    },
    [],
  );

  const startAuthorization = async (provider: ProviderEntry) => {
    // The popup must be opened inside the click gesture; awaiting the API first
    // is what browsers block.
    const popup = window.open("about:blank", `alo-oauth-${provider.slug}`, "popup,width=680,height=760");
    setPendingMessage(null);
    setBusy(`authorize:${provider.slug}`);
    try {
      const payload = await requestJson<{ authorization_url: string; state_id: string; expires_at: string }>(
        `/api/v1/integrations/${provider.slug}/authorize`,
        { method: "POST", body: "{}" },
      );
      if (!payload || typeof payload.authorization_url !== "string" || typeof payload.state_id !== "string") {
        throw new Error("The authorization endpoint did not return a provider URL.");
      }
      const stateId = payload.state_id;
      setPendingMessage(
        `Authorization opened for ${provider.label}. Sign in to the provider, choose the account, then return here. State expires ${new Date(payload.expires_at).toLocaleTimeString()}.`,
      );

      const expectedOrigin = window.location.origin;
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== expectedOrigin) return;
        if (event.source !== popup) return;
        if (!event.data || event.data.type !== "alo-oauth-complete") return;
        if (event.data?.state_id !== stateId) return;
        window.removeEventListener("message", onMessage);
        popup?.close();
        const outcome = event.data.status === "cancelled" ? "Authorization was cancelled." : "Authorization returned.";
        toast.message(outcome, {
          description: "The provider still has to confirm the account, permissions, and resource before this is active.",
        });
        setPendingMessage(
          `${outcome} Next: run “Discover resources”, select the page/channel, then “Verify connection”.`,
        );
        setBusy(null);
        void load();
      };
      window.addEventListener("message", onMessage);

      if (popup) {
        popup.location.href = payload.authorization_url;
        refreshUntilSettled(provider.slug, stateId);
        const closePoll = window.setInterval(() => {
          if (!popup.closed) return;
          window.clearInterval(closePoll);
          window.removeEventListener("message", onMessage);
          setBusy(null);
          void load();
        }, 700);
      } else {
        // Popups are blocked. Do NOT leave the dashboard: the error branches of
        // the callback redirect to /dashboard?view=integrations, which would
        // strand the operator in a different view with no way back to the
        // connection they were setting up. Navigate this tab to the provider and
        // tell the user what to expect on return.
        setPendingMessage(
          `Your browser blocked the sign-in window, so ${provider.label} will open in this tab. After you authorize, the dashboard will re-check automatically.`,
        );
        toast.message("Opening the provider in this tab", {
          description: "Popup was blocked. Your connection will be re-checked when you come back.",
        });
        window.location.assign(payload.authorization_url);
      }
    } catch (error) {
      popup?.close();
      toast.error(error instanceof Error ? error.message : "Could not start provider authorization.");
      setPendingMessage(error instanceof Error ? error.message : "Could not start provider authorization.");
      setBusy(null);
    }
  };

  const runAction = async (
    label: string,
    path: string,
    connection: Connection,
    body?: unknown,
  ): Promise<unknown | null> => {
    setBusy(`${label}:${connection.connection_id}`);
    try {
      const result = await requestJson<unknown>(path, {
        method: "POST",
        body: body === undefined ? "{}" : JSON.stringify(body),
      });
      await load();
      return result;
    } catch (error) {
      toast.error(`${label} failed`, {
        description: error instanceof Error ? error.message : "Unexpected error.",
      });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const handleDiscover = async (connection: Connection) => {
    const result = await runAction(
      "Discovery",
      `/api/v1/integrations/${connection.provider}/connections/${connection.connection_id}/discover`,
      connection,
    );
    if (result) {
      const count = Object.values(result as Record<string, unknown>).reduce<number>(
        (total, value) => total + (Array.isArray(value) ? value.length : 0),
        0,
      );
      toast.success("Discovery finished", {
        description: count > 0 ? `${count} resource(s) found. Select what to connect.` : "The provider returned no resources.",
      });
    }
  };

  const handleVerify = async (connection: Connection) => {
    const result = (await runAction(
      "Verification",
      `/api/v1/integrations/${connection.provider}/connections/${connection.connection_id}/validate`,
      connection,
    )) as { connection_status?: string; verified?: boolean; missing_scopes?: string[]; blockers?: string[] } | null;
    if (!result) return;
    if (result.verified) {
      toast.success("Connection verified by the provider");
    } else {
      toast.warning("Not verified yet", {
        description:
          result.blockers?.map((b) => BLOCKER_COPY[b] ?? b).join(" ") ||
          `Provider status: ${result.connection_status ?? "unknown"}`,
      });
    }
  };

  const handleRefresh = async (connection: Connection) => {
    const result = (await runAction(
      "Refresh",
      `/api/v1/integrations/${connection.provider}/connections/${connection.connection_id}/refresh`,
      connection,
    )) as { refreshed?: boolean; detail?: string } | null;
    if (!result) return;
    if (result.refreshed) toast.success("Access token refreshed");
    else toast.error("Refresh did not succeed", { description: result.detail });
  };

  const handleRevoke = async (connection: Connection) => {
    const result = (await runAction(
      "Disconnect",
      `/api/v1/integrations/${connection.provider}/connections/${connection.connection_id}/revoke`,
      connection,
    )) as { providerNotified?: boolean } | null;
    if (result) {
      toast.success("Connection revoked", {
        description: result.providerNotified
          ? "The provider was notified and stored tokens were deleted."
          : "Stored tokens were deleted locally. Revoke the app access at the provider too if you need it.",
      });
    }
  };

  const openResourceDialog = (connection: Connection) => {
    setResourceDialog(connection);
    setResourceSelection(new Set(connection.resources.filter((r) => r.selected).map((r) => `${r.type}:${r.resource_id}`)));
  };

  const saveResourceSelection = async () => {
    if (!resourceDialog) return;
    const connection = resourceDialog;
    const result = await runAction(
      "Save selection",
      `/api/v1/integrations/${connection.provider}/connections/${connection.connection_id}/resources`,
      connection,
      { resource_ids: Array.from(resourceSelection) },
    );
    if (result) {
      setResourceDialog(null);
      toast.success("Resource selection saved", {
        description: "Run “Verify connection” to confirm the provider accepts it.",
      });
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-44 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Globe className="h-6 w-6 text-orange-500" />
            Social Accounts
          </h1>
          <p className="text-muted-foreground mt-1">
            Provider OAuth connections. A platform is only marked verified after the provider confirms the account,
            the permissions, and the selected page/channel.
          </p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      <div className="rounded-xl border border-blue-200 dark:border-blue-800/40 bg-blue-50/60 dark:bg-blue-950/30 p-4 flex items-start gap-3">
        <Lock className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
        <p className="text-sm text-blue-800 dark:text-blue-200">
          <span className="font-semibold">Tokens never reach the browser.</span> Authorization codes are exchanged
          server-to-server and stored with AES-256-GCM. This screen only ever receives masked credential hints and the
          scopes the provider confirmed.
        </p>
      </div>

      {loadError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive flex items-start gap-2">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-medium">Could not load connection state</p>
            <p className="mt-1">{loadError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {providers.map((provider) => {
          const connection = connectionsByProvider.get(provider.slug) ?? null;
          const presentation = statusPresentation(connection, provider);
          const working = busy?.endsWith(`:${provider.slug}`) || busy?.endsWith(`:${connection?.connection_id}`);
          return (
            <Card key={provider.slug} className="border shadow-sm overflow-hidden">
              <div className="h-1" style={{ backgroundColor: PROVIDER_COLORS[provider.slug] || "#6B7280" }} />
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProviderIcon slug={provider.slug} />
                    <div className="min-w-0">
                      <CardTitle className="text-sm truncate">{provider.label}</CardTitle>
                      <CardDescription className="text-xs truncate">
                        {connection?.auth_method === "oauth" ? "OAuth 2.0" : provider.authMethod}
                      </CardDescription>
                    </div>
                  </div>
                  <Badge variant="secondary" className={`shrink-0 ${TONE_CLASSES[presentation.tone]}`}>
                    {presentation.tone === "verified" ? (
                      <ShieldCheck className="h-3 w-3 mr-1" />
                    ) : (
                      <CircleDot className="h-3 w-3 mr-1" />
                    )}
                    {presentation.label}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-muted-foreground">{presentation.detail}</p>

                {connection && connection.granted_scopes.length > 0 && (
                  <div>
                    <p className="font-medium text-foreground">Confirmed permissions</p>
                    <p className="text-muted-foreground break-words">{connection.granted_scopes.join(", ")}</p>
                  </div>
                )}
                {connection && connection.missing_core_scopes.length > 0 && (
                  <div className="rounded-md bg-amber-50 dark:bg-amber-950/30 p-2">
                    <p className="font-medium text-amber-800 dark:text-amber-300">Missing required permissions</p>
                    <p className="text-amber-700 dark:text-amber-400 break-words">
                      {connection.missing_core_scopes.join(", ")}
                    </p>
                  </div>
                )}
                {connection && (
                  <div className="grid grid-cols-2 gap-1 text-muted-foreground">
                    <span>Resources selected</span>
                    <span className="text-right text-foreground">{connection.selected_resource_count}</span>
                    <span>Token expires</span>
                    <span className="text-right text-foreground">
                      {connection.token_expires_at ? new Date(connection.token_expires_at).toLocaleString() : "—"}
                    </span>
                    <span>Last validated</span>
                    <span className="text-right text-foreground">
                      {connection.last_validated_at ? new Date(connection.last_validated_at).toLocaleString() : "Never"}
                    </span>
                    <span>Refresh supported</span>
                    <span className="text-right text-foreground">{connection.refresh_supported ? "Yes" : "No"}</span>
                  </div>
                )}

                <Separator />

                <div className="flex flex-wrap gap-2">
                  {!provider.configured ? (
                    <Badge variant="secondary" className="bg-muted text-muted-foreground">
                      <KeyRound className="h-3 w-3 mr-1" />
                      Credentials missing
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      className="h-7 gap-1 bg-orange-600 hover:bg-orange-700 text-white"
                      disabled={working}
                      onClick={() => {
                        setSelectedProvider(provider);
                        setDialogOpen(true);
                        void startAuthorization(provider);
                      }}
                    >
                      {working ? <Loader2 className="h-3 w-3 animate-spin" /> : <KeyRound className="h-3 w-3" />}
                      {connection ? "Reconnect" : "Connect"}
                    </Button>
                  )}

                  {connection && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1"
                        disabled={busy !== null}
                        onClick={() => void handleDiscover(connection)}
                      >
                        <ListChecks className="h-3 w-3" />
                        Discover resources
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1"
                        disabled={busy !== null || connection.resources.length === 0}
                        onClick={() => openResourceDialog(connection)}
                      >
                        <Check className="h-3 w-3" />
                        Select
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1"
                        disabled={busy !== null}
                        onClick={() => void handleVerify(connection)}
                      >
                        <Shield className="h-3 w-3" />
                        Verify
                      </Button>
                      {connection.refresh_supported && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1"
                          disabled={busy !== null}
                          onClick={() => void handleRefresh(connection)}
                        >
                          <RefreshCw className="h-3 w-3" />
                          Refresh token
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 text-destructive hover:text-destructive"
                        disabled={busy !== null}
                        onClick={() => void handleRevoke(connection)}
                      >
                        <Unplug className="h-3 w-3" />
                        Disconnect
                      </Button>
                    </>
                  )}
                </div>

                <a
                  href={provider.docsUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                >
                  <ExternalLink className="h-3 w-3" />
                  Provider setup docs
                </a>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Authorization guidance dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && setDialogOpen(false)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Connecting {selectedProvider?.label ?? "provider"}</DialogTitle>
            <DialogDescription>
              Method: {connectionMethod === "oauth" ? "OAuth 2.0 authorization code (PKCE where supported)" : "OAuth"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="flex items-start gap-2">
              <Check className="h-4 w-4 text-emerald-600 mt-0.5" /> A provider-hosted popup opens in this click. Sign in
              there — this dashboard never sees the password.
            </p>
            <p className="flex items-start gap-2">
              <Check className="h-4 w-4 text-emerald-600 mt-0.5" /> The authorization code is exchanged server-side;
              tokens are encrypted and never returned here.
            </p>
            <p className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5" /> Consent alone is not a connection. Discover
              the resources, select one, then verify before this account is used for publishing.
            </p>
            {pendingMessage && (
              <p className="rounded-md bg-muted p-3 text-muted-foreground">{pendingMessage}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Close
            </Button>
            {selectedProvider?.configured && (
              <Button
                className="bg-orange-600 hover:bg-orange-700 text-white gap-1"
                disabled={busy !== null}
                onClick={() => selectedProvider && void startAuthorization(selectedProvider)}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                Reopen authorization
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resource selection dialog */}
      <Dialog open={resourceDialog !== null} onOpenChange={(open) => !open && setResourceDialog(null)}>
        <DialogContent className="sm:max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Select resources to connect</DialogTitle>
            <DialogDescription>
              Only resources the provider returned for this account are listed. Nothing is selected automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {(resourceDialog?.resources ?? []).map((resource) => {
              const key = `${resource.type}:${resource.resource_id}`;
              const checked = resourceSelection.has(key);
              return (
                <label
                  key={resource.id}
                  className="flex items-start gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/40"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={checked}
                    onChange={(event) => {
                      setResourceSelection((previous) => {
                        const next = new Set(previous);
                        if (event.target.checked) next.add(key);
                        else next.delete(key);
                        return next;
                      });
                    }}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{resource.name || resource.resource_id}</p>
                    <p className="text-xs text-muted-foreground">
                      {resource.type} · {resource.resource_id}
                      {resource.permission ? ` · ${resource.permission}` : ""}
                    </p>
                  </div>
                </label>
              );
            })}
            {(resourceDialog?.resources ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <XIcon className="h-4 w-4" />
                No resources discovered yet. Run discovery first.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResourceDialog(null)}>
              Cancel
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={busy !== null}
              onClick={() => void saveResourceSelection()}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Save selection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default SocialAccountsView;
