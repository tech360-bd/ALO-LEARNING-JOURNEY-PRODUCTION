import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

// The Master Integration Plan (Phase 1 — Zero-Infrastructure SaaS) lists four
// candidates: LiveKit Cloud, Infobip, APILayer, and Nightmail. Nightmail is
// skipped (the plan's "Nightmail" is the anime-game GitHub org, not an email
// SaaS — a plan error). The other three are implemented here as real manual /
// api-key providers that wire into the existing integration lifecycle
// (authorize → discover → select → validate → connected) with NO new
// infrastructure. This test locks that they are registered correctly.

const providersSource = read("src/lib/providers.ts");
const discoverRoute = read(
  "src/app/api/v1/integrations/[provider]/connections/[connectionId]/discover/route.ts",
);
const envExample = read(".env.example");

const PHASE1_PROVIDERS = [
  {
    slug: "apilayer",
    label: "APILayer",
    discoverer: "apilayer_account",
    fields: ["api_key"],
    secretFields: ["api_key"],
    docsHost: "abstractapi.com",
  },
  {
    slug: "infobip",
    label: "Infobip",
    discoverer: "infobip_senders",
    fields: ["api_key", "base_url"],
    secretFields: ["api_key"],
    docsHost: "infobip.com",
  },
  {
    slug: "livekit",
    label: "LiveKit",
    discoverer: "livekit_rooms",
    fields: ["api_key", "api_secret", "base_url"],
    secretFields: ["api_secret"],
    docsHost: "livekit.io",
  },
];

for (const p of PHASE1_PROVIDERS) {
  test(`Phase 1 provider "${p.slug}" is registered in PROVIDERS`, () => {
    // The provider object block: `  apilayer: {` ... `},`
    const blockRe = new RegExp(`\\n  ${p.slug}: \\{([\\s\\S]*?)\\n  \\},`);
    const block = blockRe.exec(providersSource);
    assert.ok(block, `${p.slug} must be a key in the PROVIDERS object`);
    const body = block[1];

    assert.match(body, new RegExp(`slug: '${p.slug}'`), "slug must match");
    assert.match(body, /label: '/, "must have a label");
    assert.match(body, /authMethod: 'manual'/, "phase-1 providers are manual/api-key (no OAuth infra)");
    assert.match(body, new RegExp(`discoverer: '${p.discoverer}'`), "must declare its discoverer");
    assert.match(body, new RegExp(`docsUrl: 'https://[^']*${p.docsHost}`), "must link to real provider docs");

    // Every declared manualField must be present and required.
    for (const f of p.fields) {
      assert.match(body, new RegExp(`name: '${f}'`), `manualField ${f} must be declared`);
    }
    for (const f of p.secretFields) {
      // secret fields must be marked secret: true and get encrypted in the vault
      const fieldRe = new RegExp(`name: '${f}'[\\s\\S]*?secret: true`);
      assert.match(body, fieldRe, `secret field ${f} must be marked secret: true`);
    }
  });

  test(`Phase 1 provider "${p.slug}" has a discoverer dispatched in runDiscovery`, () => {
    const caseRe = new RegExp(`case '${p.discoverer}':`);
    assert.match(discoverRoute, caseRe, `runDiscovery must dispatch ${p.discoverer}`);

    // And a concrete discover function must exist (not just fall through to default).
    const fnRe = new RegExp(`async function discover${p.slug.charAt(0).toUpperCase()}${p.slug.slice(1)}\\(`);
    assert.match(discoverRoute, fnRe, `a discover${p.slug} function must be implemented`);

    // The discoverer must call requestProviderJson (real authenticated API call,
    // routed through the SSRF-guarded helper) — never a bare fetch.
    const fnBodyRe = new RegExp(
      `async function discover${p.slug.charAt(0).toUpperCase()}${p.slug.slice(1)}\\(([\\s\\S]*?)\\n\\}`,
    );
    const fnBody = fnBodyRe.exec(discoverRoute);
    assert.ok(fnBody, `discover${p.slug} body must exist`);
    assert.match(fnBody[1], /requestProviderJson\(/, "discoverer must call requestProviderJson (SSRF-guarded)");

    // It must return a typed resource list key (the UI groups resources by this).
    assert.match(fnBody[1], new RegExp(`${p.slug}_`), "discoverer must return a provider-namespaced resource list");
  });
}

test("Phase 1 providers are NOT OAuth (no new client-id infrastructure required)", () => {
  for (const p of PHASE1_PROVIDERS) {
    const blockRe = new RegExp(`\\n  ${p.slug}: \\{([\\s\\S]*?)\\n  \\},`);
    const body = blockRe.exec(providersSource)[1];
    assert.doesNotMatch(body, /authMethod: 'oauth'/, `${p.slug} must not be OAuth (zero-infra phase)`);
    assert.doesNotMatch(body, /clientIdEnv:/, `${p.slug} must not declare clientIdEnv (no OAuth app needed)`);
  }
});

test("Phase 1 providers reach the connection lifecycle the same way as SendGrid/WordPress", () => {
  // The validate route's manual branch handles ALL manual providers uniformly:
  // discover() is the probe; selected resources → connected, else action_required.
  // Confirm the three new slugs are manual (so they flow through that branch).
  const validateRoute = read(
    "src/app/api/v1/integrations/[provider]/connections/[connectionId]/validate/route.ts",
  );
  assert.match(validateRoute, /authMethod === 'manual'/, "validate route must keep the manual branch");
  // The manual branch must not enumerate providers by slug (it's uniform), so
  // the new providers are covered automatically.
  for (const p of PHASE1_PROVIDERS) {
    const blockRe = new RegExp(`\\n  ${p.slug}: \\{([\\s\\S]*?)\\n  \\},`);
    assert.match(blockRe.exec(providersSource)[1], /authMethod: 'manual'/);
  }
});

test(".env.example does NOT require Phase 1 provider secrets at deploy time", () => {
  // Phase 1 providers are api-key/manual: the operator enters the key through the
  // dashboard at runtime (stored encrypted in IntegrationSecret). There must be
  // no INFObip_API_KEY / LIVEKIT_SECRET deploy-time env var that would block boot.
  for (const stale of ["INFObip_API_KEY", "LIVEKIT_API_SECRET", "APILAYER_API_KEY"]) {
    // case-insensitive: the deploy env must not gate on these
    assert.ok(
      !new RegExp(`^${stale}=`, "im").test(envExample),
      `.env.example must not require ${stale} at deploy time (Phase 1 keys are entered via the dashboard)`,
    );
  }
});
