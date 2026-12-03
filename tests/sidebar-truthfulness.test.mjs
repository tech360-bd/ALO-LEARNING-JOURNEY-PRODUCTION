/**
 * Sidebar truthfulness.
 *
 * The dashboard sidebar previously rendered hardcoded badges — `2,000` on AI
 * Workforce, `120` on Integrations, `Live` on Call Center and `Free` on AI
 * Models. None of those came from the database; they were literals in the nav
 * array, so every screenshot of the product showed invented totals.
 *
 * These tests read the source and pin the rule that matters: a badge is either
 * a static *label* ("OAuth") or a key resolved against real fetched counts —
 * never a number typed into the array.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = readFileSync(path.join(root, "src/app/dashboard/page.tsx"), "utf8");

const navBlock = (() => {
  const start = src.indexOf("const navItems: NavItem[] = [");
  assert.notEqual(start, -1, "navItems array not found");
  const end = src.indexOf("];", start);
  return src.slice(start, end);
})();

test("no nav badge is a hardcoded number", () => {
  // Any `badge: '...'` whose value contains a digit is a fabricated statistic.
  const literalBadges = [...navBlock.matchAll(/badge:\s*'([^']*)'/g)].map((m) => m[1]);
  const numeric = literalBadges.filter((v) => /\d/.test(v));
  assert.deepEqual(
    numeric,
    [],
    `these badges are typed-in numbers, not real data: ${numeric.join(", ")}`,
  );
});

test("the specific fabricated badges that existed are gone", () => {
  // Regression tripwire: these exact strings shipped in the sidebar.
  assert.ok(!navBlock.includes("badge: '2,000'"), "AI Workforce still has the fake 2,000 badge");
  assert.ok(!navBlock.includes("badge: '120'"), "Integrations still has the fake 120 badge");
  assert.ok(!navBlock.includes("badge: 'Live'"), "Call Center still claims a 'Live' status");
  assert.ok(!navBlock.includes("badge: 'Free'"), "AI Models still claims a 'Free' price it cannot verify");
});

test("count-backed badges reference a known live key", () => {
  const liveBadges = [...navBlock.matchAll(/badge:\s*\{\s*live:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(liveBadges.length >= 2, `expected at least 2 live badges, found ${liveBadges.length}`);
  const allowed = new Set(["aiAgentsActive", "connectedSocialAccounts"]);
  for (const key of liveBadges) {
    assert.ok(allowed.has(key), `badge live key "${key}" is not one the dashboard API returns`);
  }
});

test("badges are fetched from the dashboard API, not invented", () => {
  assert.match(src, /fetch\('\/api\/dashboard'/, "sidebar must read counts from /api/dashboard");
  assert.match(src, /payload\?\.kpi \?\? payload\?\.overview/, "must read kpi/overview");
});

test("an unknown count renders nothing rather than a number", () => {
  // The helper must return null for a live badge whose value is not a number,
  // so a failed request shows no badge instead of a default of 0.
  const start = src.indexOf("function badgeLabel(");
  assert.notEqual(start, -1, "badgeLabel helper not found");
  const end = src.indexOf("\n}", start);
  const helper = src.slice(start, end);

  assert.match(helper, /typeof value === 'number' \?/, "must check the value is a number");
  assert.match(helper, /:\s*null/, "must return null when the count is unknown");
  // A hardcoded fallback of 0 would be its own lie.
  assert.ok(!/return\s+0\s*;/.test(helper), "badgeLabel must not default to 0");
});

test("the dashboard API actually returns the keys the badges use", () => {
  const handlers = readFileSync(
    path.join(root, "src/app/api/dashboard/marketingos-handlers.ts"),
    "utf8",
  );
  for (const key of ["aiAgentsActive", "connectedSocialAccounts"]) {
    assert.ok(
      handlers.includes(`${key}:`),
      `/api/dashboard does not expose ${key}, so the badge would never render`,
    );
  }
});
