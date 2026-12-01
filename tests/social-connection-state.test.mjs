/**
 * Deterministic tests for the connection-state rules.
 *
 * These are pure-logic tests over the modules that decide whether the dashboard
 * may say "connected". They use no network and no provider: a mocked-provider
 * test is NOT evidence that a real account works, and the reports say so.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  CORE_CONNECTION_SCOPES,
  coreScopesFor,
  missingCoreScopes,
  verifyProviderGrant,
} from "../src/lib/social/scope-verification.ts";
import { selectProbe } from "../src/lib/tool-connection-test.ts";

test("a provider that granted only some permissions is reported as missing the rest", () => {
  // Meta granted page listing but NOT publishing.
  const granted = ["pages_show_list", "pages_read_engagement"];
  assert.deepEqual(missingCoreScopes("meta", granted), ["pages_manage_posts"]);
  // Everything granted → nothing missing.
  assert.deepEqual(missingCoreScopes("meta", CORE_CONNECTION_SCOPES.meta), []);
});

test("no confirmed scopes means every core permission is missing, not assumed granted", () => {
  for (const provider of Object.keys(CORE_CONNECTION_SCOPES)) {
    assert.deepEqual(
      missingCoreScopes(provider, []),
      CORE_CONNECTION_SCOPES[provider],
      `${provider}: an empty granted list must not satisfy any requirement`,
    );
  }
});

test("an unknown provider has no core scope list rather than an optimistic one", () => {
  assert.deepEqual(coreScopesFor("not-a-provider"), []);
  // Unknown providers therefore cannot produce a false "missing scopes" pass —
  // the connection ledger still refuses to mark them verified without scopes.
  assert.deepEqual(missingCoreScopes("not-a-provider", []), []);
});

test("scope parsing never invents scopes when the token response omits the field", async () => {
  // An unknown provider makes verifyProviderGrant return without network access.
  const noScope = await verifyProviderGrant({ provider: "not-a-provider", accessToken: "x", tokenScope: undefined });
  assert.equal(noScope.scopes, null);
  assert.equal(noScope.source, "unavailable");

  // A provider that does echo `scope` is read from the token response. (Slack
  // is not in this registry, so no network call is attempted; the generic
  // branch is what the token_response path is.)
  const echoed = await verifyProviderGrant({
    provider: "slack-not-in-registry",
    accessToken: "x",
    tokenScope: "read,write",
  });
  assert.deepEqual(echoed.scopes, null, "an unknown provider cannot confirm anything");

  // Scope splitting itself must not invent entries.
  const { verifyProviderGrant: verify } = await import("../src/lib/social/scope-verification.ts");
  const google = await verify({ provider: "google", accessToken: "not-a-real-token", tokenScope: "a b" });
  // No network in tests: tokeninfo fails, so the token-response scopes are the
  // fallback and are labelled as such rather than as provider-confirmed.
  assert.equal(google.source === "provider_introspection", false);
  assert.deepEqual(google.scopes, ["a", "b"]);
});

test("an empty or malformed scope string is not treated as confirmation", async () => {
  for (const tokenScope of ["", "   ", 42, null]) {
    const result = await verifyProviderGrant({ provider: "not-a-provider", accessToken: "x", tokenScope });
    assert.equal(result.scopes, null, `tokenScope=${JSON.stringify(tokenScope)} must not confirm scopes`);
  }
});

test("tool probes only exist for documented endpoints; anything else fails closed", () => {
  // Google/Meta/Stripe access tokens have a documented credential check.
  assert.equal(selectProbe(["GOOGLE_ACCESS_TOKEN"])?.key, "google-oauth-access-token");
  assert.equal(selectProbe(["META_ACCESS_TOKEN"])?.key, "meta-graph-access-token");
  assert.equal(selectProbe(["STRIPE_SECRET_KEY"])?.key, "stripe-secret-key");

  // A tool with no documented probe cannot become "active" through a form post.
  assert.equal(selectProbe(["SOME_RANDOM_KEY"]), null);
  assert.equal(selectProbe([]), null);
});
