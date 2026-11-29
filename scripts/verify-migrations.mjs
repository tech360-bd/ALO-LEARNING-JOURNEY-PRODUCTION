import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsRoot = path.join(root, "prisma", "migrations");
const schemaPath = path.join(root, "prisma", "schema.prisma");
const lockPath = path.join(migrationsRoot, "migration_lock.toml");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function sorted(values) {
  return [...values].sort();
}

function normalizeType(value) {
  return value.replace(/\s+/g, "").toUpperCase();
}

function parseColumns(value) {
  return value.split(",").map((column) => column.trim().replace(/`/g, "").split(/\s+/)[0]);
}

const PRISMA_REFERENTIAL_ACTIONS = new Map([
  ["Cascade", "CASCADE"],
  ["Restrict", "RESTRICT"],
  ["SetNull", "SET NULL"],
  ["NoAction", "NO ACTION"],
  ["SetDefault", "SET DEFAULT"],
]);
const SQL_REFERENTIAL_ACTION = "(SET\\s+NULL|SET\\s+DEFAULT|NO\\s+ACTION|RESTRICT|CASCADE)";

function normalizeAction(value) {
  return value.replace(/\s+/g, " ").toUpperCase();
}

// Prisma schema strings use backslash escapes (\\, \", \n, ...).
function unescapePrismaString(value) {
  return value.replace(/\\(.)/g, (_, char) => ({ n: "\n", r: "\r", t: "\t" })[char] ?? char);
}

// MySQL string-literal content: '' and backslash escapes.
function unescapeSqlString(value) {
  return value.replace(/''|\\(.)/g, (match, char) => (match === "''" ? "'" : ({ 0: "\0", n: "\n", r: "\r", t: "\t", Z: "\x1a" })[char] ?? char));
}

function readMigration(directory) {
  const sql = readFileSync(path.join(migrationsRoot, directory, "migration.sql"), "utf8");
  const executableSql = sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*--.*$/gm, " ");
  const tableDefinitions = [...executableSql.matchAll(
    /CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?`([^`]+)`\s*\(([\s\S]*?)\)\s+DEFAULT\s+CHARACTER/gi,
  )].map((match) => ({
    ifNotExists: Boolean(match[1]),
    name: match[2],
    body: match[3],
  }));
  // Prisma-generated migrations declare foreign keys in separate statements.
  const alterForeignKeys = [...executableSql.matchAll(new RegExp(
    `ALTER\\s+TABLE\\s+\`([^\`]+)\`\\s+ADD\\s+CONSTRAINT\\s+\`[^\`]+\`\\s+FOREIGN\\s+KEY\\s*\\(([^)]+)\\)\\s+REFERENCES\\s+\`([^\`]+)\`\\s*\\(([^)]+)\\)\\s+ON\\s+DELETE\\s+${SQL_REFERENTIAL_ACTION}`,
    "gi",
  ))].map((match) => ({
    table: match[1],
    fields: parseColumns(match[2]),
    targetTable: match[3],
    references: parseColumns(match[4]),
    onDelete: normalizeAction(match[5]),
  }));
  const alterStatements = [...executableSql.matchAll(/ALTER\s+TABLE\s+`([^`]+)`([\s\S]*?);/gi)];
  const alterColumns = alterStatements.flatMap((statement) => [...statement[2].matchAll(/ADD\s+COLUMN\s+`([^`]+)`\s+([A-Z]+(?:\([^)]*\))?)\s+(NULL|NOT\s+NULL)/gi)].map((column) => ({
    table: statement[1], name: column[1], type: normalizeType(column[2]), nullable: /^NULL$/i.test(column[3]),
  })));
  const alterIndexes = alterStatements.flatMap((statement) => [...statement[2].matchAll(/ADD\s+(UNIQUE\s+)?INDEX\s+`[^`]+`\s*\(([^)]+)\)/gi)].map((index) => ({
    table: statement[1], kind: index[1] ? 'UNIQUE' : 'INDEX', fields: parseColumns(index[2]),
  })));
  // String literals (e.g. JSON defaults like '["chat"]') are data, not SQL: blank
  // them before the destructive-statement and identifier-quoting heuristics.
  const sqlWithoutLiterals = executableSql.replace(/'(?:[^'\\]|\\.|'')*'/g, "''");
  return { sql, executableSql, sqlWithoutLiterals, tableDefinitions, alterForeignKeys, alterColumns, alterIndexes };
}

function parsePrismaModels(schema) {
  const blocks = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
  const modelNames = new Set(blocks.map((match) => match[1]));
  const scalarTypes = new Set(["String", "Int", "BigInt", "Float", "Decimal", "Boolean", "DateTime", "Json", "Bytes"]);
  const defaultSqlTypes = new Map([
    ["String", "VARCHAR(191)"],
    ["Int", "INTEGER"],
    ["BigInt", "BIGINT"],
    ["Float", "DOUBLE"],
    ["Decimal", "DECIMAL(65,30)"],
    ["Boolean", "BOOLEAN"],
    ["DateTime", "DATETIME(3)"],
    ["Json", "JSON"],
    ["Bytes", "LONGBLOB"],
  ]);
  const models = new Map();
  const modelToTable = new Map();

  for (const match of blocks) {
    const name = match[1];
    const body = match[2];
    const table = body.match(/^\s{2}@@map\("([^"]+)"\)/m)?.[1] ?? name;
    const model = { name, table, columns: new Map(), optionalFields: new Set(), dbGeneratedDefaults: new Map(), indexes: new Set(), relations: [] };
    modelToTable.set(name, table);

    for (const line of body.split(/\r?\n/)) {
      const relation = line.match(/^\s{2}\w+\s+(\w+)(\?)?\s+@relation\(([^)]*)\)/);
      if (relation) {
        const fields = relation[3].match(/\bfields:\s*\[([^\]]+)\]/)?.[1];
        const references = relation[3].match(/\breferences:\s*\[([^\]]+)\]/)?.[1];
        if (fields && references) {
          model.relations.push({
            fields: parseColumns(fields),
            targetModel: relation[1],
            references: parseColumns(references),
            onDelete: PRISMA_REFERENTIAL_ACTIONS.get(relation[3].match(/\bonDelete:\s*(\w+)/)?.[1] ?? "") ?? null,
            optionalRelation: Boolean(relation[2]),
          });
        }
      }

      const field = line.match(/^\s{2}(\w+)\s+(\w+)(\[\])?(\?)?(.*)$/);
      if (field && !field[3] && scalarTypes.has(field[2])) {
        const [, fieldName, type, , optional, rawAttributes] = field;
        const attributes = rawAttributes.split("//", 1)[0];
        if (optional) model.optionalFields.add(fieldName);
        const generated = attributes.match(/@default\(\s*dbgenerated\(\s*"((?:[^"\\]|\\.)*)"\s*\)\s*\)/);
        if (generated) model.dbGeneratedDefaults.set(fieldName, unescapePrismaString(generated[1]));
        const native = attributes.match(/@db\.(\w+)(?:\(([^)]*)\))?/);
        const sqlType = native
          ? `${native[1].toUpperCase()}${native[2] ? `(${native[2].replace(/\s+/g, "")})` : ""}`
          : defaultSqlTypes.get(type);
        assert(sqlType, `No static MySQL type mapping for ${name}.${fieldName} (${type}).`);
        model.columns.set(fieldName, normalizeType(sqlType));
        if (/@id\b/.test(attributes)) model.indexes.add(`PRIMARY:${fieldName}`);
        if (/@unique\b/.test(attributes)) model.indexes.add(`UNIQUE:${fieldName}`);
      }

      const modelIndex = line.match(/^\s{2}@@(index|unique)\s*\(\s*\[([^\]]+)\]/);
      if (modelIndex) {
        const kind = modelIndex[1] === "unique" ? "UNIQUE" : "INDEX";
        model.indexes.add(`${kind}:${parseColumns(modelIndex[2]).join(",")}`);
      }
    }
    // Prisma's default onDelete follows the relation's referential arity: RESTRICT
    // when any foreign-key scalar is required, SET NULL only when the relation and
    // all of its scalars are optional (psl referential_arity/default_on_delete_action).
    for (const relation of model.relations) {
      if (relation.onDelete) continue;
      const scalarsOptional = relation.fields.every((field) => model.optionalFields.has(field));
      relation.onDelete = relation.optionalRelation && scalarsOptional ? "SET NULL" : "RESTRICT";
    }
    models.set(name, model);
  }

  return { models, modelToTable };
}

function parseSqlTable(tableDefinition) {
  const columns = new Map();
  const notNull = new Set();
  const expressionDefaults = new Map();
  const indexes = new Set();
  const relations = [];

  for (const line of tableDefinition.body.split(/\r?\n/)) {
    const column = line.match(/^\s*`([^`]+)`\s+([A-Z]+(?:\s*\([^)]*\))?)(?=\s|$)/i);
    if (column) {
      columns.set(column[1], normalizeType(column[2]));
      if (/\bNOT\s+NULL\b/i.test(line)) notNull.add(column[1]);
      if (/\bDEFAULT\s*\(/i.test(line)) {
        const literal = line.match(/\bDEFAULT\s*\(\s*'((?:[^'\\]|\\.|'')*)'\s*\)/i);
        expressionDefaults.set(column[1], literal ? { value: unescapeSqlString(literal[1]) } : { value: null, line: line.trim() });
      }
    }

    const primary = line.match(/^\s*PRIMARY\s+KEY\s*\(([^)]+)\)/i);
    if (primary) indexes.add(`PRIMARY:${parseColumns(primary[1]).join(",")}`);

    const secondary = line.match(/^\s*(UNIQUE\s+)?INDEX\s+`[^`]+`\s*\(([^)]+)\)/i);
    if (secondary) indexes.add(`${secondary[1] ? "UNIQUE" : "INDEX"}:${parseColumns(secondary[2]).join(",")}`);

  }

  for (const foreignKey of tableDefinition.body.matchAll(
    new RegExp(`FOREIGN\\s+KEY\\s*\\(([^)]+)\\)\\s+REFERENCES\\s+\`([^\`]+)\`\\s*\\(([^)]+)\\)\\s+ON\\s+DELETE\\s+${SQL_REFERENTIAL_ACTION}`, "gi"),
  )) {
    relations.push({
      fields: parseColumns(foreignKey[1]),
      targetTable: foreignKey[2],
      references: parseColumns(foreignKey[3]),
      onDelete: normalizeAction(foreignKey[4]),
    });
  }

  return { columns, notNull, expressionDefaults, indexes, relations };
}

const schema = readFileSync(schemaPath, "utf8");
assert(/datasource\s+db\s*\{[\s\S]*?provider\s*=\s*"mysql"/m.test(schema), "Prisma datasource must remain MySQL.");
const { models: modelSpecs, modelToTable } = parsePrismaModels(schema);
const models = [...modelSpecs.keys()];
// ALO models are declared before the MarketingOS banner; the MarketingOS models
// (PR #27) after it. Both counts are part of the reviewed contract.
const marketingOsMarker = schema.indexOf("MarketingOS / AI-workforce models");
assert(marketingOsMarker > 0, "The MarketingOS section banner is missing from prisma/schema.prisma.");
const modelOffsets = new Map([...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => [match[1], match.index]));
const aloModels = models.filter((name) => modelOffsets.get(name) < marketingOsMarker);
const marketingOsModels = models.filter((name) => modelOffsets.get(name) > marketingOsMarker);
assert(aloModels.length === 61, `Expected 61 ALO Prisma models; found ${aloModels.length}.`);
assert(marketingOsModels.length === 119, `Expected 119 MarketingOS Prisma models; found ${marketingOsModels.length}.`);
assert(models.length === 180, `Expected 180 Prisma models; found ${models.length}.`);
assert(new Set(models).size === models.length, "Duplicate Prisma model names found.");
assert(models.includes("Lead") && models.includes("MarketingLead"), "Admissions Lead and MarketingLead must remain separate models.");

const admissionsLead = schema.match(/^model\s+Lead\s*\{([\s\S]*?)^\}/m)?.[1] ?? "";
const marketingLead = schema.match(/^model\s+MarketingLead\s*\{([\s\S]*?)^\}/m)?.[1] ?? "";
assert(/companyId\s+String/.test(admissionsLead) && /company\s+Company\s+@relation/.test(admissionsLead), "Admissions Lead must retain its company relation.");
assert(/name\s+String/.test(marketingLead) && !/companyId\s+String/.test(marketingLead), "MarketingLead must not reuse the admissions tenant relation.");
const otpRequest = schema.match(/^model\s+OtpRequest\s*\{([\s\S]*?)^\}/m)?.[1] ?? "";
assert(/recipientHash\s+String/.test(otpRequest) && /recipientLabel\s+String/.test(otpRequest) && /codeHash\s+String/.test(otpRequest), "OtpRequest must store only keyed hashes and masked recipient labels.");
assert(!/^\s*(?:recipient|code)\s+String\b/m.test(otpRequest), "OtpRequest must not persist raw recipients or OTP codes.");
const avatarVideo = schema.match(/^model\s+AvatarVideo\s*\{([\s\S]*?)^\}/m)?.[1] ?? "";
assert(/onDelete:\s*Restrict/.test(avatarVideo), "Deleting an avatar must not cascade-delete its videos.");

const directories = readdirSync(migrationsRoot).filter((name) => /^\d{14}_/.test(name)).sort();
const expectedDirectories = [
  "20261001000000_initial_baseline",
  "20261007000000_human_avatar_ownership",
  "20261010000000_admissions_crm_quotes",
  "20261010000001_admin_otp_challenges",
  "20261018000000_v2_additive_mysql_tables",
  "20261111000000_marketingos_workforce_tables",
  "20261123000000_alo_master_catalog_registries",
  "20261124000000_social_publish_claims",
  "20261125000000_super_admin_omni_selfheal",
  "20261128000000_learning_journey_production_os",
  "20261128000000_marketplace_and_business_directory",
];
assert(JSON.stringify(directories) === JSON.stringify(expectedDirectories), "Migration directories differ from the reviewed eleven-migration MySQL chain.");
assert(readFileSync(lockPath, "utf8").trim() === 'provider = "mysql"', "Migration lock provider is not exactly MySQL.");

const addedModels = new Set([
  "Client", "Project", "Invoice", "MarketingCampaign", "MarketingLead",
  "OtpRequest", "VoiceGeneration", "AudioTranscription", "HumanAvatar", "AvatarVideo",
]);
const productionOsModels = new Set([
  "ProductionProject", "ResearchSource", "EducationalClaim", "ProductionScript",
  "ScriptVersion", "ProductionStoryboard", "StoryboardScene", "PresenterConsent",
  "ProductionMediaAsset", "MediaAssetVersion", "VideoTranscript", "VideoClip",
  "ThumbnailAsset", "VideoSeoRecord", "ChildSafetyReview", "PublishingQueueItem",
  "ProductionJob", "OrganicGrowthExperiment", "PlatformAnalyticsRecord",
]);
const admissionsModels = new Set(["Lead", "LeadActivity", "Quotation", "QuotationItem"]);
const otpModels = new Set(["AdminOtpChallenge"]);
// Super Admin command center / omni-router / self-healing / run timelines
// (additive).
const superAdminModels = new Set([
  "SuperAdminConversation", "SuperAdminMessage", "SuperAdminAction",
  "SelfHealFinding", "SelfHealLearning", "OmniProviderHealth", "OmniRouterState",
  "SuperAdminRun", "SuperAdminRunEvent",
]);
// ALO master catalog registries (additive; migration 20261123000000).
const catalogModels = new Set([
  "OrganisationDepartment", "SkillAssignment", "IntegrationRecord",
  "MonitoredSite", "WebCheckResult", "WorkforceDailyMetric",
]);
// Marketing & Business Marketplace (additive; migration 20261128000000_marketplace).
const marketplaceModels = new Set([
  "MarketplaceProvider", "MarketplaceProject", "MarketplaceProjectAccess",
  "MarketplaceConnection", "MarketplaceAuditLog",
]);
const expectedByMigration = new Map([
  ["20261001000000_initial_baseline", { expected: aloModels.filter((name) => !addedModels.has(name) && !admissionsModels.has(name) && !otpModels.has(name) && !productionOsModels.has(name)), extra: ["_FamilyProfileToFamilyProject"], baseline: true }],
  ["20261007000000_human_avatar_ownership", { models: ["HumanAvatar", "AvatarVideo"] }],
  ["20261010000000_admissions_crm_quotes", { models: [...admissionsModels] }],
  ["20261010000001_admin_otp_challenges", { models: [...otpModels] }],
  ["20261018000000_v2_additive_mysql_tables", { models: ["Client", "Project", "Invoice", "MarketingCampaign", "MarketingLead", "OtpRequest", "VoiceGeneration", "AudioTranscription"] }],
  ["20261111000000_marketingos_workforce_tables", { models: marketingOsModels.filter((name) => !superAdminModels.has(name) && !catalogModels.has(name) && !marketplaceModels.has(name)) }],
  ["20261123000000_alo_master_catalog_registries", { models: [...catalogModels] }],
  ["20261124000000_social_publish_claims", { models: [], alterOnly: true }],
  ["20261125000000_super_admin_omni_selfheal", { models: [...superAdminModels] }],
  ["20261128000000_learning_journey_production_os", { models: [...productionOsModels] }],
  ["20261128000000_marketplace_and_business_directory", { models: [...marketplaceModels] }],
]);

const createdTables = new Set();
const sqlSchemas = new Map();
for (const directory of directories) {
  const parsed = readMigration(directory);
  const contract = expectedByMigration.get(directory);
  const expectedModels = contract.models ?? contract.expected;
  assert(parsed.tableDefinitions.length > 0 || contract.alterOnly, `${directory} contains no CREATE TABLE statements.`);
  const actualTables = parsed.tableDefinitions.map((table) => table.name);
  assert(new Set(actualTables).size === actualTables.length, `${directory} creates a table more than once.`);
  assert(JSON.stringify(sorted(actualTables.filter((table) => table !== "_FamilyProfileToFamilyProject"))) === JSON.stringify(sorted(expectedModels.map((name) => modelToTable.get(name)))), `${directory} model table set differs from its reviewed contract.`);

  for (const tableDefinition of parsed.tableDefinitions) {
    const { name, ifNotExists } = tableDefinition;
    assert(!createdTables.has(name), `Table ${name} is created more than once in the migration chain.`);
    createdTables.add(name);
    if (contract.baseline) assert(ifNotExists, `Baseline table ${name} is not guarded by CREATE TABLE IF NOT EXISTS.`);
    else assert(!ifNotExists, `${directory} must fail closed if a purportedly new table already exists.`);
    sqlSchemas.set(name, parseSqlTable(tableDefinition));
  }
  for (const foreignKey of parsed.alterForeignKeys) {
    const table = sqlSchemas.get(foreignKey.table);
    assert(table, `${directory} adds a foreign key to unknown table ${foreignKey.table}.`);
    const { table: _owner, ...relation } = foreignKey;
    table.relations.push(relation);
  }
  for (const column of parsed.alterColumns) {
    const table = sqlSchemas.get(column.table);
    assert(table, `${directory} adds a column to unknown table ${column.table}.`);
    assert(!table.columns.has(column.name), `${directory} adds duplicate column ${column.table}.${column.name}.`);
    table.columns.set(column.name, column.type);
    if (!column.nullable) table.notNull.add(column.name);
  }
  for (const index of parsed.alterIndexes) {
    const table = sqlSchemas.get(index.table);
    assert(table, `${directory} adds an index to unknown table ${index.table}.`);
    table.indexes.add(`${index.kind}:${index.fields.join(",")}`);
  }

  assert(
    !/\b(?:DROP\s+\w+|TRUNCATE(?:\s+TABLE)?|DELETE\s+FROM|RENAME\s+TABLE)\b|\bALTER\s+TABLE\b[\s\S]*?\bDROP\b/i.test(parsed.sqlWithoutLiterals),
    `${directory} contains a destructive SQL operation.`,
  );
  assert(!/\bPRAGMA\b|\bAUTOINCREMENT\b|"(?:HumanAvatar|AvatarVideo|\w+)"/i.test(parsed.sqlWithoutLiterals), `${directory} contains SQLite-specific syntax or double-quoted identifiers.`);
  // Prisma renders dbgenerated("(_utf8mb4\\'[]\\')") verbatim, which MySQL cannot parse.
  assert(!/_utf8mb4\\'/i.test(parsed.executableSql), `${directory} contains a Prisma-rendered default such as (_utf8mb4\\'[]\\'); write it as DEFAULT ('[]').`);
  if (contract.extra) {
    assert(contract.extra.every((table) => actualTables.includes(table)), `${directory} is missing the implicit family-project relation table.`);
  }
}

const expectedTables = [...modelSpecs.values()].map((model) => model.table).concat("_FamilyProfileToFamilyProject");
assert(JSON.stringify(sorted([...createdTables])) === JSON.stringify(sorted(expectedTables)), "Migration chain does not create exactly all model tables plus the implicit relation table.");

// MySQL refuses ON DELETE SET NULL on a NOT NULL column (error 1830) when the
// migration runs; SQLite never checked this, so catch it before a real database.
// It happens when an optional Prisma relation (`Model?`, default SetNull) sits on
// a required scalar field.
for (const [table, definition] of sqlSchemas) {
  for (const relation of definition.relations) {
    if (relation.onDelete !== "SET NULL") continue;
    const required = relation.fields.filter((field) => definition.notNull.has(field));
    assert(
      required.length === 0,
      `${table}.${required.join(",")} is NOT NULL but its foreign key uses ON DELETE SET NULL; MySQL rejects this (error 1830). Make the relation required with an explicit onDelete, or make the field optional.`,
    );
  }
}

let checkedColumns = 0;
let checkedDefaults = 0;
for (const model of modelSpecs.values()) {
  const actual = sqlSchemas.get(model.table);
  assert(actual, `Missing migration table for Prisma model ${model.name}.`);
  const expectedColumnNames = sorted([...model.columns.keys()]);
  const actualColumnNames = sorted([...actual.columns.keys()]);
  assert(JSON.stringify(actualColumnNames) === JSON.stringify(expectedColumnNames), `${model.name} column names differ between Prisma schema and MySQL migrations.`);
  for (const [column, expectedType] of model.columns) {
    const actualType = actual.columns.get(column);
    assert(actualType === expectedType, `${model.name}.${column} has SQL type ${actualType}; schema expects ${expectedType}.`);
    checkedColumns++;
  }
  // MySQL 8 hands an expression default back to Prisma as the printed expression
  // passed through String::print (sql/dd/dd_table.cc, convert_and_print), so
  // DEFAULT ('[]') is introspected as (_utf8mb4\'[]\'). Prisma's drift check
  // compares that text with the schema's dbgenerated() string, so the schema
  // has to use exactly that spelling or every diff reports the column.
  assert(
    JSON.stringify(sorted([...actual.expressionDefaults.keys()])) === JSON.stringify(sorted([...model.dbGeneratedDefaults.keys()])),
    `${model.name}: dbgenerated() defaults in schema.prisma (${sorted([...model.dbGeneratedDefaults.keys()]).join(", ") || "none"}) and expression defaults in the migrations (${sorted([...actual.expressionDefaults.keys()]).join(", ") || "none"}) differ.`,
  );
  for (const [column, expression] of actual.expressionDefaults) {
    assert(expression.value !== null, `${model.table}.${column}: only string-literal expression defaults are verified (${expression.line}).`);
    assert(/^[\x20-\x7e]*$/.test(expression.value) && !/['\\]/.test(expression.value), `${model.table}.${column}: the default '${expression.value}' needs quote/backslash/non-ASCII escaping; confirm the introspected form on a real MySQL 8 first.`);
    const introspected = `(_utf8mb4\\'${expression.value}\\')`;
    const declared = model.dbGeneratedDefaults.get(column);
    const psl = (value) => value.replace(/[\\"]/g, (char) => `\\${char}`);
    assert(
      declared === introspected,
      `${model.name}.${column} must be @default(dbgenerated("${psl(introspected)}")), the form MySQL 8 reports for DEFAULT ('${expression.value}'); found dbgenerated("${psl(declared)}"). Any other spelling shows up as drift in prisma migrate diff.`,
    );
    checkedDefaults++;
  }
  assert(JSON.stringify(sorted([...actual.indexes])) === JSON.stringify(sorted([...model.indexes])), `${model.name} indexes/uniques/primary key differ between schema and migrations.`);
  const expectedRelations = model.relations.map((relation) => ({
    fields: relation.fields.join(","),
    targetTable: modelToTable.get(relation.targetModel),
    references: relation.references.join(","),
    onDelete: relation.onDelete,
  })).map((relation) => JSON.stringify(relation)).sort();
  const actualRelations = actual.relations.map((relation) => ({ ...relation, fields: relation.fields.join(","), references: relation.references.join(",") }))
    .map((relation) => JSON.stringify(relation)).sort();
  assert(JSON.stringify(actualRelations) === JSON.stringify(expectedRelations), `${model.name} foreign keys differ between Prisma schema and MySQL migrations.`);
}

const familyJoin = sqlSchemas.get("_FamilyProfileToFamilyProject");
assert(familyJoin, "Implicit FamilyProfile/FamilyProject relation table is missing.");
assert(JSON.stringify(sorted([...familyJoin.columns.keys()])) === JSON.stringify(["A", "B"]), "Implicit family relation table columns must be exactly A and B.");
assert(familyJoin.columns.get("A") === "VARCHAR(191)" && familyJoin.columns.get("B") === "VARCHAR(191)", "Implicit family relation columns must use VARCHAR(191).");
assert(JSON.stringify(sorted([...familyJoin.indexes])) === JSON.stringify(sorted(["UNIQUE:A,B", "INDEX:B"])), "Implicit family relation indexes do not match Prisma's implicit many-to-many contract.");
assert(familyJoin.relations.length === 2 && familyJoin.relations.every((relation) => relation.onDelete === "CASCADE"), "Implicit family relation foreign keys must preserve Prisma's cascade semantics.");

const avatarMigration = readMigration("20261007000000_human_avatar_ownership").executableSql;
assert(/REFERENCES\s+`HumanAvatar`\s*\(`id`\)\s+ON\s+DELETE\s+RESTRICT/i.test(avatarMigration), "AvatarVideo FK must restrict deletion to preserve associated video records.");

console.log(`PASS: ${models.length} Prisma models, ${checkedColumns} scalar column types, indexes, unique constraints, primary keys, foreign keys, and one implicit relation table match eleven additive MySQL migrations; ${checkedDefaults} TEXT expression defaults use the form MySQL 8 reports to Prisma; no destructive SQL found.`);
