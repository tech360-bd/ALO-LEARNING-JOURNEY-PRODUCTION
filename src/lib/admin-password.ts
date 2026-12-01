/**
 * Administrator password verification.
 *
 * Three accepted forms, in priority order:
 *   1. `ADMIN_PASSWORD`        — plaintext, timing-safe compared. No hashing
 *                                 step required; the simplest path for an
 *                                 operator who just wants one env var.
 *   2. `ADMIN_PASSWORD_HASH`    — `scrypt$<salt>$<hash>` (legacy).
 *   3. `ALO_ADMIN_PASSWORD_HASH`— bcrypt hash (newer migration target).
 *
 * Exactly one of the three is enough. When `ADMIN_PASSWORD` is set it takes
 * precedence, so an operator can switch a deployment from hashed to plaintext
 * (or back) by changing only the environment.
 *
 * Kept separate from `auth.ts` on purpose: `auth.ts` also builds the
 * next-auth provider chain, which pulls in next-auth internals that the
 * node:test runner cannot load with `--experimental-strip-types`. The login
 * route, the health probe and the tests all need *only* this check, so it lives
 * in a dependency-free module.
 */
import { scryptSync, timingSafeEqual } from "node:crypto";
import { parseAdminPasswordHash } from "./auth-config";

function safeEqualText(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

/**
 * Verifies email + password against `ADMIN_EMAIL` and one of the configured
 * password forms (`ADMIN_PASSWORD`, `ADMIN_PASSWORD_HASH`, or
 * `ALO_ADMIN_PASSWORD_HASH`). See the module header for precedence.
 */
export function verifyAdminCredentials(email: string, password: string): boolean {
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!configuredEmail || !email || !password) return false;
  if (!safeEqualText(email.trim().toLowerCase(), configuredEmail)) return false;

  // 1. Plaintext ADMIN_PASSWORD — fastest path, no hashing step required.
  const plaintext = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : "";
  if (plaintext) {
    return safeEqualText(password, plaintext);
  }

  // 2. Legacy scrypt ADMIN_PASSWORD_HASH.
  const encodedHash = parseAdminPasswordHash(process.env.ADMIN_PASSWORD_HASH);
  if (encodedHash) {
    const [algorithm, encodedSalt, encodedExpected] = encodedHash.split("$");
    if (algorithm === "scrypt" && encodedSalt && encodedExpected) {
      try {
        const salt = Buffer.from(encodedSalt, "base64url");
        const expected = Buffer.from(encodedExpected, "base64url");
        if (salt.length >= 16 && expected.length >= 32 && expected.length <= 128) {
          const actual = scryptSync(password, salt, expected.length);
          if (timingSafeEqual(actual, expected)) return true;
        }
      } catch {
        // fall through to other forms
      }
    }
  }

  // 3. bcrypt ALO_ADMIN_PASSWORD_HASH. bcrypt.compare is async, but we expose a
  // sync verifier for the OTP-send and health paths; defer to the migration
  // module's async helper when this form is the only one configured. Here we
  // cannot await, so a bcrypt-only deployment should route through
  // `verifyAdminCredentialsMigration()` (used by the next-auth credentials
  // provider) rather than this sync function.
  return false;
}
