#!/usr/bin/env node
/**
 * Prove the server that is actually running is the build you just made.
 *
 * Why this exists: a real deployment on 2026-12-02 reported `healthy` while the
 * application was not the one in the repository. The live `/api/health` answered
 *   {"status":"healthy","checks":{"database":"ok","realtime":"ok","redis":"ok",...}}
 * but `src/app/api/health/route.ts` in this repo ALWAYS returns `releaseSha`,
 * `httpStatus`, `legacyStatus` and `checkedAt` — none of which were present. Four
 * documented routes answered 404 at the same time:
 *   /api/health/diagnose, /api/social-accounts,
 *   /api/v1/integrations/connections, /api/ai/local-status
 * Every one of them exists in the source tree. In other words: a healthy status
 * was broadcast by code that was not this release, and nothing detected it.
 *
 * `scripts/verify-standalone.mjs` cannot catch this. It inspects the BUILD OUTPUT
 * on disk; it never asks the running process anything. A stale PM2 cwd, an old
 * standalone tree, or a proxy in front of the app all pass it silently.
 *
 * This gate asks the live process three questions it can only answer if the
 * expected release is really serving:
 *
 *   1. Is /api/health?probe=live 200?
 *   2. Does it report the release SHA we expect? (release identity, not vibes)
 *   3. Do the routes this release is supposed to expose actually resolve?
 *
 * Usage:
 *   node scripts/verify-live-release.mjs --expect <sha> [--base https://learn.alolabs.net]
 *   node scripts/verify-live-release.mjs --expect <sha> --base http://127.0.0.1:3061
 *
 * Exit codes: 0 = the running server is this release, 1 = it is not (or cannot
 * prove it). A 404 on a required route is a FAILURE, never a "maybe".
 */
import path from "node:path";
import fs from "node:fs";

const argv = process.argv.slice(2);
const flag = (name, fallback = undefined) => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] ?? fallback : fallback;
};

const base = (flag("--base", process.env.LIVE_URL) || "").replace(/\/+$/, "");
const expectArg = flag("--expect", process.env.EXPECT_SHA) || "";
const timeoutMs = Number(flag("--timeout", "10000"));

if (!base) {
  console.error("[live-release] --base (or LIVE_URL) is required, e.g. https://learn.alolabs.net");
  process.exit(2);
}

/**
 * Routes that must resolve on a correctly deployed release.
 *
 * These are chosen deliberately:
 *   - `/api/health` and `/api/health/diagnose` are the two that were 404 while
 *     the deployment claimed to be healthy.
 *   - `/api/social-accounts` and `/api/v1/integrations/connections` are the
 *     surfaces this repository's social work depends on.
 *   - `/api/ai/local-status` is small, read-only and cheap.
 *
 * A route may answer 401/403 (auth is working) — that still proves it exists.
 * Only 404 means the route is absent from the running build.
 */
const REQUIRED_ROUTES = [
  "/api/health",
  "/api/health/diagnose",
  "/api/social-accounts",
  "/api/v1/integrations/connections",
  "/api/ai/local-status",
];

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  const mark = ok ? "ok  " : "FAIL";
  console.log(`[live-release] ${mark} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function get(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "manual",
      headers: { "Cache-Control": "no-store", "User-Agent": "alo-live-release-verify" },
    });
    const text = await res.text().catch(() => "");
    return { status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

/** Read the expected SHA from the checkout when the operator does not pass one. */
function resolveExpected() {
  if (expectArg) return { sha: expectArg, source: "--expect" };
  // Prefer the RELEASE_SHA the build wrote — that is what the process should be serving.
  const candidates = [
    path.join(process.cwd(), ".next/standalone/RELEASE_SHA"),
    path.join(process.cwd(), ".next/standalone/RELEASE_SHA.txt"),
  ];
  for (const candidate of candidates) {
    try {
      const value = fs.readFileSync(candidate, "utf8").trim();
      if (value) return { sha: value, source: candidate };
    } catch {
      // try the next one
    }
  }
  return { sha: "", source: null };
}

const expected = resolveExpected();
if (!expected.sha) {
  console.error(
    "[live-release] no expected SHA. Pass --expect <sha> or build first (the build writes\n" +
      "               .next/standalone/RELEASE_SHA). Without it this gate cannot prove which\n" +
      "               release is live, and it will not pretend to.",
  );
  process.exit(2);
}
const wantSha = expected.sha.trim();

console.log(`[live-release] target ${base}`);
console.log(`[live-release] expecting release ${wantSha.slice(0, 7)} (from ${expected.source})`);

// ---- 1. the lightweight liveness probe -------------------------------------
let releaseSha = "";
try {
  const { status, text } = await get(`${base}/api/health?probe=live`);
  if (status !== 200) {
    record("GET /api/health?probe=live", false, `HTTP ${status}`);
  } else {
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      // handled below
    }
    if (!body) {
      record("GET /api/health?probe=live", false, "response was not JSON; this is not the expected app");
    } else if (typeof body.releaseSha !== "string") {
      // The exact failure from 2026-12-02: a health endpoint that answers 200 with
      // a completely different shape. Name it instead of calling it healthy.
      record(
        "GET /api/health?probe=live",
        false,
        `200 but no releaseSha (keys: ${Object.keys(body).join(", ") || "none"}) — ` +
          "this endpoint is not this release's /api/health",
      );
    } else {
      releaseSha = body.releaseSha.trim();
      record("GET /api/health?probe=live", true, `releaseSha=${releaseSha.slice(0, 7)}`);
    }
  }
} catch (error) {
  record("GET /api/health?probe=live", false, `unreachable: ${String(error.message).split("\n")[0]}`);
}

// ---- 2. release identity ----------------------------------------------------
if (releaseSha) {
  const matches = releaseSha === wantSha;
  record(
    "served release equals expected",
    matches,
    matches ? wantSha.slice(0, 7) : `serving ${releaseSha.slice(0, 7)}, expected ${wantSha.slice(0, 7)}`,
  );
}

// ---- 3. the routes this release must expose ---------------------------------
for (const route of REQUIRED_ROUTES) {
  try {
    const { status } = await get(`${base}${route}`);
    // 404 is the only status that proves absence for an authenticated route.
    const absent = status === 404;
    const detail =
      status === 404
        ? "404 — route is absent from the running build"
        : status === 401 || status === 403
          ? `HTTP ${status} — route exists, auth enforced`
          : `HTTP ${status}`;
    record(`route ${route}`, !absent, detail);
  } catch (error) {
    record(`route ${route}`, false, `unreachable: ${String(error.message).split("\n")[0]}`);
  }
}

// ---- verdict ----------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
console.log("");
if (failed.length === 0) {
  console.log(`[live-release] PASS — ${base} is serving ${wantSha.slice(0, 7)} with all required routes present`);
  process.exitCode = 0;
} else {
  console.error(`[live-release] FAIL — ${failed.length} of ${results.length} check(s) failed:`);
  for (const f of failed) console.error(`  ✗ ${f.name}: ${f.detail}`);
  console.error(
    "\nThis means the running server is NOT the build you expected. Usual causes, in order:\n" +
      "  1. PM2 `exec cwd` points somewhere other than this checkout (check `pm2 describe`).\n" +
      "  2. `.next/standalone` was rebuilt but the process was not restarted.\n" +
      "  3. A proxy/rewrite in front of the app answers /api/health itself.\n" +
      "Do not report the deployment as successful until this passes.",
  );
  process.exitCode = 1;
}
