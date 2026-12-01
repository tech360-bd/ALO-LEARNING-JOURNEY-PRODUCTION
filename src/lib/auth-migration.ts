import { scryptSync, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { parseAdminPasswordHash } from "./auth-config";

function safeEqualText(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export async function verifyAdminCredentialsMigration(
  email: string,
  password: string
): Promise<{ ok: boolean; needsMigration?: boolean }> {
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  // Accept the escaped / .env-expanded forms as well; see auth-config.ts.
  const legacyHash = parseAdminPasswordHash(process.env.ADMIN_PASSWORD_HASH) ?? undefined;
  const newHash = process.env.ALO_ADMIN_PASSWORD_HASH;
  const plaintext = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : "";

  if (!configuredEmail || (!plaintext && !legacyHash && !newHash)) return { ok: false };
  if (email.trim().toLowerCase() !== configuredEmail) return { ok: false };

  // Plaintext ADMIN_PASSWORD takes precedence, matching verifyAdminCredentials().
  // needsMigration is set so a caller that wants to upgrade can re-hash on success.
  if (plaintext) {
    return { ok: safeEqualText(password, plaintext), needsMigration: true };
  }

  if (newHash) {
    const ok = await bcrypt.compare(password, newHash);
    if (ok) return { ok: true };
  }

  if (legacyHash && legacyHash.startsWith("scrypt$")) {
    const [, encodedSalt, encodedExpected] = legacyHash.split("$");
    try {
      const salt = Buffer.from(encodedSalt, "base64url");
      const expected = Buffer.from(encodedExpected, "base64url");
      const actual = scryptSync(password, salt, expected.length);
      if (timingSafeEqual(actual, expected)) {
        return { ok: true, needsMigration: true };
      }
    } catch {
      return { ok: false };
    }
  }

  return { ok: false };
}
