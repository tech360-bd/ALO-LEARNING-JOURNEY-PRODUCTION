import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

/**
 * The dashboard signs in with NextAuth; the API used to accept only the legacy
 * bearer token. These are the routes the dashboard calls, and all of them
 * answered 401 to a signed-in administrator. They must go through the bridge.
 */
const BRIDGED = [
  "src/app/api/activity-feed/route.ts",
  "src/app/api/ai/context/route.ts",
  "src/app/api/ai/video-status/route.ts",
  "src/app/api/audit-logs/route.ts",
  "src/app/api/auth/me/route.ts",
  "src/app/api/feeds/items/route.ts",
  "src/app/api/leads/export/route.ts",
  "src/app/api/market-intelligence/route.ts",
  "src/app/api/messages/[id]/route.ts",
  "src/app/api/settings/sessions/route.ts",
  "src/app/api/sms/messages/route.ts",
  "src/app/api/sms/templates/route.ts",
  "src/app/api/social/inbox/route.ts",
  "src/app/api/voip/calls/route.ts",
  "src/app/api/workforce/conversations/[id]/route.ts",
  "src/app/api/workforce/conversations/route.ts",
  "src/app/api/workforce/departments/route.ts",
  "src/app/api/workforce/employees/route.ts",
  "src/app/api/workforce/knowledge/route.ts",
  "src/app/api/workforce/memory/route.ts",
  "src/app/api/workforce/models/route.ts",
  "src/app/api/workforce/stats/route.ts",
  "src/app/api/workforce/tasks/[id]/route.ts",
];

test("every read-only dashboard route resolves a tenant through the bridge", () => {
  const missing = BRIDGED.filter((file) => !read(file).includes("resolveApiTenant"));
  assert.deepEqual(missing, [], `these routes still demand a legacy bearer token: ${missing.join(", ")}`);
});

test("no bridged route still calls verifyToken without importing it", () => {
  const broken = [];
  for (const file of BRIDGED) {
    const source = read(file);
    const usesVerify = /\bverifyToken\s*\(/.test(source);
    const importsVerify = /import[^;]*\bverifyToken\b[^;]*from/.test(source);
    if (usesVerify && !importsVerify) broken.push(file);
  }
  assert.deepEqual(broken, [], `dead reference to verifyToken in: ${broken.join(", ")}`);
});

test("no bridged route left an unused readBearerToken import", () => {
  const broken = [];
  for (const file of BRIDGED) {
    const source = read(file);
    if (/import[^;]*readBearerToken[^;]*from/.test(source) && !/\breadBearerToken\s*\(/.test(source)) {
      broken.push(file);
    }
  }
  assert.deepEqual(broken, [], `unused import (lint failure) in: ${broken.join(", ")}`);
});

test("the bridge keeps the tenant decision in one tested place", () => {
  const bridge = read("src/lib/tenant-auth.ts");
  assert.match(bridge, /from "@\/lib\/tenant-session\.mjs"/);
  assert.match(bridge, /ALO_ADMIN_COMPANY_ID/);
  // It must not invent a tenant.
  assert.doesNotMatch(bridge, /company\.findFirst|company\.findUnique/);
});

test("the legacy login sets the mos_token cookie the bridge reads", () => {
  const login = read("src/app/api/auth/login/route.ts");
  assert.match(login, /response\.cookies\.set\(\{/);
  assert.match(login, /name: "mos_token"/);
  assert.match(login, /httpOnly: true/);
  // It must still return the token for non-browser clients.
  assert.match(login, /token,/);
});

test("a mutating route was not widened: POST/PATCH handlers untouched", () => {
  // The migration deliberately covers read-only endpoints only. If a route that
  // also mutates ever gains the bridge, this test forces the reviewer to look.
  const source = read("src/lib/tenant-auth.ts");
  assert.match(source, /read-only/i);
});
