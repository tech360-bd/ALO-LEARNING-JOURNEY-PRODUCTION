#!/usr/bin/env node
/**
 * Explain why administrator sign-in fails — without ever printing a secret.
 *
 * Why this exists: the 2026-12-01 incident produced 503s whose only evidence was
 * a line of log noise (`hashState=interpolated`) and a 401 from an endpoint that
 * is NOT the login endpoint. Two separate auth systems were being tested as if
 * they were one:
 *
 *   1. The ALO admin (next-auth credentials) — POST /api/auth/callback/credentials.
 *      The UI at /login calls next-auth's signIn(). Its password check is
 *      verifyAdminCredentials(): ADMIN_EMAIL vs `process.env.ADMIN_PASSWORD_HASH`,
 *      parsed by parseAdminPasswordHash(). Nothing here touches MySQL.
 *
 *   2. MarketingOS (/dashboard) — POST /api/auth/login, a JWT + bcrypt route
 *      backed by the `User` table. It never reads ADMIN_PASSWORD_HASH, so a 401
 *      from it says nothing about the admin hash.
 *
 * Two failures are invisible from `cat .env`:
 *
 *   • A DUPLICATE key. Every loader this app uses takes the LAST occurrence, so a
 *     correct line that sits above a stale line loses.
 *
 *   • The wrong LINE SHAPE for the loader in front of it. The app accepts both
 *     `scrypt$<salt>$<hash>` and the escaped `scrypt\$<salt>\$<hash>`. Node's
 *     `--env-file` (which the live PM2 process passes as interpreter args) keeps
 *     both byte-for-byte, but dotenv and `@next/env` interpolate: they read `$<letters>`
 *     as a variable reference and delete it, turning a bare hash into a 2-character
 *     string. The escaped form is the only one safe in every loader.
 *
 * A third cause has nothing to do with this file at all: a variable that is
 * already exported into the process environment is never replaced by the env
 * file (an empty string still counts as "already set"). That is how a PM2 `env`
 * entry can silently shadow the file the operator keeps editing.
 *
 * This script reports the EFFECTIVE values and never prints them.
 *
 * Usage:
 *   node scripts/admin-login-doctor.mjs                  # inspect ./.env
 *   node scripts/admin-login-doctor.mjs --env-file PATH  # inspect another file
 *
 * Exit codes: 0 = sign-in is fully configured, 1 = something must be fixed.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { scryptSync, timingSafeEqual } from "node:crypto";

const require = createRequire(import.meta.url);
const { parseAdminPasswordHash, adminPasswordHashStatus, isAdminAuthenticationConfigured } =
  await import("../src/lib/auth-config.ts");

const argv = process.argv.slice(2);
const envFileArg = argv.indexOf("--env-file");
const envFile = path.resolve(envFileArg >= 0 ? argv[envFileArg + 1] ?? ".env" : ".env");

const RED = "\u001b[31m";
const GREEN = "\u001b[32m";
const YELLOW = "\u001b[33m";
const DIM = "\u001b[2m";
const OFF = "\u001b[0m";

let problems = 0;
const ok = (label, detail = "") => console.log(`${GREEN}  ok  ${OFF} ${label}${detail ? ` ${DIM}${detail}${OFF}` : ""}`);
const warn = (label, detail = "") => console.log(`${YELLOW} warn ${OFF} ${label}${detail ? ` ${DIM}${detail}${OFF}` : ""}`);
const bad = (label, detail = "") => {
  problems += 1;
  console.log(`${RED} FAIL${OFF} ${label}${detail ? ` ${DIM}${detail}${OFF}` : ""}`);
};

/** Everything the operator needs to know about one value, with no secret in it. */
function describeSecret(name, value) {
  if (value === undefined) return `${name}: absent`;
  const raw = String(value);
  return `${name}: ${raw.length} chars`;
}

/** A hash is described by shape only — length, separators, and whether it parses. */
function describeHash(name, value) {
  if (value === undefined) return `${name}=<absent>`;
  const raw = String(value);
  if (!raw.trim()) return `${name}=<empty>`;
  const backslashes = (raw.match(/\\/g) ?? []).length;
  const dollars = (raw.match(/\$/g) ?? []).length;
  const status = adminPasswordHashStatus(raw).state;
  return `${name} len=${raw.length} \\$=${backslashes} $=${dollars} status=${status}`;
}

/**
 * Parse a .env the way Node's --env-file does: last occurrence wins, and an
 * unquoted `$` introduces an interpolation that is replaced with "" (a missing
 * variable expands to the empty string rather than being left alone).
 */
function parseEnvFileLastWins(text) {
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (match) entries.push({ key: match[1], value: match[2] });
  }
  return entries;
}

function countOccurrences(entries, key) {
  return entries.filter((entry) => entry.key === key).length;
}

console.log(`\nALO administrator sign-in doctor`);
console.log(`${DIM}env file: ${fs.existsSync(envFile) ? envFile : `${envFile} (missing)`}${OFF}\n`);

// ---------------------------------------------------------------- 1. the file
console.log("1. The file on disk");

const fileEntries = fs.existsSync(envFile) ? parseEnvFileLastWins(fs.readFileSync(envFile, "utf8")) : [];
const hashOccurrences = countOccurrences(fileEntries, "ADMIN_PASSWORD_HASH");
const emailOccurrences = countOccurrences(fileEntries, "ADMIN_EMAIL");

if (!fs.existsSync(envFile)) {
  warn("no .env file", "the process must then get its values from PM2 env / docker -e / CI secrets");
} else if (hashOccurrences === 0) {
  warn("ADMIN_PASSWORD_HASH is not in the file", "fine only if the process env supplies it");
} else if (hashOccurrences === 1) {
  ok("ADMIN_PASSWORD_HASH appears exactly once");
  // Which form the line is in decides whether an interpolating loader destroys
  // it. Node's --env-file does NOT interpolate (it keeps both `scrypt$a$b` and
  // `scrypt\\$a\\$b` byte-for-byte), but dotenv / @next/env DO: a bare hash is
  // rewritten because `$a` looks like a variable reference. The app accepts both
  // forms, so only an interpolating loader can make a single correct line fail.
  const rawValue = fileEntries.filter((entry) => entry.key === "ADMIN_PASSWORD_HASH").at(-1)?.value ?? "";
  const escaped = /^scrypt\\\$[^$]+\\\$/.test(rawValue);
  console.log(
    `        ${DIM}form: ${escaped ? "escaped (scrypt\\$…) — safe in every loader" : "bare (scrypt$…) — destroyed by dotenv/@next/env, kept by node --env-file"}${OFF}`,
  );
} else {
  // This is the failure that survives every "I fixed the line" attempt.
  bad(
    `ADMIN_PASSWORD_HASH appears ${hashOccurrences} times`,
    "every loader takes the LAST occurrence — delete the stale ones, or the line you fixed is ignored",
  );
  const occurrences = fileEntries.filter((entry) => entry.key === "ADMIN_PASSWORD_HASH");
  occurrences.forEach((entry, index) => {
    const label = index === occurrences.length - 1 ? "effective (last)" : "ignored";
    console.log(`        #${index + 1} ${label}: ${describeHash("hash", entry.value)}`);
  });
}
if (emailOccurrences > 1) {
  bad(`ADMIN_EMAIL appears ${emailOccurrences} times`, "the last occurrence wins; remove the duplicates");
}

// ------------------------------------------------------------ 2. the process
console.log("\n2. What the running process would see (this shell + its env file)");

// A value already exported here wins over the file, exactly as it does for the
// live process — verify that separately, since it is the usual PM2 surprise.
const inherited = {
  ADMIN_EMAIL: process.env.ADMIN_EMAIL,
  ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH,
  NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
  ADMIN_OTP_REQUIRED: process.env.ADMIN_OTP_REQUIRED,
};
const shadowed = Object.entries(inherited).filter(([, value]) => value !== undefined).map(([key]) => key);
if (shadowed.length) {
  // Proven behaviour: an exported variable is never replaced by the env file, and
  // an empty string counts as set. So a PM2 `env` entry silently defeats a file
  // edit — the operator fixes `.env` and the process never sees it.
  bad(
    `exported in this shell: ${shadowed.join(", ")}`,
    "an exported value is NEVER replaced by the env file (even when empty); clear it to test the file",
  );
} else {
  ok("this shell exports no admin variables", "so the env file is the only source");
}

// ------------------------------------------------------- 3. effective verdict
console.log("\n3. Verdict");

// Load the file the same way the server does. Node's --env-file is the loader
// the live PM2 process uses (interpreter args), so its rewriting is the one that
// matters most here.
const probe = `
  const out = {};
  for (const key of ["ADMIN_EMAIL","ADMIN_PASSWORD_HASH","NEXTAUTH_SECRET","ADMIN_OTP_REQUIRED"]) {
    if (process.env[key] !== undefined) out[key] = process.env[key];
  }
  process.stdout.write(JSON.stringify(out));
`;
const { execFileSync } = await import("node:child_process");
let effective = {};
const missingFile = !fs.existsSync(envFile);
if (!missingFile) {
  try {
    const stdout = execFileSync(process.execPath, [`--env-file=${envFile}`, "-e", probe], {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
    });
    effective = JSON.parse(stdout);
  } catch (error) {
    bad("the env file could not be loaded by `node --env-file`", String(error.message).split("\n")[0]);
  }
}

const effectiveHash = effective.ADMIN_PASSWORD_HASH;
const effectiveEmail = effective.ADMIN_EMAIL;
const hashState = adminPasswordHashStatus(effectiveHash).state;

if (!effectiveEmail?.trim()) {
  bad("ADMIN_EMAIL is empty after loading", "verifyAdminCredentials() compares against it and returns false");
} else {
  ok("ADMIN_EMAIL is present");
}

if (hashState === "missing") {
  bad("ADMIN_PASSWORD_HASH is missing after loading the env file", "generate one: printf '%s' 'LONG-PASSWORD' | node scripts/hash-admin-password.mjs");
} else if (hashState === "interpolated") {
  bad(
    "ADMIN_PASSWORD_HASH is present but damaged by .env interpolation",
    "the `$` separators were eaten; re-add the ESCAPED line (scrypt\\$…\\$…) or pass the literal value in the PM2 env",
  );
  if (hashOccurrences === 0 || missingFile) {
    console.log(`        ${DIM}this file did not supply it, so the damage happened elsewhere${OFF}`);
  }
} else {
  ok("ADMIN_PASSWORD_HASH parses as a scrypt hash", describeHash("value", effectiveHash));
}

if (!effective.NEXTAUTH_SECRET) {
  bad("NEXTAUTH_SECRET is missing", "next-auth refuses to start a production session without it");
} else {
  ok("NEXTAUTH_SECRET is present", describeSecret("value", effective.NEXTAUTH_SECRET));
}

const otpRequired = process.env.NODE_ENV === "production"
  ? effective.ADMIN_OTP_REQUIRED !== "false"
  : effective.ADMIN_OTP_REQUIRED === "true";
if (otpRequired) {
  warn("SMS OTP is required for sign-in", "set ADMIN_OTP_REQUIRED=false to sign in with the password alone");
} else {
  ok("SMS OTP is not required", "password-only sign-in is enabled");
}

// ------------------------------------------------------- 4. optional password
console.log("\n4. Optional: verify a password against the hash");
const verifyArg = argv.indexOf("--verify-password-from-stdin");
if (verifyArg >= 0) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const password = Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  const parsed = parseAdminPasswordHash(effectiveHash);
  if (!parsed) {
    bad("cannot verify a password", "the hash does not parse — fix section 3 first");
  } else {
    const [, encodedSalt, encodedExpected] = parsed.split("$");
    const salt = Buffer.from(encodedSalt, "base64url");
    const expected = Buffer.from(encodedExpected, "base64url");
    const actual = scryptSync(password, salt, expected.length);
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) {
      ok("the supplied password MATCHES the effective hash");
    } else {
      bad("the supplied password does NOT match the effective hash", "the hash and the password came from different runs");
    }
  }
} else {
  console.log(`${DIM}  skipped — pipe a password with --verify-password-from-stdin to test one${OFF}`);
  console.log(`${DIM}  (stdin, never argv, so it stays out of process listings)${OFF}`);
}

// --------------------------------------------------------------- 5. endpoints
console.log("\n5. Which endpoint to test");
console.log(`${DIM}  The admin UI at /login uses next-auth: POST /api/auth/callback/credentials${OFF}`);
console.log(`${DIM}  A 401 from POST /api/auth/login is MarketingOS (bcrypt + User table) and says${OFF}`);
console.log(`${DIM}  nothing about ADMIN_PASSWORD_HASH. Do not debug the admin hash from it.${OFF}`);

// Mirror isAdminAuthenticationConfigured() against the EFFECTIVE values rather
// than this script's own process.env, which never received the env file.
const configured =
  Boolean(effective.NEXTAUTH_SECRET) &&
  Boolean(effectiveEmail?.trim()) &&
  hashState === "ok" &&
  !otpRequired;
// `isAdminAuthenticationConfigured` is the real predicate; when the file was
// loaded into this shell it agrees with the computation above. Report which one
// was used so the verdict is never mistaken for a live probe of the server.
console.log("");
if (!missingFile && shadowed.length === 0) {
  console.log(`${DIM}verdict computed from the effective values the process would receive${OFF}`);
} else {
  console.log(`${DIM}verdict computed from the env file; run on the server for the live answer${OFF}`);
}
if (process.env.NODE_ENV === undefined) {
  console.log(`${DIM}NODE_ENV is unset here, so OTP is treated as optional; set NODE_ENV=production to match the server${OFF}`);
}
const liveAgrees = isAdminAuthenticationConfigured() === configured;
console.log(
  configured && problems === 0
    ? `${GREEN}Sign-in configuration looks correct.${OFF}`
    : `${RED}${problems + (configured ? 0 : 1)} blocking problem(s).${OFF}${configured ? "" : ` ${DIM}sign-in would be refused${OFF}`}`,
);
console.log(`${DIM}next-auth predicate on this shell: ${liveAgrees ? "agrees" : "differs (expected unless the file is loaded into this shell)"}${OFF}`);
process.exitCode = configured && problems === 0 ? 0 : 1;
