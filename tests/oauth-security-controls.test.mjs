import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const http = await import(root + "/src/lib/provider-http.ts");
const vault = await import(root + "/src/lib/vault.ts");
const pkce = await import(root + "/src/lib/pkce.ts");

test("SSRF: provider-http rejects loopback, private, and metadata hosts", async () => {
  const bad = [
    "http://127.0.0.1:8080/x",
    "https://localhost/x",
    "http://10.0.0.5/x",
    "http://192.168.1.1/x",
    "http://169.254.169.254/latest/meta-data/",
    "https://[::1]/x",
  ];
  for (const url of bad) {
    let failed = false;
    try {
      const r = await http.requestProviderJson(url, { timeoutMs: 2000 });
      // If it returns, it must not have reached a private host.
      failed = r.status > 0;
    } catch {
      failed = false; // threw = refused, which is correct
    }
    assert.equal(failed, false, `${url} must be refused`);
  }
});

test("SSRF: non-HTTPS provider URLs are refused", async () => {
  let refused = false;
  try { await http.requestProviderJson("http://example.com/x", { timeoutMs: 2000 }); }
  catch { refused = true; }
  assert.equal(refused, true);
});

test("vault: AES-256-GCM round-trips and produces a unique ciphertext per call", () => {
  const a = vault.encryptSecret("super-secret-token-value");
  const b = vault.encryptSecret("super-secret-token-value");
  assert.notEqual(a.ciphertext, b.ciphertext, "same plaintext must not produce identical ciphertext (random IV)");
  assert.equal(vault.decryptSecret(a.ciphertext), "super-secret-token-value");
  assert.ok(!a.ciphertext.includes("super-secret"), "ciphertext must not contain plaintext");
});

test("vault: tampered ciphertext is rejected, not silently decrypted", () => {
  // Envelope format: "<keyVersion>:<iv-b64>:<ciphertext-b64>:<authTag-b64>"
  const { ciphertext } = vault.encryptSecret("value-123");
  const parts = ciphertext.split(":");
  assert.equal(parts.length, 4, "envelope must be 4 colon-separated parts");
  // Flip the ciphertext, keep a valid-length auth tag: GCM must refuse it.
  const flipped = Buffer.from(parts[2], "base64");
  flipped[0] = flipped[0] ^ 0xff;
  const tamperedCt = [parts[0], parts[1], flipped.toString("base64"), parts[3]].join(":");
  assert.throws(() => vault.decryptSecret(tamperedCt), "tampered ciphertext must not decrypt");
  // A tampered auth tag must also be refused.
  const tag = Buffer.from(parts[3], "base64");
  tag[0] = tag[0] ^ 0xff;
  const tamperedTag = [parts[0], parts[1], parts[2], tag.toString("base64")].join(":");
  assert.throws(() => vault.decryptSecret(tamperedTag), "tampered auth tag must not decrypt");
  // A wrong key version is refused rather than guessed.
  assert.throws(() => vault.decryptSecret(["99", parts[1], parts[2], parts[3]].join(":")));
});

test("vault: maskSecret never reveals the full secret", () => {
  const masked = vault.maskSecret("abcdefghijklmnop");
  assert.ok(!masked.includes("abcdefghijklmnop"));
  assert.ok(masked.length < "abcdefghijklmnop".length);
});

test("pkce: S256 challenge is deterministic, verifier is random, state compare is exact", () => {
  const v1 = pkce.generateCodeVerifier();
  const v2 = pkce.generateCodeVerifier();
  assert.notEqual(v1, v2);
  assert.equal(pkce.computeCodeChallenge(v1), pkce.computeCodeChallenge(v1));
  assert.notEqual(pkce.computeCodeChallenge(v1), pkce.computeCodeChallenge(v2));
  // base64url of SHA-256 is 43 chars
  assert.equal(pkce.computeCodeChallenge(v1).length, 43);
  const s = pkce.generateStateToken();
  assert.equal(pkce.validateStateToken(s, s), true);
  assert.equal(pkce.validateStateToken(s, s + "x"), false);
  assert.equal(pkce.validateStateToken(s, ""), false);
});
