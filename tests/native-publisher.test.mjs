/**
 * Native publisher — safety-rule tests.
 *
 * The dispatcher performs network calls, so these tests focus on the rules that
 * decide whether anything is sent at all. Those rules are what keep `published`
 * honest, and they are all local:
 *
 *   - a platform with no adapter is `unsupported`, never a success;
 *   - a tenant with no verified connection publishes nothing;
 *   - `accepted` is never returned without a provider post id;
 *   - the tenant lookup is scoped, core scopes are enforced, and no token is
 *     ever hard-coded.
 *
 * These are NOT live provider tests. A provider connection remains BLOCKED until
 * credentials exist (see docs/PRODUCTION-ACCEPTANCE-REPORT.md).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = readFileSync(path.join(root, "src/lib/social/native-publisher.ts"), "utf8");

const mod = await import("../src/lib/social/native-publisher.ts");

test("NATIVE_PLATFORMS is exactly the four platforms with real adapters", () => {
  assert.deepEqual([...mod.NATIVE_PLATFORMS].sort(), ["facebook", "instagram", "tiktok", "youtube"]);
});

test("hasNativeAdapter is true only for implemented platforms", () => {
  for (const p of ["facebook", "instagram", "youtube", "tiktok"]) {
    assert.equal(mod.hasNativeAdapter(p), true, `${p} has an adapter`);
  }
  for (const p of ["linkedin", "x", "pinterest", "threads", "telegram", "myspace"]) {
    assert.equal(mod.hasNativeAdapter(p), false, `${p} has no adapter`);
  }
});

test("PLATFORMS_WITHOUT_ADAPTER matches the capability matrix", () => {
  assert.deepEqual(
    [...mod.PLATFORMS_WITHOUT_ADAPTER].sort(),
    ["linkedin", "pinterest", "telegram", "threads", "x"],
  );
});

test("a platform with no adapter is unsupported and sends nothing", async () => {
  for (const platform of mod.PLATFORMS_WITHOUT_ADAPTER) {
    const res = await mod.publishNatively({
      companyId: "company-1", platform, contentId: "content-1", title: "t", body: "b",
    });
    assert.equal(res.outcome, "unsupported", `${platform} must not be publishable`);
    assert.equal(res.providerPostId, undefined, `${platform} must not return a post id`);
    assert.equal(res.reason, "adapter_not_implemented");
  }
});

test("an unknown platform is unsupported, not silently accepted", async () => {
  const res = await mod.publishNatively({
    companyId: "company-1", platform: "myspace", contentId: "c", title: "t", body: "b",
  });
  assert.equal(res.outcome, "unsupported");
  assert.equal(res.reason, "unknown_platform");
});

test("a tenant with no verified connection publishes nothing", async () => {
  for (const platform of mod.NATIVE_PLATFORMS) {
    const res = await mod.publishNatively({
      companyId: "no-such-company",
      platform,
      contentId: "c",
      title: "t",
      body: "b",
      filePath: "/tmp/does-not-exist.mp4",
      mediaUrl: "https://example.com/v.mp4",
      privacy: "SELF_ONLY",
    });
    assert.equal(res.outcome, "unsupported", `${platform} must not publish without a connection`);
    assert.equal(res.providerPostId, undefined, `${platform} must not invent a post id`);
    // Depending on whether a datastore is reachable, resolution fails as
    // not_connected or datastore_unavailable. Both mean "nothing sent".
    assert.ok(
      ["not_connected", "datastore_unavailable"].includes(res.reason ?? ""),
      `unexpected reason for ${platform}: ${res.reason}`,
    );
  }
});

test("the dispatcher never returns accepted without a provider post id", async () => {
  for (const platform of mod.NATIVE_PLATFORMS) {
    const res = await mod.publishNatively({
      companyId: "no-such-company", platform, contentId: "c", title: "t", body: "b",
    });
    if (res.outcome === "accepted") {
      assert.ok(res.providerPostId, `${platform}: accepted requires a provider id`);
    }
  }
});

test("tenant scoping, verification gate and scope enforcement are present in source", () => {
  assert.ok(
    src.includes("where: { companyId, provider: { in: providerSlugs } }"),
    "the integration lookup must be tenant-scoped",
  );
  assert.ok(src.includes("integration.status !== 'connected'"), "unverified connections must be refused");
  assert.ok(src.includes("missingCoreScopes"), "core scopes must be enforced before sending");
  assert.ok(/decryptSecret\(/.test(src), "the token must come from the vault, not a literal");
});

test("no adapter is called with an inline credential literal", () => {
  // A hard-coded token would let the publisher 'work' while connected to nothing.
  for (const call of ["publishFacebookPageVideo", "publishInstagramReel", "uploadYouTubeVideo", "publishTikTokVideo"]) {
    // lastIndexOf: the first occurrence is the import statement, not a call.
    const idx = src.lastIndexOf(`${call}(`);
    assert.ok(idx > 0, `${call} must be invoked`);
    // The credential argument must be a reference to the decrypted token, not a
    // literal. Facebook names it pageAccessToken; the others use accessToken.
    const region = src.slice(idx, idx + 700);
    assert.ok(
      /accessToken/.test(region),
      `${call} must receive a decrypted token reference`,
    );
    assert.ok(!/['"]EA[A-Za-z0-9]{20,}/.test(region), `${call} must not receive a hard-coded Meta token`);
  }
});

test("media preconditions are enforced per platform before any call", () => {
  // Facebook/YouTube/TikTok read from disk; Instagram needs a public HTTPS URL.
  assert.ok(src.includes("media_file_required"), "a local-file precondition must exist");
  assert.ok(src.includes("public_media_url_required"), "Instagram must require a public HTTPS URL");
  assert.ok(/\/\^https:\\\\\/\\\\\/\//.test(src) || src.includes("^https:"), "the HTTPS check must be present");
});

test("ambiguous outcomes are classified unknown, not accepted", () => {
  // httpStatus 0 (timeout) and 5xx must map to 'unknown' so the route records
  // outcome_unknown and refuses an automatic retry.
  assert.ok(src.includes("httpStatus === 0"), "timeouts must be detected");
  assert.ok(src.includes("Ambiguous provider outcome"), "timeouts must be named ambiguous");
  assert.ok(src.includes("return fail('unknown'"), "unknown classification must exist");
  assert.ok(src.includes("httpStatus >= 400 && httpStatus < 500"), "4xx must be the rejection band");
});
