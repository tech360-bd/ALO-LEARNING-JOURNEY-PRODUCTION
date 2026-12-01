/**
 * MySQL/migration guard: TEXT/BLOB default values.
 *
 * CI failed with a hard migration error that no existing test caught:
 *
 *   Migration name: 20261128000000_marketplace_and_business_directory
 *   Database error code: 1101
 *   BLOB, TEXT, GEOMETRY or JSON column 'retryConfig' can't have a default value
 *
 * MySQL (8.0.13+) and MariaDB (10.2.1+) reject a *literal* default on a
 * TEXT/BLOB/JSON column unless it is written as an expression default, i.e.
 * wrapped in parentheses. `DEFAULT '{}'` is invalid; `DEFAULT ('{}')` is valid.
 * Prisma emits the parenthesised form for `@default(dbgenerated("(_utf8mb4'…')"))`,
 * which is why every other JSON-holding TEXT column in this repo already uses it.
 *
 * This test reads the migration SQL directly, so it fails on a machine with no
 * database — exactly where the other migration checks cannot run.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "prisma", "migrations");

const TEXTUAL = /^(TEXT|TINYTEXT|MEDIUMTEXT|LONGTEXT|BLOB|TINYBLOB|MEDIUMBLOB|LONGBLOB)$/i;

/** Every `\`col\` TYPE ... DEFAULT <expr>` line in every migration file. */
function textualDefaultViolations() {
  const violations = [];
  for (const entry of readdirSync(migrationsDir)) {
    const dir = path.join(migrationsDir, entry);
    if (!statSync(dir).isDirectory()) continue;
    const file = path.join(dir, "migration.sql");
    const sql = readFileSync(file, "utf8");
    const lines = sql.split("\n");

    lines.forEach((line, index) => {
      // Column definitions look like: `name`  TEXT NOT NULL DEFAULT ('[]'),
      const match = /^\s*`([A-Za-z0-9_]+)`\s+([A-Za-z]+)\b(.*)$/.exec(line);
      if (!match) return;
      const [, column, type, rest] = match;
      if (!TEXTUAL.test(type)) return;

      const defaultIdx = rest.toUpperCase().indexOf("DEFAULT");
      if (defaultIdx === -1) return;

      const value = rest.slice(defaultIdx + "DEFAULT".length).trim();
      // Valid: a parenthesised expression, or a MySQL/MariaDB function call that
      // the server evaluates (CURRENT_TIMESTAMP) — never a bare string literal.
      const isExpression = value.startsWith("(");
      const isTemporal = /^(CURRENT_TIMESTAMP|NOW\(\)|UUID\(\))/i.test(value);
      if (isExpression || isTemporal) return;

      violations.push(
        `${entry}/migration.sql:${index + 1} — \`${column}\` ${type} uses a literal default (${value.slice(0, 40)}). ` +
          `MySQL error 1101: TEXT/BLOB columns need an expression default such as DEFAULT ('...').`,
      );
    });
  }
  return violations;
}

test("no migration gives a TEXT/BLOB column a literal default value", () => {
  assert.deepEqual(textualDefaultViolations(), []);
});

test("the guard actually detects the exact regression that broke CI", () => {
  // Guards against a silently-empty scan: the detector must flag the old line.
  const sample = "    `retryConfig`     TEXT NOT NULL DEFAULT '{}',\n";
  const match = /^\s*`([A-Za-z0-9_]+)`\s+([A-Za-z]+)\b(.*)$/.exec(sample.trimEnd());
  assert.ok(match, "sample must parse as a column definition");
  const [, column, type, rest] = match;
  assert.equal(column, "retryConfig");
  assert.equal(type, "TEXT");
  const value = rest.slice(rest.toUpperCase().indexOf("DEFAULT") + "DEFAULT".length).trim();
  assert.equal(value.startsWith("("), false, "the old form must be classified as invalid");

  // And the fixed form must pass.
  const fixed = "    `retryConfig`     TEXT NOT NULL DEFAULT ('{}'),";
  const fixedMatch = /^\s*`([A-Za-z0-9_]+)`\s+([A-Za-z]+)\b(.*)$/.exec(fixed);
  const fixedValue = fixedMatch[3]
    .slice(fixedMatch[3].toUpperCase().indexOf("DEFAULT") + "DEFAULT".length)
    .trim();
  assert.equal(fixedValue.startsWith("("), true, "the parenthesised form must be accepted");
});

test("MarketplaceConnection.retryConfig exists and is parenthesised", () => {
  const file = path.join(migrationsDir, "20261128000000_marketplace_and_business_directory", "migration.sql");
  const sql = readFileSync(file, "utf8");
  assert.match(sql, /`retryConfig`\s+TEXT\s+NOT NULL\s+DEFAULT\s+\('\{\}'\)/);
});

test("EXPECTED_MIGRATIONS matches the migration directories on disk", async () => {
  // CI's isolated-MySQL check compares applied rows against this list. Two
  // migrations were added without updating it, so every run failed on the
  // count while the schema itself applied cleanly.
  const { EXPECTED_MIGRATIONS } = await import("../scripts/verify-prisma-history.mjs");
  const onDisk = readdirSync(migrationsDir)
    .filter((entry) => statSync(path.join(migrationsDir, entry)).isDirectory())
    .sort();

  assert.deepEqual(
    [...EXPECTED_MIGRATIONS].sort(),
    onDisk,
    "scripts/verify-prisma-history.mjs EXPECTED_MIGRATIONS is out of sync with prisma/migrations/",
  );
});
