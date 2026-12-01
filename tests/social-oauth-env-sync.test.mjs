import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

const providersSource = read("src/lib/providers.ts");
const envExample = read(".env.example");

// Every clientIdEnv / clientSecretEnv value declared in the provider registry
// must be present (even if commented out) in .env.example, so operators do not
// set a stale name that the code never reads. This guard exists because the
// example previously listed FACEBOOK_APP_ID / GOOGLE_CLIENT_ID / TWITTER_CLIENT_ID
// while the code reads META_APP_ID / GOOGLE_OAUTH_CLIENT_ID / X_CLIENT_ID — a
// mismatch that left the Connect buttons silently non-functional in deployment.

const declaredEnvNames = [
  ...providersSource.matchAll(/(?:clientIdEnv|clientSecretEnv):\s*['"]([A-Z_]+)['"]/g),
].map((m) => m[1]);
const uniqueEnvNames = [...new Set(declaredEnvNames)].sort();

test("the provider registry declares OAuth env var names", () => {
  assert.ok(
    uniqueEnvNames.length >= 16,
    `expected at least 16 OAuth env var names, found ${uniqueEnvNames.length}`,
  );
});

for (const name of uniqueEnvNames) {
  test(`.env.example documents the real env var name: ${name}`, () => {
    assert.match(
      envExample,
      new RegExp(`^#\\s*${name}=`, "m"),
      `.env.example must list ${name} (the name providers.ts reads). ` +
        `A missing or misnamed entry leaves the Connect button silently non-functional.`,
    );
  });
}

test(".env.example no longer advertises the stale Facebook/Google/Twitter env names", () => {
  // These legacy names are read by nothing. Listing them misleads operators into
  // setting the wrong variables and believing the flow is unwired.
  for (const stale of [
    "FACEBOOK_APP_ID",
    "FACEBOOK_APP_SECRET",
    "INSTAGRAM_APP_ID",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "TWITTER_CLIENT_ID",
  ]) {
    assert.ok(
      !new RegExp(`^#\\s*${stale}=`, "m").test(envExample),
      `.env.example must not list the stale ${stale} (the code reads a different name)`,
    );
  }
});

test(".env.example no longer claims the social OAuth flow is unwired", () => {
  // The flow is fully implemented (authorize + callback + popup handshake). The
  // old "RESERVED — NOT YET WIRED" / "read by nothing today" comments were
  // false and discouraged operators from configuring real credentials.
  assert.ok(
    !/NOT YET WIRED/i.test(envExample),
    ".env.example must not claim the OAuth flow is unwired — it is fully implemented",
  );
  assert.ok(
    !/read by nothing today/i.test(envExample),
    ".env.example must not claim the OAuth env vars are read by nothing — providers.ts reads them",
  );
});
