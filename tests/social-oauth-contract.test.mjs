import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("OAuth authorize: provider-specific client param, PKCE, HTTPS callback gate", () => {
  const src = read("src/app/api/v1/integrations/[provider]/authorize/route.ts");
  const urlSrc = read("src/lib/oauth-authorization-url.ts");
  // TikTok names its client credential client_key; everyone else client_id.
  // The rule lives in the pure builder so it can be executed in tests.
  assert.ok(urlSrc.includes("provider.slug === 'tiktok' ? 'client_key' : 'client_id'"));
  assert.ok(urlSrc.includes("code_challenge_method"));
  assert.ok(src.includes("buildAuthorizationUrl"));
  assert.ok(src.includes("protocol !== 'https:'"));
  // A new authorization must not inherit scopes/resources from a previous one.
  assert.ok(src.includes("grantedScopes: '[]', selectedResources: '[]'"));
  assert.ok(src.includes("generateStateToken"));
});

test("OAuth callback: only provider-confirmed scopes are recorded, never requested ones", () => {
  const src = read("src/app/api/v1/integrations/[provider]/callback/route.ts");
  assert.ok(src.includes("verifyProviderGrant"), "must ask the provider what was actually granted");
  assert.ok(src.includes("verification.scopes ?? []"), "absent introspection must yield no scopes");
  assert.ok(src.includes("const nextStatus = 'action_required'"), "exchange alone is not a connection");
  assert.ok(!/grantedScopes\s*=\s*provider\.scopes/.test(src), "requested scopes are not granted scopes");
  // Cancellation is state-correlated and does not consume another user's state.
  assert.ok(src.includes("status: 'cancelled'") || src.includes("'cancelled'"));
  assert.ok(src.includes("consumed: false, expiresAt: { gt: new Date() }"));
});

test("OAuth callback: state is claimed before the provider call and scoped to its provider", () => {
  const src = read("src/app/api/v1/integrations/[provider]/callback/route.ts");
  const claimIdx = src.indexOf("const claimed = await db.oAuthState.updateMany");
  const tokenIdx = src.indexOf("tokenRes = await fetch(tokenUrl");
  assert.ok(claimIdx > 0 && tokenIdx > claimIdx, "state must be consumed before the token exchange");
  assert.ok(src.includes("oauthState.provider !== providerSlug"));
  assert.ok(src.includes("encryptSecret(accessToken)"));
  assert.ok(!/maskedValue:\s*accessToken/.test(src), "never store a plaintext token");
});

test("refresh rotates tokens with provider-specific client auth and never promotes an unverified connection", () => {
  const src = read("src/lib/oauth-lifecycle.ts");
  const providersSrc = read("src/lib/providers.ts");
  // Client authentication is driven by the registry, not a hard-coded slug list:
  // Pinterest/X require HTTP Basic and reject a body client_secret.
  assert.ok(src.includes("provider.usesBasicAuthForToken"), "must honour the registry's Basic-auth flag");
  assert.ok(src.includes('provider.slug === "tiktok"'), "TikTok still names the pair client_key");
  assert.ok(
    /usesBasicAuthForToken:\s*true/.test(providersSrc),
    "at least one provider must declare Basic auth",
  );
  // Threads cannot refresh with grant_type=refresh_token.
  assert.ok(src.includes('provider.refreshKind === "threads_long_lived"'));
  assert.ok(src.includes("th_refresh_token"));
  assert.ok(src.includes('integration.status === "connected" ? "connected" : "action_required"'));
  assert.ok(src.includes("encryptSecret(parsed.access_token)"));
});

test("validate requires provider confirmation AND a selected resource before claiming connected", () => {
  const src = read("src/app/api/v1/integrations/[provider]/connections/[connectionId]/validate/route.ts");
  assert.ok(src.includes("missingCoreScopes"));
  assert.ok(src.includes("if (connectionStatus === 'connected' && selectionBlockers.length > 0)"));
  assert.ok(src.includes("connectionStatus = 'action_required'"));
});

test("connection ledger reports verified only from stored provider facts", () => {
  const src = read("src/app/api/v1/integrations/connections/route.ts");
  assert.ok(src.includes("companyId: ctx.companyId"), "must be tenant scoped");
  assert.ok(src.includes("missing.length === 0"));
  assert.ok(src.includes("selectedResources.length > 0"));
  assert.ok(src.includes("maskedValue"), "only masked hints leave the server");
  assert.ok(!/access_token['"]\s*:/.test(src), "no raw access_token field in the response");
});

test("legacy social route cannot write a simulated connection", () => {
  const src = read("src/app/api/social/route.ts");
  assert.ok(src.includes("legacy_social_flow_disabled"));
  assert.ok(!src.includes("socialConnection.create("));
  assert.ok(!src.includes("socialConnection.update("));
  // Connectivity is read from the tenant-scoped Integration table, not inferred
  // from a credential-less metadata row.
  assert.ok(src.includes("companyId: payload.companyId"));
  assert.ok(src.includes("provider_verified: integration?.status === \"connected\""));
});

test("integrations view cannot declare a tool connected without a provider test", () => {
  const route = read("src/app/api/tools/[id]/route.ts");
  assert.ok(route.includes("status_not_client_settable"), "PATCH must reject client-set status");
  assert.ok(route.includes("runToolConnectionTest"), "a real probe must decide the state");
  assert.ok(route.includes("encryptSecret(value)"));

  const post = read("src/app/api/tools/route.ts");
  assert.ok(post.includes("credentials_submitted"));
  assert.ok(!/create:\s*\{[^}]*status:\s*'active'/.test(post), "POST must not claim active");

  const view = read("src/components/views/integrations-view.tsx");
  assert.ok(view.includes("credentials_submitted"));
  assert.ok(view.includes("action: 'test'"));
  assert.ok(!/catch \{\s*\/\/ silent\s*\}/.test(view), "failures must be surfaced, not swallowed");

  const probe = read("src/lib/tool-connection-test.ts");
  assert.ok(probe.includes("cannot be confirmed"), "tools without a probe fail closed");
  assert.ok(probe.includes("requestProviderJson"), "probes must go through the SSRF-guarded helper");
});

test("legacy social-accounts endpoint refuses unverified user-supplied tokens", () => {
  const src = read("src/app/api/social-accounts/route.ts");
  assert.ok(src.includes("oauth_required"));
  assert.ok(src.includes("status: 410"));
  assert.ok(!src.includes("db.socialAccount.create"));
  assert.ok(!src.includes("accessToken: account.accessToken"));
});

test("Social Accounts opens the popup synchronously, correlates state, and never collects tokens", () => {
  const src = read("src/components/views/social-accounts-view.tsx");
  const openIdx = src.indexOf('window.open("about:blank"');
  const fetchIdx = src.indexOf("/authorize`");
  assert.ok(openIdx > 0, "popup must be opened inside the click gesture");
  assert.ok(fetchIdx > openIdx, "authorize request must come after the popup opens");
  assert.ok(src.includes("event.data?.state_id !== stateId"), "completion must match the issued state");
  assert.ok(src.includes("event.origin !== expectedOrigin"), "postMessage origin must be validated");
  assert.ok(src.includes("/api/v1/integrations/connections"), "must read the canonical ledger");
  assert.ok(src.includes("/discover`") && src.includes("/resources`") && src.includes("/validate`"));
  assert.ok(!/type="password"/.test(src), "no credential entry on this screen");
  assert.ok(!src.includes("setConnectSuccess"), "no local success state standing in for verification");
});

test("unconfigured publisher records local schedule without invoking simulated provider", () => {
  const src = read("src/app/api/v1/social/publish/route.ts");
  // The transport decision now happens BEFORE the lease: Postiz (fan-out) or a
  // native single-platform adapter. Whatever the shape, the no-transport branch
  // must persist a LOCAL schedule and must not claim publication or call a provider.
  const start = src.indexOf("const platforms: string[]");
  const end = src.indexOf("const claimed =");
  assert.ok(start > 0 && end > start, "the transport decision block must precede the lease");
  const branch = src.slice(start, end);
  assert.ok(branch.includes("scheduled_local"), "local schedule status");
  assert.ok(branch.includes("published: false"), "must not claim publication");
  assert.ok(!branch.includes("publishPost("), "must not call the provider transport");
  assert.ok(!branch.includes("publishNatively("), "must not call the native transport");
  assert.ok(branch.includes("hasNativeAdapter"), "native dispatch must be gated on adapter existence");
});

test("callback and authorize classify a datastore outage instead of a bare 500", () => {
  const callback = read("src/app/api/v1/integrations/[provider]/callback/route.ts");
  assert.ok(callback.includes("datastore_unavailable"));
  assert.ok(callback.includes("isEngineOrConnectionError"));
  assert.ok(callback.includes("No connection state was changed"));

  const authorize = read("src/app/api/v1/integrations/[provider]/authorize/route.ts");
  assert.ok(authorize.includes("datastore_unavailable"));
  assert.ok(authorize.includes("could not be stored"), "must not hand out a URL for an unpersisted state");
});

test("publishing never reports provider activity when Postiz is absent", () => {
  const cron = read("src/app/api/cron/social-publish/route.ts");
  const branch = cron.slice(cron.indexOf("if (!isPostizConfigured())"), cron.indexOf("const now = new Date();"));
  assert.ok(branch.includes("publishedExternally: false"));
  // The only mention of "simulated" left is the comment explaining the removal.
  const code = branch.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  assert.ok(!/simulated/.test(code), "configuration absence must not read as a simulated post");

  const admin = read("src/app/api/v1/admin/social-providers/route.ts");
  assert.ok(admin.includes("configured_unverified"));
  assert.ok(!admin.includes("'live' : 'simulation'"));
});
