#!/usr/bin/env node
/**
 * Prove the server that is actually running is the build you just made.
 *
 * Why this exists: a real deployment on 2026-12-02 reported `healthy` while the
 * application was not the one the operator expected. The live `/api/health`
 * answered, in a shape this repository has never produced:
 *   {"status":"healthy","checks":{"database":"ok","realtime":"ok","redis":"ok",
 *    "email":"ok","push":"ok","uptime":...}}
 * and three authenticated routes answered 404 to the same unauthenticated curl.
 *
 * Two things are true at once, and they must not be confused:
 *
 *   - `src/app/api/health/route.ts` ALWAYS returns `releaseSha`, `httpStatus`,
 *     `legacyStatus` and `checkedAt`. A health body without `releaseSha` is
 *     proof that whatever answered is not this release. That part is certain.
 *
 *   - A 404 on an AUTHENTICATED route is NOT proof the route is missing. This
 *     repository's own proxy (`src/proxy.ts`) answers 401 for unauthenticated
 *     /api/* requests, but a global 404 (nginx try_files, a Next.js 404 page, a
 *     static export, a wrong upstream) looks identical to curl. So an
 *     unauthenticated 404 is reported as `inconclusive` — never as a pass, and
 *     never as a flat "the route is missing".
 *
 * `scripts/verify-standalone.mjs` cannot catch either case: it inspects the
 * BUILD OUTPUT on disk and never asks the running process anything. A stale PM2
 * cwd, an old standalone tree, or a proxy in front of the app all pass it.
 *
 * What this gate asks the live process:
 *
 *   1. Is /api/health 200, and does it carry this release's `releaseSha`?
 *   2. Does that releaseSha equal the one we expect?
 *   3. Which of the required routes does the running process expose?
 *
 * Usage:
 *   node scripts/verify-live-release.mjs --base http://127.0.0.1:3012
 *   node scripts/verify-live-release.mjs --base https://learn.alolabs.net --expect <sha>
 *   ADMIN_EMAIL=… ADMIN_PASSWORD=… node scripts/verify-live-release.mjs --base … --auth
 *
 * `--auth` signs in first (NextAuth credentials, exactly as the browser does),
 * reuses the session, and then a 404 on a required route IS a failure: with a
 * valid session the proxy hands the request to the route handler, so a 404 means
 * the route genuinely is not in that build.
 *
 * Exit codes: 0 = this release is serving and every check passed,
 *             1 = it is provably not this release (or the app is unreachable),
 *             2 = the check could not be run (no --base, no expected SHA),
 *             3 = inconclusive: not proven wrong, not proven right.
 * Deploy gates must treat any non-zero as a block.
 */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const has = (name) => argv.includes(name);
const flag = (name, fallback = undefined) => {
  const at = argv.indexOf(name);
  if (at < 0) return fallback;
  const next = argv[at + 1];
  return next && !next.startsWith("--") ? next : "true";
};

const base = (flag("--base", process.env.LIVE_URL) || "").replace(/\/+$/, "");
const expectArg = (flag("--expect", process.env.EXPECT_SHA) || "").trim();
const timeoutMs = Number(flag("--timeout", "10000")) || 10000;
const wantAuth = has("--auth");
const NODE_ENV_SERVES_SECURE_COOKIES = true; // the app mints __Secure- cookies when NODE_ENV=production
const jsonMode = has("--json");

if (!base) {
  console.error("[live-release] --base (or LIVE_URL) is required, e.g. https://learn.alolabs.net");
  process.exit(2);
}

/**
 * Routes that a correctly deployed release must expose.
 *
 *   - `/api/health` is the public identity probe (proxy allowlist).
 *   - `/api/health/diagnose` is the owner-only detail view in the runbooks.
 *   - `/api/social-accounts` and `/api/v1/integrations/connections` are the
 *     surfaces the social/Connect work depends on.
 *   - `/api/ai/local-status` is small, read-only and cheap.
 *
 * An authenticated 401/403 still proves a route exists: the proxy reached a
 * route decision. Only `--auth` turns a 404 into a failure.
 */
const REQUIRED_ROUTES = [
  "/api/health/diagnose",
  "/api/social-accounts",
  "/api/v1/integrations/connections",
  "/api/ai/local-status",
];

/** Results carry three states so "could not tell" can never read as "fine". */
const results = [];
const lines = [];
function record(name, state, detail) {
  results.push({ name, state, detail });
  const mark = state === "ok" ? "ok  " : state === "fail" ? "FAIL" : "??  ";
  lines.push(`[live-release] ${mark} ${name}${detail ? ` — ${detail}` : ""}`);
}

function firstLine(value) {
  return String(value?.message ?? value).split("\n")[0];
}

async function get(url, cookie) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "manual",
      headers: {
        "Cache-Control": "no-store",
        "User-Agent": "alo-live-release-verify",
        ...(cookie ? { Cookie: cookie } : {}),
      },
    });
    const text = await res.text().catch(() => "");
    const setCookie =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [res.headers.get("set-cookie")].filter(Boolean);
    return { status: res.status, text, setCookie };
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * The expected SHA. `--expect` wins; otherwise the RELEASE_SHA the build wrote
 * next to `server.js`. Guessing is not allowed: without one the gate exits 2,
 * because "some release answered" is not the question being asked.
 */
function resolveExpected() {
  if (expectArg) return { sha: expectArg, source: "--expect" };
  const candidates = [
    ".next/standalone/RELEASE_SHA",
    ".next/standalone/RELEASE_SHA.txt",
    ".next/standalone/.release-sha",
    ".next/standalone/BUILD_SHA",
    "RELEASE_SHA",
  ].map((file) => path.join(process.cwd(), file));
  for (const candidate of candidates) {
    try {
      const value = fs.readFileSync(candidate, "utf8").trim().split(/\s+/)[0];
      if (/^[0-9a-f]{7,40}$/i.test(value)) return { sha: value.toLowerCase(), source: candidate };
    } catch {
      // try the next candidate
    }
  }
  return { sha: "", source: null };
}

const expected = resolveExpected();
if (!expected.sha) {
  console.error(
    "[live-release] no expected SHA. Pass --expect <sha>, or build first (the build writes\n" +
      "               .next/standalone/RELEASE_SHA next to server.js). Without it this gate\n" +
      "               cannot prove which release is live, and it will not pretend to.",
  );
  process.exit(2);
}
const wantSha = expected.sha;

if (!jsonMode) {
  console.log(`[live-release] target    ${base}`);
  console.log(`[live-release] expecting ${wantSha.slice(0, 7)} (from ${expected.source})`);
  console.log("");
}

// ---- 1. release identity ----------------------------------------------------
let servedSha = "";
let healthBody = null;
try {
  const { status, text } = await get(`${base}/api/health`);
  healthBody = parseJson(text);
  if (status !== 200) {
    // A truthful 503 is this repository's "unhealthy" answer, so the body still
    // identifies the release even when the status says the database is down.
    if (healthBody && typeof healthBody.releaseSha === "string" && healthBody.releaseSha !== "unknown") {
      servedSha = healthBody.releaseSha.trim();
      record("GET /api/health", "ok", `HTTP ${status} (degraded), releaseSha=${servedSha.slice(0, 7)}`);
    } else {
      record("GET /api/health", "fail", `HTTP ${status} — not a health response this release can produce`);
    }
  } else if (!healthBody) {
    record("GET /api/health", "fail", "200 but the body was not JSON; this is not the expected app");
  } else if (typeof healthBody.releaseSha !== "string") {
    // The exact failure from 2026-12-02, named instead of congratulated.
    record(
      "GET /api/health",
      "fail",
      `200 but no releaseSha (keys: ${Object.keys(healthBody).join(", ") || "none"}) — ` +
        "this endpoint is not this repository's /api/health",
    );
  } else {
    servedSha = healthBody.releaseSha.trim();
    if (servedSha === "unknown") {
      record("GET /api/health", "fail", "releaseSha is \"unknown\" — the process was given no RELEASE_SHA at boot");
      servedSha = "";
    } else {
      record("GET /api/health", "ok", `releaseSha=${servedSha.slice(0, 7)}`);
    }
  }
} catch (error) {
  record("GET /api/health", "fail", `unreachable: ${firstLine(error)}`);
}

// ---- 2. is it the release we expected? --------------------------------------
if (servedSha) {
  const mismatch = wantSha.length >= servedSha.length ? servedSha !== wantSha.slice(0, servedSha.length) : !wantSha.startsWith(servedSha.slice(0, wantSha.length));
  record(
    "served release equals expected",
    mismatch ? "fail" : "ok",
    mismatch
      ? `serving ${servedSha.slice(0, 7)}, expected ${wantSha.slice(0, 7)}`
      : `${servedSha.slice(0, 7)}`,
  );
}

// ---- 3. optional sign-in, so a 404 becomes conclusive ------------------------
let cookie = "";
if (wantAuth) {
  const email = process.env.ADMIN_EMAIL ?? "";
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !password) {
    record("admin sign-in", "inconclusive", "ADMIN_EMAIL / ADMIN_PASSWORD not set, so --auth could not run");
  } else {
    try {
      const csrfRes = await get(`${base}/api/auth/csrf`);
      const csrf = parseJson(csrfRes.text)?.csrfToken;
      const jar = csrfRes.setCookie.map((value) => value.split(";")[0]);
      if (!csrf) {
        record("admin sign-in", "inconclusive", `no CSRF token from /api/auth/csrf (HTTP ${csrfRes.status})`);
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        let loginRes;
        try {
          loginRes = await fetch(`${base}/api/auth/callback/credentials`, {
            method: "POST",
            signal: controller.signal,
            redirect: "manual",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Cookie: jar.join("; "),
            },
            body: new URLSearchParams({ csrfToken: csrf, email, password, json: "true" }),
          });
        } finally {
          clearTimeout(timer);
        }
        const minted = typeof loginRes.headers.getSetCookie === "function" ? loginRes.headers.getSetCookie() : [];
        // Keep the cookies the proxy gave us (the CSRF cookie must go back) and
        // add whatever the callback minted. A session cookie is one whose name
        // is not the CSRF token.
        const session = minted
          .map((value) => value.split(";")[0])
          .filter((pair) => !/csrf-token=/.test(pair));
        if (session.length === 0) {
          // A refusal is not "we don't know": the credentials were rejected.
          record(
            "admin sign-in",
            loginRes.status === 401 || loginRes.status === 403 ? "fail" : "inconclusive",
            loginRes.status === 401 || loginRes.status === 403
              ? `credentials rejected (HTTP ${loginRes.status}) — check ADMIN_EMAIL against ADMIN_PASSWORD_HASH`
              : `HTTP ${loginRes.status} but no session cookie was set`,
          );
        } else {
          cookie = [...jar, ...session.map((pair) => pair.split(";")[0])].join("; ");
          record("admin sign-in", "ok", `${session.length} session cookie(s), HTTP ${loginRes.status}`);
        }
      }
    } catch (error) {
      record("admin sign-in", "inconclusive", `threw: ${firstLine(error)}`);
    }
    if (!jsonMode && /^http:\/\//.test(base) && NODE_ENV_SERVES_SECURE_COOKIES) {
      // Worth saying out loud: production mints __Secure- cookies, which a
      // browser refuses to send over plain http. A loopback probe can therefore
      // fail to sign in against an app that is actually fine.
      console.log(
        "[live-release] note: probing plain http; if this app runs with NODE_ENV=production its\n" +
          "              session is __Secure- and this sign-in cannot be replayed. Probe the https\n" +
          "              origin instead, e.g. --base https://learn.alolabs.net",
      );
    }
  }
}

// ---- 4. does the running process expose the routes this release should? -----
for (const route of REQUIRED_ROUTES) {
  try {
    const { status } = await get(`${base}${route}`, cookie || undefined);
    if (status === 404) {
      // With a session the proxy has already run, so a 404 is conclusive.
      record(
        `route ${route}`,
        cookie ? "fail" : "inconclusive",
        cookie
          ? "404 with a valid session — this route is absent from the running build"
          : "404 unauthenticated — cannot distinguish a missing route from a global 404 (re-run with --auth)",
      );
    } else if (status === 401 || status === 403) {
      record(`route ${route}`, "ok", `HTTP ${status} — route exists, auth enforced`);
    } else if (status >= 500) {
      record(`route ${route}`, "ok", `HTTP ${status} — route exists but is failing`);
    } else {
      record(`route ${route}`, "ok", `HTTP ${status} — route exists`);
    }
  } catch (error) {
    record(`route ${route}`, "fail", `unreachable: ${firstLine(error)}`);
  }
}

// ---- verdict ----------------------------------------------------------------
// `--json` puts exactly one JSON document on stdout and these lines on stderr,
// so a deploy gate can parse the document while a human still sees the detail.
if (jsonMode) for (const line of lines) console.error(line);
else for (const line of lines) console.log(line);
if (!jsonMode) console.log("");

const failed = results.filter((r) => r.state === "fail");
const unsure = results.filter((r) => r.state === "inconclusive");
const passed = results.filter((r) => r.state === "ok");

if (jsonMode) {
  process.stdout.write(
    `${JSON.stringify({ base, expected: wantSha, served: servedSha, results, passed: passed.length, failed: failed.length, inconclusive: unsure.length }, null, 2)}\n`,
  );
}

if (failed.length > 0) {
  console.error(`[live-release] FAIL — ${failed.length} of ${results.length} check(s) failed:`);
  for (const f of failed) console.error(`  ✗ ${f.name}: ${f.detail}`);
  if (servedSha && servedSha !== wantSha) {
    console.error(`\n  The server is healthy and reachable — it is simply running ${servedSha.slice(0, 7)}, not ${wantSha.slice(0, 7)}.`);
  }
  console.error(
    "\nUsual causes, in order:\n" +
      "  1. PM2 `exec cwd` points somewhere other than this checkout: `pm2 describe <app> | grep -E 'exec cwd|script path'`.\n" +
      "  2. `.next/standalone` was rebuilt but the process was not restarted: `pm2 restart <app> --update-env`.\n" +
      "  3. A proxy or rewrite in front of the app answers /api/health itself.\n" +
      "  4. A second app is bound to the port you are probing: `ss -lntp | grep <port>`.\n" +
      "Do not report this deployment as successful until this passes.",
  );
  process.exitCode = 1;
} else if (unsure.length > 0) {
  console.error(`[live-release] INCONCLUSIVE — ${unsure.length} check(s) could not be decided:`);
  for (const u of unsure) console.error(`  ? ${u.name}: ${u.detail}`);
  console.error(
    "\nNothing above proves the deployment is wrong, and nothing proves it is right.\n" +
      "Settle it with a session, which makes a 404 conclusive:\n" +
      "  ADMIN_EMAIL=… ADMIN_PASSWORD=… node scripts/verify-live-release.mjs \\\n" +
      `    --base ${base} --auth`,
  );
  process.exitCode = 3;
} else {
  const passLine = `[live-release] PASS — ${base} is serving ${wantSha.slice(0, 7)} with every required route present`;
  // In --json mode stdout carries the document and nothing else.
  if (jsonMode) console.error(passLine);
  else console.log(passLine);
  process.exitCode = 0;
}
