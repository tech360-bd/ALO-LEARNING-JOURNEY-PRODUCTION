import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const run = promisify(execFile);
const projectDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const GATE = path.join(projectDir, "scripts", "verify-live-release.mjs");

const SHA = "a".repeat(40);

/**
 * A fake release. `shape` chooses what /api/health answers, so each test can
 * reproduce one way a deployment lies about being healthy.
 */
function serve({ healthShape, missingRoutes = [] }) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const pathname = url.pathname;

    if (pathname === "/api/health") {
      if (healthShape === "foreign") {
        // The exact response observed in production on 2026-12-02: a 200 that
        // says "healthy" in a shape this repository's route never produces.
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            status: "healthy",
            checks: { database: "ok", realtime: "ok", redis: "ok", email: "ok", push: "ok", uptime: 1046.7 },
            timestamp: new Date().toISOString(),
          }),
        );
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "alive",
          httpStatus: 200,
          checkedAt: new Date().toISOString(),
          releaseSha: healthShape === "wrongSha" ? "b".repeat(40) : SHA,
          release: SHA.slice(0, 7),
        }),
      );
      return;
    }

    if (missingRoutes.includes(pathname)) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
      return;
    }

    if (pathname.startsWith("/api/")) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }

    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function gate(base, shas = SHA) {
  try {
    const { stdout, stderr } = await run(process.execPath, [GATE, "--base", base, "--expect", shas], {
      cwd: projectDir,
      env: { PATH: process.env.PATH },
    });
    return { code: 0, out: `${stdout}${stderr}` };
  } catch (error) {
    return { code: error.code ?? 1, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
  }
}

test("a correct release passes", async () => {
  const { server, port } = await serve({ healthShape: "ours" });
  try {
    const { code, out } = await gate(`http://127.0.0.1:${port}`);
    assert.equal(code, 0, out);
    assert.match(out, /PASS/);
    assert.match(out, /route \/api\/health\/diagnose/);
    // 401 proves the route exists — that must count as a pass.
    assert.match(out, /HTTP 401 — route exists, auth enforced/);
  } finally {
    server.close();
  }
});

test("the 2026-12-02 foreign health response is a hard failure", async () => {
  // This is the regression this gate exists for. The endpoint answered 200 with
  // an entirely different body, and the deployment was reported healthy.
  const { server, port } = await serve({ healthShape: "foreign" });
  try {
    const { code, out } = await gate(`http://127.0.0.1:${port}`);
    assert.equal(code, 1, out);
    assert.match(out, /no releaseSha/);
    assert.match(out, /not this release's \/api\/health/);
    assert.doesNotMatch(out, /PASS/);
  } finally {
    server.close();
  }
});

test("a 404 on a required route fails, even when health looks right", async () => {
  // Exactly the production symptom: health said fine, four routes 404'd.
  const { server, port } = await serve({
    healthShape: "ours",
    missingRoutes: ["/api/health/diagnose", "/api/social-accounts"],
  });
  try {
    const { code, out } = await gate(`http://127.0.0.1:${port}`);
    assert.equal(code, 1, out);
    assert.match(out, /route \/api\/health\/diagnose.*404/);
    assert.match(out, /route \/api\/social-accounts.*404/);
    // And it must tell the operator where to look.
    assert.match(out, /exec cwd/);
  } finally {
    server.close();
  }
});

test("serving a different SHA fails even if every route resolves", async () => {
  const { server, port } = await serve({ healthShape: "wrongSha" });
  try {
    const { code, out } = await gate(`http://127.0.0.1:${port}`);
    assert.equal(code, 1, out);
    assert.match(out, /serving bbbbbbb, expected aaaaaaa/);
  } finally {
    server.close();
  }
});

test("an unreachable server fails instead of passing quietly", async () => {
  // Port 1 is never listening; a gate that cannot reach the app must not exit 0.
  const { code, out } = await gate("http://127.0.0.1:1");
  assert.equal(code, 1, out);
  assert.match(out, /unreachable|FAIL/);
});

test("without an expected SHA the gate refuses to guess", async () => {
  const { server, port } = await serve({ healthShape: "ours" });
  try {
    try {
      await run(process.execPath, [GATE, "--base", `http://127.0.0.1:${port}`], {
        cwd: projectDir,
        env: { PATH: process.env.PATH, EXPECT_SHA: "" },
      });
      assert.fail("the gate must not run without an expected SHA");
    } catch (error) {
      const out = `${error.stdout ?? ""}${error.stderr ?? ""}`;
      assert.equal(error.code, 2, out);
      assert.match(out, /no expected SHA/);
    }
  } finally {
    server.close();
  }
});
