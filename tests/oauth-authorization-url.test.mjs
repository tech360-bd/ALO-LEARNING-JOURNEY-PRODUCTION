/**
 * Executed tests for the authorization-URL builder and scope parsing.
 *
 * These call the real functions and assert on the produced URL, rather than
 * grepping source. A mocked provider is not a substitute for a live provider,
 * but the request *shape* is deterministic and is exactly where the previous
 * implementation was wrong (space-joined scopes sent to TikTok/Pinterest,
 * and Basic-auth providers receiving a body client_secret).
 */
import test from "node:test";
import assert from "node:assert/strict";

const { buildAuthorizationUrl, AuthorizationUrlError, parseGrantedScopes, hasAllScopes } =
  await import("../src/lib/oauth-authorization-url.ts");
const { getProvider } = await import("../src/lib/providers.ts");

const REDIRECT = "https://learn.example.com/api/v1/integrations/x/callback";
const STATE = "state-token-abc";
const CHALLENGE = "challenge-abc";

function build(slug, overrides = {}) {
  const provider = getProvider(slug);
  return new URL(
    buildAuthorizationUrl({
      provider,
      clientId: "client-123",
      redirectUri: REDIRECT,
      state: STATE,
      codeChallenge: CHALLENGE,
      ...overrides,
    }),
  );
}

test("Google: offline consent, space-joined scopes, PKCE S256, client_id", () => {
  const url = build("google");
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("state"), STATE);
  assert.equal(url.searchParams.get("redirect_uri"), REDIRECT);
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent");
  assert.equal(url.searchParams.get("include_granted_scopes"), "true");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), CHALLENGE);
  // Space-joined per RFC 6749.
  assert.ok(url.searchParams.get("scope").includes(" "));
});

test("TikTok: client_key (not client_id) and comma-joined scope", () => {
  const url = build("tiktok");
  assert.equal(url.origin + url.pathname, "https://www.tiktok.com/v2/auth/authorize/");
  assert.equal(url.searchParams.get("client_key"), "client-123");
  assert.equal(url.searchParams.get("client_id"), null, "TikTok must not receive client_id");
  const scope = url.searchParams.get("scope");
  assert.equal(scope, "user.info.basic,video.list,video.upload,video.publish");
  assert.ok(!scope.includes(" "), "TikTok rejects space-delimited scopes");
});

test("Pinterest: comma-joined scope, no offline consent, PKCE challenge present", () => {
  const url = build("pinterest");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  const scope = url.searchParams.get("scope");
  assert.equal(scope, "user_accounts:read,boards:read,pins:read,pins:write");
  assert.ok(!scope.includes(" "), "Pinterest documents commas");
  assert.equal(url.searchParams.get("access_type"), null, "that is a Google parameter");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
});

test("Meta: no PKCE parameters are attached (Meta does not implement RFC 7636)", () => {
  const url = build("meta", { codeChallenge: undefined });
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(url.searchParams.get("code_challenge"), null);
  assert.equal(url.searchParams.get("code_challenge_method"), null);
  assert.ok(url.searchParams.get("scope").split(" ").includes("pages_manage_posts"));
});

test("X: mandates PKCE — omitting the challenge fails instead of sending a bad URL", () => {
  const provider = getProvider("x");
  assert.throws(
    () =>
      buildAuthorizationUrl({
        provider,
        clientId: "client-123",
        redirectUri: REDIRECT,
        state: STATE,
        // no codeChallenge
      }),
    (err) => err instanceof AuthorizationUrlError && err.code === "pkce_challenge_missing",
  );
});

test("Threads: its own authorize host and comma-joined threads_* scopes", () => {
  const url = build("threads", { codeChallenge: undefined });
  assert.equal(url.origin + url.pathname, "https://threads.net/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  const scope = url.searchParams.get("scope");
  assert.ok(scope.startsWith("threads_basic,"));
  assert.ok(scope.includes("threads_content_publish"));
  assert.equal(url.searchParams.get("body"), null);
});

test("LinkedIn: space-joined scopes and no retired legacy scopes", () => {
  const url = build("linkedin");
  const scope = url.searchParams.get("scope");
  assert.ok(scope.includes(" "));
  assert.ok(scope.includes("rw_organization_admin"));
  assert.ok(scope.includes("w_organization_social"));
  assert.ok(!scope.includes("r_liteprofile"));
  assert.ok(!scope.includes("r_emailaddress"));
});

test("a provider with no authorize endpoint is refused, not silently emitted", () => {
  const telegram = getProvider("telegram");
  assert.throws(
    () =>
      buildAuthorizationUrl({
        provider: telegram,
        clientId: "x",
        redirectUri: REDIRECT,
        state: STATE,
      }),
    (err) => err instanceof AuthorizationUrlError && err.code === "no_authorize_endpoint",
  );
});

test("parseGrantedScopes: comma and space separated, null when absent", () => {
  assert.deepEqual(parseGrantedScopes("a,b,c"), ["a", "b", "c"]);
  assert.deepEqual(parseGrantedScopes("a b c"), ["a", "b", "c"]);
  assert.deepEqual(parseGrantedScopes("boards:read,pins:read"), ["boards:read", "pins:read"]);
  // An absent or empty scope field is "unknown", never "none granted".
  assert.equal(parseGrantedScopes(undefined), null);
  assert.equal(parseGrantedScopes(""), null);
  assert.equal(parseGrantedScopes("   "), null);
  assert.equal(parseGrantedScopes(42), null);
});

test("hasAllScopes is false when the granted set is unknown", () => {
  assert.equal(hasAllScopes(["a", "b"], ["a"]), true);
  assert.equal(hasAllScopes(["a"], ["a", "b"]), false);
  assert.equal(hasAllScopes(null, ["a"]), false, "unknown scopes must never satisfy a requirement");
  assert.equal(hasAllScopes(null, []), true);
});

test("the same state and redirect are echoed in every provider URL", () => {
  for (const slug of ["google", "meta", "linkedin", "x", "tiktok", "pinterest", "threads"]) {
    const url = build(slug);
    assert.equal(url.searchParams.get("state"), STATE, `${slug} state`);
    assert.equal(url.searchParams.get("redirect_uri"), REDIRECT, `${slug} redirect`);
    assert.equal(url.searchParams.get("response_type"), "code", `${slug} response_type`);
  }
});
