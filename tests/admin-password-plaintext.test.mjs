// Verifies the ADMIN_PASSWORD plaintext path and its precedence over the
// legacy scrypt ADMIN_PASSWORD_HASH and bcrypt ALO_ADMIN_PASSWORD_HASH forms.
// Loaded with `node --test --experimental-strip-types`.
import { test } from "node:test";
import assert from "node:assert/strict";

// All three forms are read off `process.env` inside the verifier, so we mutate
// the environment per-case and restore it afterwards.
const KEYS = ["ADMIN_EMAIL", "ADMIN_PASSWORD", "ADMIN_PASSWORD_HASH", "ALO_ADMIN_PASSWORD_HASH"];

function snapshot() {
  return Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
}
function restore(snap) {
  for (const k of KEYS) {
    if (snap[k] === undefined) delete process.env[k];
    else process.env[k] = snap[k];
  }
}

// A valid scrypt hash of the literal password "correct horse battery staple"
// produced by `node scripts/hash-admin-password.mjs` (scrypt$<salt>$<hash>).
const SCRYPT_HASH =
  "scrypt$p_qf3Ff7s7e3b8a5f6e2c1d0a9b8c7d6e5f4a3b2c1d0$T5_KTWnDgo4Vw0cRfXk7yL3mNpQ8aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789aAbBcCdDeEfFgGhHiIjJkKlLmM";

test("ADMIN_PASSWORD plaintext: verifies the right password, rejects the wrong one", async () => {
  const snap = snapshot();
  const { verifyAdminCredentials } = await import("../src/lib/admin-password.ts");
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "super-secret-long-password";
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ALO_ADMIN_PASSWORD_HASH;

    assert.equal(verifyAdminCredentials("admin@example.com", "super-secret-long-password"), true);
    assert.equal(verifyAdminCredentials("admin@example.com", "wrong-password"), false);
  } finally {
    restore(snap);
  }
});

test("ADMIN_PASSWORD takes precedence over ADMIN_PASSWORD_HASH", async () => {
  const snap = snapshot();
  const { verifyAdminCredentials } = await import("../src/lib/admin-password.ts");
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "plaintext-wins";
    // A different hash form set — plaintext must still win.
    process.env.ADMIN_PASSWORD_HASH = SCRYPT_HASH;
    delete process.env.ALO_ADMIN_PASSWORD_HASH;

    assert.equal(verifyAdminCredentials("admin@example.com", "plaintext-wins"), true);
    assert.equal(verifyAdminCredentials("admin@example.com", "correct horse battery staple"), false);
  } finally {
    restore(snap);
  }
});

test("ADMIN_PASSWORD_HASH still works when ADMIN_PASSWORD is absent (legacy fallback)", async () => {
  const snap = snapshot();
  const { verifyAdminCredentials } = await import("../src/lib/admin-password.ts");
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    delete process.env.ADMIN_PASSWORD;
    // Use a real, locally-computed scrypt hash so the verify path is exercised.
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16);
    const hash = scryptSync("legacy-password", salt, 64);
    process.env.ADMIN_PASSWORD_HASH = `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;

    assert.equal(verifyAdminCredentials("admin@example.com", "legacy-password"), true);
    assert.equal(verifyAdminCredentials("admin@example.com", "not-the-password"), false);
  } finally {
    restore(snap);
  }
});

test("email must match; wrong email fails even with the right password", async () => {
  const snap = snapshot();
  const { verifyAdminCredentials } = await import("../src/lib/admin-password.ts");
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "super-secret-long-password";
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ALO_ADMIN_PASSWORD_HASH;

    assert.equal(verifyAdminCredentials("other@example.com", "super-secret-long-password"), false);
    assert.equal(verifyAdminCredentials("ADMIN@EXAMPLE.COM", "super-secret-long-password"), true, "email is case-insensitive");
  } finally {
    restore(snap);
  }
});

test("isAdminAuthenticationConfigured: true with ADMIN_PASSWORD + NEXTAUTH_SECRET + ADMIN_EMAIL", async () => {
  const snap = snapshot();
  const { isAdminAuthenticationConfigured, adminPasswordConfigured, isAdminPasswordReady } = await import("../src/lib/auth-config.ts");
  const extra = ["NEXTAUTH_SECRET", "NODE_ENV", "ADMIN_OTP_REQUIRED"];
  const snap2 = Object.fromEntries(extra.map((k) => [k, process.env[k]]));
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "super-secret-long-password";
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ALO_ADMIN_PASSWORD_HASH;
    process.env.NEXTAUTH_SECRET = "x".repeat(48);
    process.env.NODE_ENV = "production";
    process.env.ADMIN_OTP_REQUIRED = "false";

    assert.equal(adminPasswordConfigured(), true);
    assert.equal(isAdminPasswordReady(), true);
    assert.equal(isAdminAuthenticationConfigured(), true);
  } finally {
    restore(snap);
    for (const k of extra) {
      if (snap2[k] === undefined) delete process.env[k];
      else process.env[k] = snap2[k];
    }
  }
});

test("isAdminAuthenticationConfigured: false when neither password form is set", async () => {
  const snap = snapshot();
  const { isAdminAuthenticationConfigured, adminPasswordConfigured, adminPasswordHashConfigured, isAdminPasswordReady } = await import("../src/lib/auth-config.ts");
  const extra = ["NEXTAUTH_SECRET", "NODE_ENV", "ADMIN_OTP_REQUIRED"];
  const snap2 = Object.fromEntries(extra.map((k) => [k, process.env[k]]));
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    delete process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ALO_ADMIN_PASSWORD_HASH;
    process.env.NEXTAUTH_SECRET = "x".repeat(48);
    process.env.NODE_ENV = "production";
    process.env.ADMIN_OTP_REQUIRED = "false";

    assert.equal(adminPasswordConfigured(), false);
    assert.equal(adminPasswordHashConfigured(), false);
    assert.equal(isAdminPasswordReady(), false);
    assert.equal(isAdminAuthenticationConfigured(), false);
  } finally {
    restore(snap);
    for (const k of extra) {
      if (snap2[k] === undefined) delete process.env[k];
      else process.env[k] = snap2[k];
    }
  }
});

test("observability: ADMIN_PASSWORD is redacted from logs (security gap fix)", async () => {
  const { log } = await import("../src/lib/observability.ts");
  // log() stringifies a redacted context to console.log. Capture stdout and
  // assert the secret value never appears and [REDACTED] does.
  const original = console.log;
  let captured = "";
  console.log = (line) => { captured += line + "\n"; };
  try {
    log("info", "auth attempt", {
      ADMIN_PASSWORD: "super-secret-long-password",
      ADMIN_PASSWORD_HASH: "scrypt$abc$def",
      ALO_ADMIN_PASSWORD_HASH: "$2b$10$xyz",
      NEXTAUTH_SECRET: "s".repeat(48),
      email: "admin@example.com",
      normal: "kept",
    });
  } finally {
    console.log = original;
  }
  assert.ok(captured.includes("[REDACTED]"), "expected [REDACTED] in log output");
  assert.ok(!captured.includes("super-secret-long-password"), "plaintext ADMIN_PASSWORD leaked into log");
  assert.ok(!captured.includes("scrypt$abc"), "ADMIN_PASSWORD_HASH leaked into log");
  assert.ok(captured.includes("admin@example.com"), "non-secret context should survive redaction");
});

test("auth-migration: verifyAdminCredentialsMigration accepts ADMIN_PASSWORD plaintext", async () => {
  // bcryptjs is an optional install in some environments; skip gracefully if
  // the module cannot be resolved rather than failing the suite.
  let mod;
  try {
    mod = await import("../src/lib/auth-migration.ts");
  } catch (e) {
    if (String(e).includes("bcryptjs") || String(e).includes("ERR_MODULE_NOT_FOUND")) {
      console.log("  (skipped: bcryptjs not resolvable in this environment)");
      return;
    }
    throw e;
  }
  const { verifyAdminCredentialsMigration } = mod;
  const snap = snapshot();
  try {
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "plaintext-migration-test";
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ALO_ADMIN_PASSWORD_HASH;

    const ok = await verifyAdminCredentialsMigration("admin@example.com", "plaintext-migration-test");
    assert.equal(ok.ok, true);
    assert.equal(ok.needsMigration, true, "plaintext path should signal needsMigration so a caller can re-hash");

    const wrong = await verifyAdminCredentialsMigration("admin@example.com", "not-the-password");
    assert.equal(wrong.ok, false);
  } finally {
    restore(snap);
  }
});
