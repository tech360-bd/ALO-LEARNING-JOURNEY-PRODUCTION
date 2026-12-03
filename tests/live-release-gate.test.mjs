import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const run = promisify(execFile);
const projectDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const GATE = path.join(projectDir, "scripts", "verify-live-release.mjs");

const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);

/**
 * A fake release. `health` chooses what /api/health answers, `routes` what the
 * authenticated handlers answer, so each test reproduces one way a deployment
 * misleads its operator.
 */
function serve({ health = "ours", routes = {}, session = "granted" }) {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const isSignedIn = /session=ok/.test(req.headers.cookie ?? "");

    if (pathname === "/api/health") {
      if (health === "foreign") {
        // Observed on 2026-12-02: a 200 that says "healthy" in a shape this
        // repository's route has never produced (no releaseSha anywhere).
        return json(200, {
          status: "healthy",
          checks: { database: "ok", realtime: "ok", redis: "ok", email: "ok", push: "ok", uptime: 1046.7 },
          timestamp: new Date().toISOString(),
        });
      }
      if (health === "degraded") {
        // This repository's truthful 503, which must still identify the release.
        return json(503, { status: "unhealthy", httpStatus: 503, releaseSha: SHA, checkedAt: new Date().toISOString() });
      }
      if (health === "unknown") {
        return json(200, { status: "alive", httpStatus: 200, releaseSha: "unknown", checkedAt: new Date().toISOString() });
      }
      return json(200, {
        status: "alive",
        httpStatus: 200,
        checkedAt: new Date().toISOString(),
        releaseSha: health === "wrongSha" ? OTHER : SHA,
        release: (health === "wrongSha" ? OTHER : SHA).slice(0, 7),
      });
    }

    if (pathname === "/api/auth/csrf") {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": "next-auth.csrf-token=deadbeef; Path=/; HttpOnly",
      });
      res.end(JSON.stringify({ csrfToken: "deadbeef" }));
      return;
    }

    if (pathname === "/api/auth/callback/credentials") {
      if (session === "refused") return json(401, { url: "/login?error=CredentialsSignin" });
      res.writeHead(302, {
        Location: "/",
        "Set-Cookie": "session=ok; Path=/; HttpOnly",
      });
      res.end();
      return;
    }

    // A global 404 in front of the app, before the proxy ever runs.
    if (routes.global404) return json(404, { error: "not_found" });

    // What src/proxy.ts does for an unauthenticated /api/* request.
    if (!isSignedIn) return json(401, { error: "unauthorized", message: "Sign in is required." });

    const verdict = routes[pathname] ?? "ok";
    if (verdict === "missing") return json(404, { error: "not_found" });
    if (verdict === "forbidden") return json(403, { error: "forbidden" });
    if (verdict === "broken") return json(500, { error: "boom" });
    return json(200, { ok: true });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function gate(args, env = {}, cwd = projectDir) {
  try {
    const { stdout, stderr } = await run(process.execPath, [GATE, ...args], {
      cwd,
      env: { PATH: process.env.PATH, ...env },
    });
    return { code: 0, out: `${stdout}${stderr}`, stdout, stderr };
  } catch (error) {
    return {
      code: error.code ?? 1,
      out: `${error.stdout ?? ""}${error.stderr ?? ""}`,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    };
  }
}

const base = (port) => `http://127.0.0.1:${port}`;

test("a correct release passes and 401 counts as route present", async () => {
  const { server, port } = await serve({});
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA]);
    assert.equal(code, 0, out);
    assert.match(out, /PASS/);
    assert.match(out, /route \/api\/health\/diagnose — HTTP 401 — route exists, auth enforced/);
  } finally {
    server.close();
  }
});

test("the 2026-12-02 foreign health response is a hard failure", async () => {
  // The regression this gate exists for: a 200 "healthy" whose shape this
  // repository cannot produce, while the deployment was reported successful.
  const { server, port } = await serve({ health: "foreign" });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA]);
    assert.equal(code, 1, out);
    assert.match(out, /no releaseSha/);
    assert.match(out, /not this repository's \/api\/health/);
    assert.doesNotMatch(out, /PASS/);
  } finally {
    server.close();
  }
});

test("serving a different SHA fails even when every route resolves", async () => {
  const { server, port } = await serve({ health: "wrongSha" });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA]);
    assert.equal(code, 1, out);
    assert.match(out, /serving bbbbbbb, expected aaaaaaa/);
    assert.match(out, /it is simply running/);
  } finally {
    server.close();
  }
});

test("an unauthenticated 404 is INCONCLUSIVE, not 'route missing'", async () => {
  // The correction that matters: an unauthenticated 404 cannot be told apart
  // from a global 404, because this repo's own proxy answers 401 for /api/*
  // before any handler runs. Calling it "route missing" would be a guess, and
  // calling it a pass would be a lie.
  const { server, port } = await serve({ routes: { global404: true } });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA]);
    assert.equal(code, 3, out);
    assert.match(out, /INCONCLUSIVE/);
    assert.match(out, /cannot distinguish a missing route from a global 404/);
    assert.match(out, /re-run with --auth/);
    assert.doesNotMatch(out, /route is absent/);
    assert.doesNotMatch(out, /\[live-release\] PASS/);
  } finally {
    server.close();
  }
});

test("with --auth a 404 on a required route is conclusive and fails", async () => {
  const { server, port } = await serve({ routes: { "/api/health/diagnose": "missing" } });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA, "--auth"], {
      ADMIN_EMAIL: "owner@example.test",
      ADMIN_PASSWORD: ["Zq8", "Do", "Not", "Print", "1f3"].join("-"),
    });
    assert.equal(code, 1, out);
    assert.match(out, /admin sign-in — 1 session cookie/);
    assert.match(out, /route \/api\/health\/diagnose — 404 with a valid session/);
    assert.doesNotMatch(out, /Print/);
  } finally {
    server.close();
  }
});

test("with --auth every required route present passes", async () => {
  const { server, port } = await serve({});
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA, "--auth"], {
      ADMIN_EMAIL: "owner@example.test",
      ADMIN_PASSWORD: ["Zq8", "Do", "Not", "Print", "2f4"].join("-"),
    });
    assert.equal(code, 0, out);
    assert.match(out, /PASS/);
  } finally {
    server.close();
  }
});

test("a refused sign-in is inconclusive, never a pass", async () => {
  const { server, port } = await serve({ session: "refused" });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA, "--auth"], {
      ADMIN_EMAIL: "owner@example.test",
      ADMIN_PASSWORD: "wrong-but-not-a-real-secret",
    });
    // A refusal is a failure, not an unknown: the credentials were tried and
    // rejected, so a session-less run would prove nothing about the routes.
    assert.equal(code, 1, out);
    assert.match(out, /FAIL admin sign-in — credentials rejected \(HTTP 401\)/);
    assert.doesNotMatch(out, /\[live-release\] PASS/);
  } finally {
    server.close();
  }
});

test("a truthful 503 still identifies the release and is not called foreign", async () => {
  const { server, port } = await serve({ health: "degraded" });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA]);
    assert.equal(code, 0, out);
    assert.match(out, /HTTP 503 \(degraded\), releaseSha=aaaaaaa/);
    assert.doesNotMatch(out, /not a health response/);
  } finally {
    server.close();
  }
});

test("releaseSha 'unknown' is a failure, not a pass", async () => {
  const { server, port } = await serve({ health: "unknown" });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA]);
    assert.equal(code, 1, out);
    assert.match(out, /releaseSha is "unknown"/);
  } finally {
    server.close();
  }
});

test("a route returning 500 still counts as present, and says it is failing", async () => {
  // Signed in, because the proxy answers 401 before any handler when it is not:
  // an unsigned probe can never observe a handler's 500.
  const { server, port } = await serve({ routes: { "/api/ai/local-status": "broken" } });
  try {
    const { code, out } = await gate(["--base", base(port), "--expect", SHA, "--auth"], {
      ADMIN_EMAIL: "owner@example.test",
      ADMIN_PASSWORD: ["Zq8", "Do", "Not", "Print", "3f5"].join("-"),
    });
    assert.equal(code, 0, out);
    assert.match(out, /route \/api\/ai\/local-status — HTTP 500 — route exists but is failing/);
  } finally {
    server.close();
  }
});

test("an unreachable server fails instead of passing quietly", async () => {
  const { code, out } = await gate(["--base", "http://127.0.0.1:1", "--expect", SHA]);
  assert.equal(code, 1, out);
  assert.match(out, /unreachable/);
});

test("without an expected SHA the gate refuses to guess", async () => {
  const { server, port } = await serve({});
  try {
    // This test must prove the gate exits 2 when NO SHA can be discovered, so it
    // has to run somewhere no build artifact exists. `EXPECT_SHA: ""` alone is not
    // enough: the gate falls back to reading `.next/standalone/RELEASE_SHA`, which
    // a local `npm run build` leaves behind — so on a machine that had just built,
    // this assertion failed for a reason that had nothing to do with the gate.
    // A temp cwd with no RELEASE_SHA files makes the "nothing to discover" case
    // real instead of accidental.
    const empty = await fs.mkdtemp(path.join(os.tmpdir(), "release-gate-"));
    try {
      const { code, out } = await gate(["--base", base(port)], { EXPECT_SHA: "" }, empty);
      assert.equal(code, 2, out);
      assert.match(out, /no expected SHA/);
    } finally {
      await fs.rm(empty, { recursive: true, force: true });
    }
  } finally {
    server.close();
  }
});

test("--json emits machine-readable results for a deploy gate", async () => {
  const { server, port } = await serve({});
  try {
    const { code, out, stdout } = await gate(["--base", base(port), "--expect", SHA, "--json"]);
    assert.equal(code, 0, out);
    // stdout must be the document and ONLY the document; the human lines go to
    // stderr so a deploy gate can pipe this straight into jq.
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.expected, SHA);
    assert.equal(parsed.served, SHA);
    assert.equal(parsed.failed, 0);
    assert.equal(parsed.inconclusive, 0);
    assert.ok(parsed.passed >= 5);
  } finally {
    server.close();
  }
});
