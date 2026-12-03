/**
 * Provider OAuth protocol conformance.
 *
 * These assertions exist because a single generic OAuth implementation silently
 * "works" against one provider and fails against the next, and the failure looks
 * like a configuration problem (an unauthorized-scope error at consent) rather
 * than a code defect. Each test pins a documented, provider-specific fact:
 *
 *   - TikTok  : comma-delimited `scope`, credential named `client_key`
 *   - Pinterest: comma-delimited `scope`, HTTP Basic client auth
 *   - LinkedIn: `rw_organization_admin` grants the ACL read used for discovery;
 *               `w_organization_social` is the page-publish permission
 *   - X       : PKCE is mandatory; confidential clients authenticate with Basic
 *   - Threads : its own app credentials, comma-delimited scopes, 1h token must be
 *               exchanged for a 60-day long-lived token, refresh is a GET
 *   - Telegram: no OAuth at all (bot token), so it must never offer a Connect flow
 *
 * The registry is imported directly so the values are executed, not grepped.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const { PROVIDERS, getProvider } = await import("../src/lib/providers.ts");

test("every provider declares a scope delimiter", () => {
  for (const provider of Object.values(PROVIDERS)) {
    assert.ok(
      provider.scopeDelimiter === " " || provider.scopeDelimiter === ",",
      `${provider.slug} must declare scopeDelimiter`,
    );
  }
});

test("TikTok and Pinterest use comma-delimited scopes; Google/Meta/LinkedIn/X use spaces", () => {
  // RFC 6749 §3.3 is space-delimited, but TikTok and Pinterest document commas.
  assert.equal(getProvider("tiktok").scopeDelimiter, ",");
  assert.equal(getProvider("pinterest").scopeDelimiter, ",");
  assert.equal(getProvider("threads").scopeDelimiter, ",");
  for (const slug of ["google", "youtube", "meta", "linkedin", "x"]) {
    assert.equal(getProvider(slug).scopeDelimiter, " ", `${slug} must use RFC 6749 spaces`);
  }
});

test("the authorize route joins scopes with the registry delimiter, not a literal space", () => {
  const src = read("src/lib/oauth-authorization-url.ts");
  const routeSrc = read("src/app/api/v1/integrations/[provider]/authorize/route.ts");
  assert.ok(
    src.includes("scopes.join(provider.scopeDelimiter)"),
    "a hard-coded join(' ') breaks TikTok and Pinterest consent",
  );
  assert.ok(!/scopes\.join\(['"] ['"]\)/.test(src), "no hard-coded space join may remain");
  assert.ok(routeSrc.includes("buildAuthorizationUrl"), "the route must use the tested builder");
});

test("Pinterest and X authenticate the token endpoint with HTTP Basic", () => {
  assert.equal(getProvider("pinterest").usesBasicAuthForToken, true);
  assert.equal(getProvider("x").usesBasicAuthForToken, true);
  // Google/Meta/LinkedIn/TikTok do not.
  for (const slug of ["google", "meta", "linkedin", "tiktok"]) {
    assert.notEqual(getProvider(slug).usesBasicAuthForToken, true, `${slug} uses form credentials`);
  }
});

test("the callback honours the registry instead of a hard-coded Basic-auth slug list", () => {
  const src = read("src/app/api/v1/integrations/[provider]/callback/route.ts");
  assert.ok(src.includes("provider.usesBasicAuthForToken"));
  assert.ok(src.includes("provider.longLivedToken"), "Threads token upgrade must be wired");
  assert.ok(src.includes("th_exchange_token") || src.includes("provider.longLivedToken.grantType"));
});

test("X requires PKCE", () => {
  const x = getProvider("x");
  assert.equal(x.supportsPkce, true);
  assert.equal(x.pkceRequired, true);
});

test("LinkedIn requests the ACL permission its discovery call requires", () => {
  const linkedin = getProvider("linkedin");
  // organizationalEntityAcls (q=roleAssignee) needs rw_organization_admin.
  assert.ok(
    linkedin.scopes.includes("rw_organization_admin"),
    "discovery uses organizationalEntityAcls, which is gated by rw_organization_admin",
  );
  assert.ok(linkedin.scopes.includes("w_organization_social"), "page publishing permission");
  assert.ok(linkedin.scopes.includes("w_member_social"), "member posting permission");
  // Retired legacy scopes must not be requested — they fail the whole consent.
  for (const retired of ["r_liteprofile", "r_emailaddress"]) {
    assert.ok(!linkedin.scopes.includes(retired), `${retired} is retired and must not be requested`);
  }
});

test("Pinterest requests the scopes Create Pin actually enforces", () => {
  const pinterest = getProvider("pinterest");
  for (const required of ["boards:read", "pins:read", "pins:write"]) {
    assert.ok(pinterest.scopes.includes(required), `Create Pin requires ${required}`);
  }
});

test("Threads is a standalone OAuth provider with its own credentials", () => {
  const threads = getProvider("threads");
  assert.ok(threads, "Threads must exist in the registry");
  assert.equal(threads.authMethod, "oauth");
  assert.equal(threads.authorizeUrl, "https://threads.net/oauth/authorize");
  assert.equal(threads.tokenUrl, "https://graph.threads.net/oauth/access_token");
  // A Threads app has its own id/secret; reusing META_APP_ID fails at consent.
  assert.equal(threads.clientIdEnv, "THREADS_APP_ID");
  assert.equal(threads.clientSecretEnv, "THREADS_APP_SECRET");
  assert.ok(threads.scopes.includes("threads_basic"));
  assert.ok(threads.scopes.includes("threads_content_publish"));
  // The 1-hour token must be upgraded, and refresh is not grant_type=refresh_token.
  assert.equal(threads.longLivedToken?.grantType, "th_exchange_token");
  assert.equal(threads.refreshKind, "threads_long_lived");
});

test("Telegram is manual (bot token), never an OAuth button", () => {
  const telegram = getProvider("telegram");
  assert.ok(telegram, "Telegram must exist in the registry");
  assert.equal(telegram.authMethod, "manual");
  assert.equal(telegram.authorizeUrl, undefined, "Telegram has no OAuth authorize endpoint");
  assert.ok(
    telegram.manualFields?.some((f) => f.name === "bot_token" && f.secret === true),
    "the bot token must be a secret field",
  );
});

test("the connection ledger hides manual providers from the OAuth Connect UI", () => {
  const src = read("src/app/api/v1/integrations/connections/route.ts");
  assert.ok(
    /filter\(\(p\) => p\.authMethod !== ['"]manual['"]\)/.test(src),
    "manual providers must not render a Connect/OAuth button",
  );
});

test("core scopes exist for every OAuth social provider in the registry", () => {
  const src = read("src/lib/social/scope-verification.ts");
  for (const slug of ["meta", "linkedin", "x", "tiktok", "pinterest", "threads", "youtube"]) {
    assert.ok(
      new RegExp(`^\\s*${slug}:\\s*\\[`, "m").test(src),
      `${slug} must declare CORE_CONNECTION_SCOPES so missing permissions are detectable`,
    );
  }
});

test("discovery implements the Threads and Telegram discoverers it advertises", () => {
  const src = read(
    "src/app/api/v1/integrations/[provider]/connections/[connectionId]/discover/route.ts",
  );
  assert.ok(src.includes("case 'threads_account'"), "threads_account discoverer must be dispatched");
  assert.ok(src.includes("case 'telegram_bot'"), "telegram_bot discoverer must be dispatched");
  assert.ok(src.includes("graph.threads.net"), "Threads uses its own Graph host");
  assert.ok(src.includes("api.telegram.org"), "Telegram uses the Bot API");
});
