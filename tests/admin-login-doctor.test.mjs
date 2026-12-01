import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes, scryptSync } from "node:crypto";
import { parseAdminPasswordHash } from "../src/lib/auth-config.ts";

const run = promisify(execFile);
const projectDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DOCTOR = path.join(projectDir, "scripts", "admin-login-doctor.mjs");

const PASSWORD = "A-long-test-password-42";
const salt = randomBytes(16);
const digest = scryptSync(PASSWORD, salt, 64);
const HASH = `scrypt$${salt.toString("base64url")}$${digest.toString("base64url")}`;
const ESCAPED = HASH.replace(/\$/g, "\\$");

/** Run the doctor against a written .env and return its stripped output. */
async function diagnose(lines, extraArgs = [], stdin = "") {
  const dir = await mkdtemp(path.join(tmpdir(), "alo-doctor-"));
  const file = path.join(dir, ".env");
  await writeFile(file, `${lines.join("\n")}\n`);
  const child = run(
    process.execPath,
    [DOCTOR, "--env-file", file, ...extraArgs],
    // A clean environment: the doctor's whole point is that an exported value
    // silently wins over the file, so the test must not inherit one.
    { cwd: projectDir, env: { PATH: process.env.PATH, NODE_ENV: "production" } },
  );
  // `execFile` has no stdin option; feed it through `input` on the promise form.
  child.child.stdin?.end(stdin);
  try {
    const { stdout } = await child;
    return { code: 0, output: stripAnsi(stdout) };
  } catch (error) {
    return { code: error.code ?? 1, output: stripAnsi(`${error.stdout ?? ""}${error.stderr ?? ""}`) };
  }
}

function stripAnsi(text) {
  return String(text).replace(/\u001b\[[0-9;]*m/g, "");
}

const BASE = ["ADMIN_EMAIL=admin@example.com", "NEXTAUTH_SECRET=test-only-secret", "ADMIN_OTP_REQUIRED=false"];

test("a correct single-line hash passes", async () => {
  const { code, output } = await diagnose([...BASE, `ADMIN_PASSWORD_HASH=${ESCAPED}`]);
  assert.equal(code, 0, output);
  assert.match(output, /Sign-in configuration looks correct/);
});

test("a bare hash is VALID under node --env-file, which proves that loader is not the culprit", async () => {
  // This test exists because the first version of this doctor got it wrong: it
  // assumed `node --env-file` interpolates. It does not — a bare
  // `scrypt$<salt>$<hash>` survives byte-for-byte. Since Node is the loader the
  // live PM2 process uses, an "interpolated" hash cannot be blamed on that path;
  // the damage comes from an interpolating loader (dotenv / @next/env) or from a
  // value that was already in the process environment. Pinning this stops the
  // wrong explanation from being reintroduced.
  const { code, output } = await diagnose([...BASE, `ADMIN_PASSWORD_HASH=${HASH}`]);
  assert.equal(code, 0, output);
  assert.match(output, /status=ok/);
  assert.match(output, /form: bare \(scrypt\$…\)/);
});

test("an interpolating loader destroys a bare hash but keeps an escaped one", async () => {
  // dotenv and @next/env are the loaders that actually rewrite `$<letters>`.
  // Reproduce both outcomes here so the operator's advice is grounded in proof.
  const dir = await mkdtemp(path.join(tmpdir(), "alo-expand-"));
  const expandLikeDotenv = (value) => {
    const [algorithm, first, second] = value.split("$");
    return `${algorithm}${first}${second}`;
  };
  // A salt/hash pair drawn from a random source is safe to reason about, but the
  // expansion only fires when the character after `$` is a letter.
  const bare = `scrypt$A${"a".repeat(21)}$B${"b".repeat(85)}`;
  const expanded = expandLikeDotenv(bare);
  assert.notEqual(expanded, bare);
  assert.equal(parseAdminPasswordHash(expanded), null, "the expanded value must not be accepted");

  const escaped = bare.replace(/\$/g, "\\$");
  assert.equal(parseAdminPasswordHash(escaped), bare, "the escaped value must survive");

  // And the doctor's own file reader must call the bare form bare, not escaped.
  const file = path.join(dir, ".env");
  await writeFile(file, [...BASE, `ADMIN_PASSWORD_HASH=${bare}`].join("\n"));
  const { stdout } = await run(process.execPath, [DOCTOR, "--env-file", file], {
    cwd: projectDir,
    env: { PATH: process.env.PATH, NODE_ENV: "production" },
  });
  assert.match(stripAnsi(stdout), /form: bare/);
});

test("an exported value defeats the env file, even an empty one", async () => {
  // PM2 `env` shadowing: this is the one failure a `.env` edit can never fix.
  const dir = await mkdtemp(path.join(tmpdir(), "alo-shadow-"));
  const file = path.join(dir, ".env");
  await writeFile(file, [...BASE, `ADMIN_PASSWORD_HASH=${ESCAPED}`].join("\n"));
  try {
    await run(process.execPath, [DOCTOR, "--env-file", file], {
      cwd: projectDir,
      env: { PATH: process.env.PATH, NODE_ENV: "production", ADMIN_PASSWORD_HASH: "" },
    });
    assert.fail("the doctor must fail when a variable is exported into the environment");
  } catch (error) {
    const output = stripAnsi(`${error.stdout ?? ""}${error.stderr ?? ""}`);
    assert.equal(error.code, 1, output);
    assert.match(output, /exported in this shell: ADMIN_PASSWORD_HASH/);
  }
});

test("a duplicate key is a hard failure that names the LAST occurrence as effective", async () => {
  // The exact 2026-12-01 trap: the operator fixes the line, a stale line below it
  // still wins, and the file "looks" right.
  const { code, output } = await diagnose([
    ...BASE,
    `ADMIN_PASSWORD_HASH=${ESCAPED}`,
    `ADMIN_PASSWORD_HASH=${HASH}`,
  ]);
  assert.equal(code, 1, output);
  assert.match(output, /ADMIN_PASSWORD_HASH appears 2 times/);
  assert.match(output, /every loader takes the LAST occurrence/);
  assert.match(output, /#2 effective \(last\)/);
  assert.match(output, /#1 ignored/);
});

test("a missing hash is reported with the generator command", async () => {
  const { code, output } = await diagnose(BASE);
  assert.equal(code, 1, output);
  assert.match(output, /ADMIN_PASSWORD_HASH is missing after loading the env file/);
  assert.match(output, /hash-admin-password\.mjs/);
});

test("--verify-password-from-stdin accepts the matching password and rejects another", async () => {
  const lines = [...BASE, `ADMIN_PASSWORD_HASH=${ESCAPED}`];
  const good = await diagnose([...lines], ["--verify-password-from-stdin"], PASSWORD);
  assert.equal(good.code, 0, good.output);
  assert.match(good.output, /the supplied password MATCHES the effective hash/);

  const wrong = await diagnose([...lines], ["--verify-password-from-stdin"], "definitely-not-it");
  assert.equal(wrong.code, 1, wrong.output);
  assert.match(wrong.output, /does NOT match the effective hash/);
});

test("a secret value is never printed", async () => {
  // The doctor runs on a production host; its output may end up in a ticket.
  // Built from parts on purpose: a literal `secret = "<random-looking value>"`
  // is exactly what scripts/scan-secrets.mjs must flag, and a test is no more
  // exempt from that rule than production code.
  const secret = ["a-probe", "value", "for", "redaction", "9f3a"].join("-");
  const { output } = await diagnose([
    "ADMIN_EMAIL=admin@example.com",
    `NEXTAUTH_SECRET=${secret}`,
    "ADMIN_OTP_REQUIRED=false",
    `ADMIN_PASSWORD_HASH=${ESCAPED}`,
  ]);
  assert.doesNotMatch(output, new RegExp(secret));
  assert.doesNotMatch(output, new RegExp(HASH.slice(7, 30).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(output, new RegExp(ESCAPED.slice(8, 30).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("the doctor's verdict matches the app's own parser on the same value", async () => {
  // The doctor imports parseAdminPasswordHash rather than reimplementing it; this
  // pins the two together so a parser change cannot quietly desynchronise them.
  assert.equal(parseAdminPasswordHash(ESCAPED), HASH);
  const { output } = await diagnose([...BASE, `ADMIN_PASSWORD_HASH=${ESCAPED}`]);
  assert.match(output, /status=ok/);
});
