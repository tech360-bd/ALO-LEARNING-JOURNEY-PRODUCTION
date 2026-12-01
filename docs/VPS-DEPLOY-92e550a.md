# VPS Deploy — exact commands for release `92e550a` (2026-12-01)

Run these **on the server** (`alamin@100.94.234.101`). I cannot reach the VPS
from the build environment, so nothing here has been executed against
production. Every step says what it proves and how to undo it.

- **Current live release:** `e4d3a41` (`/api/health` echoes this as `releaseSha`)
- **Target release:** `92e550a` (`origin/main`)
- **Delta:** 44 files, +3614/−1127 — the social OAuth fixes, the admin sign-in
  doctor, and documentation.

---

## Step 0 — READ THIS BEFORE ANYTHING ELSE

**One migration file in this release was edited, so its checksum changed.**

| | |
|---|---|
| File | `prisma/migrations/20261128000000_marketplace_and_business_directory/migration.sql` |
| Old checksum (if the server applied the file *before* the fix) | `22692e38dc197f5b1b966bedf81992e24dc89a3535930dd57ad8dc2de4dd62b4` |
| New checksum (this release) | `c56da879e647c58ad3c714412fd57b3f9affffc71d79cba9235df7fba4e8370b` |
| What changed | `` `retryConfig` TEXT NOT NULL DEFAULT '{}' `` → `... DEFAULT ('{}')` |

I reproduced what `scripts/verify-prisma-history.mjs` does with a simulated
server history. Verified outcome:

- History where that migration is **not yet applied** → verification passes,
  `{"appliedCount":11,"pending":[]}` once applied. Nothing to do.
- History where it **was applied with the old checksum** → verification fails with
  `[history] ERROR: applied migration checksum does not match the exact release`,
  and `scripts/deploy-production.sh` **hard-stops** before touching anything.

**So: run Step 1 first.** If it reports the old checksum, do **not** "fix" it by
editing `_prisma_migrations` unless you accept the risk that `prisma migrate
deploy` may then attempt DDL against tables that already exist. On a database
where `MarketplaceConnection` already exists, the safest reconciliation is the
one in Step 1b.

---

## Step 1 — find out whether the edited migration is already applied

```bash
cd /home/alamin/alolabs-projects/ALO-LEARNING-JOURNEY-PRODUCTION
set -a; . ./.env; set +a

mysql -h "${MYSQL_HOST:-127.0.0.1}" -P "${MYSQL_PORT:-3306}" \
  -u "${MYSQL_USER:-learn_app_user}" -p"${MYSQL_PASSWORD}" "${MYSQL_DB:-learn_aloeducation}" \
  -N -B -e "
    SELECT migration_name, checksum, finished_at IS NOT NULL, rolled_back_at IS NULL
    FROM _prisma_migrations
    ORDER BY started_at, migration_name;"
```

Read the row named `20261128000000_marketplace_and_business_directory`:

| What you see | Meaning | Next |
|---|---|---|
| **No such row** | Not applied | Go to Step 2 — the deploy applies it correctly |
| Row with checksum **`c56da879…`** | Applied from the fixed file | Go to Step 2 — nothing to reconcile |
| Row with checksum **`22692e38…`** | Applied from the pre-fix file | **Do not run Step 2.** Use Step 1b |
| Row with `finished_at` NULL | A failed/partial migration | **Stop.** Restore from backup, then reconcile by hand |

### Step 1b — only if the row carries the OLD checksum `22692e38…`

The table already exists, so letting `migrate deploy` "apply" the file again
would re-run `CREATE TABLE`. Instead, record the checksum this release expects,
so history matches the file without any DDL:

```bash
# 1. Confirm the table really exists and already uses the corrected default:
mysql -h 127.0.0.1 -u "${MYSQL_USER}" -p"${MYSQL_PASSWORD}" "${MYSQL_DB}" \
  -N -B -e "SHOW CREATE TABLE MarketplaceConnection\G" | grep retryConfig
#   expected: retryConfig TEXT NOT NULL DEFAULT ('{}')

# 2. Only if step 1 printed DEFAULT ('{}'), update the recorded checksum:
mysql -h 127.0.0.1 -u "${MYSQL_USER}" -p"${MYSQL_PASSWORD}" "${MYSQL_DB}" -e "
  UPDATE _prisma_migrations
     SET checksum = 'c56da879e647c58ad3c714412fd57b3f9affffc71d79cba9235df7fba4e8370b'
   WHERE migration_name = '20261128000000_marketplace_and_business_directory';
  SELECT migration_name, checksum FROM _prisma_migrations
   WHERE migration_name = '20261128000000_marketplace_and_business_directory';"

# 3. Prove history now matches the release before deploying.
#    There is no npm alias for this; invoke it the way deploy-production.sh does,
#    by piping the same 4-column query into the verifier:
mysql -h 127.0.0.1 -u "${MYSQL_USER}" -p"${MYSQL_PASSWORD}" "${MYSQL_DB}" -N -B -e "
  SELECT migration_name, checksum,
         CASE WHEN finished_at IS NULL THEN 0 ELSE 1 END,
         CASE WHEN rolled_back_at IS NULL THEN 0 ELSE 1 END
  FROM _prisma_migrations ORDER BY started_at, migration_name;" \
| node scripts/verify-prisma-history.mjs /dev/stdin prisma/migrations
#    expect: {"appliedCount":11,"pending":[]}
```

> If step 1 does **not** print `DEFAULT ('{}')`, stop and tell me the output.
> The column would need an `ALTER TABLE ... MODIFY` and I will write that exact
> statement rather than guess.

---

## Step 2 — back up before changing anything

```bash
cd /home/alamin/alolabs-projects/ALO-LEARNING-JOURNEY-PRODUCTION
set -a; . ./.env; set +a
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p shared/.backups
mysqldump -h 127.0.0.1 -u "${MYSQL_USER}" -p"${MYSQL_PASSWORD}" \
  --single-transaction --routines --triggers --no-tablespaces \
  "${MYSQL_DB}" | gzip -9 > "shared/.backups/pre-92e550a-${STAMP}.sql.gz"
ls -lh "shared/.backups/pre-92e550a-${STAMP}.sql.gz"
zcat "shared/.backups/pre-92e550a-${STAMP}.sql.gz" | tail -c 200
```

The dump must end with a complete `-- Dump completed` line. If it is truncated,
the backup is not usable — do not continue.

---

## Step 3 — fetch and build the exact release

```bash
cd /home/alamin/alolabs-projects/ALO-LEARNING-JOURNEY-PRODUCTION

# Record the current good release so a rollback is possible.
git rev-parse HEAD            # expect e4d3a4113d8240b66e27b98183b93fd15b8d04d5

git fetch origin main
git checkout --force 92e550aff7c89e6965ee3032dd12ceec2dffc48e
git rev-parse HEAD            # expect 92e550aff7c89e6965ee3032dd12ceec2dffc48e

npm ci
npx prisma generate
npm run build
```

`npm run build` must print the standalone output and the release SHA. A build
failure here changes nothing on disk that PM2 is serving.

---

## Step 4 — apply migrations (only if Step 1 found pending ones)

```bash
npx prisma migrate status      # must not report failed/diverged history
npx prisma migrate deploy      # applies only the pending suffix
npx prisma migrate status      # must end with "Database schema is up to date"
```

If `migrate deploy` reports any error: **stop**, keep the backup, and paste the
output. Do not retry with `--force` or `db push`.

---

## Step 5 — make the environment true, then verify sign-in

This is the step that the 503 was actually about. Run the doctor **before**
reloading, so a broken environment is caught while the old process is still
serving:

```bash
NODE_ENV=production node scripts/admin-login-doctor.mjs --env-file .env
```

It prints lengths and separators, never a secret. It must end with
`Sign-in configuration looks correct.` and exit `0`. If it reports
`interpolated`, or a duplicated key, fix that now — reloading will not help.

Then verify a known password actually matches:

```bash
printf '%s' 'YOUR-ADMIN-PASSWORD' | \
  NODE_ENV=production node scripts/admin-login-doctor.mjs \
  --env-file .env --verify-password-from-stdin
```

---

## Step 6 — sync the standalone tree and reload

The live PM2 process runs `.next/standalone/server.js`, and the standalone
directory has its **own** `.env` that the process reads. Copy both the built
output and the environment:

```bash
cd /home/alamin/alolabs-projects/ALO-LEARNING-JOURNEY-PRODUCTION
cp -r .next/static .next/standalone/.next/
cp -r public .next/standalone/
cp -f .env .next/standalone/.env
chmod 600 .env .next/standalone/.env

RELEASE_SHA=92e550aff7c89e6965ee3032dd12ceec2dffc48e \
  pm2 restart alo-learning-journey-prod --update-env
pm2 save
sleep 5
```

> If your PM2 entry is named `learn` (the name in `ecosystem.learn.config.cjs`),
> use `learn` instead of `alo-learning-journey-prod`. Check with `pm2 list` —
> the logs you shared show the live id **20** is `alo-learning-journey-prod`.

---

## Step 7 — prove it worked

```bash
# 1. Health must be 200 and echo the new SHA.
curl -sS http://127.0.0.1:3061/api/health | head -c 400; echo
curl -sS https://learn.alolabs.net/api/health | head -c 400; echo
#    expect "httpStatus":200 and "releaseSha":"92e550a…"

# 2. Full live verification (health + login + session), interactive:
node scripts/verification/verify-live.mjs --url https://learn.alolabs.net

# 3. The exact view the release fixes: the ?view= deep link must now open
#    Social Accounts instead of the default dashboard.
curl -sS -o /dev/null -w '/dashboard?view=social-accounts -> %{http_code}\n' \
  'https://learn.alolabs.net/dashboard?view=social-accounts'
```

Then in a browser: sign in, open **Social Accounts**. Every card must read
**"Credentials missing"** until provider credentials are added — that is correct
behaviour, not a bug.

---

## Rollback (any time before Step 6 succeeds)

```bash
cd /home/alamin/alolabs-projects/ALO-LEARNING-JOURNEY-PRODUCTION
git checkout --force e4d3a4113d8240b66e27b98183b93fd15b8d04d5
npm ci && npx prisma generate && npm run build
cp -r .next/static .next/standalone/.next/
cp -r public .next/standalone/
cp -f .env .next/standalone/.env
RELEASE_SHA=e4d3a4113d8240b66e27b98183b93fd15b8d04d5 \
  pm2 restart alo-learning-journey-prod --update-env
pm2 save
curl -sS http://127.0.0.1:3061/api/health | head -c 200
```

Database rollback is **not** covered: Step 4 only ever adds the pending
migration, and the fix in this release is a default-value correction that does
not rewrite rows. Restore the Step 2 dump if a row-level problem appears.

---

## What this release does and does not fix

**Fixes:** the `?view=` deep link (OAuth callback and the legacy social link no
longer land on the wrong view); the callback returning to Social Accounts; the
blocked-popup message; a doctor that explains sign-in failures; the MySQL 1101
TEXT-default that broke every CI run.

**Does not fix:** no Facebook/YouTube/TikTok connection can succeed yet. That
needs `META_APP_ID`, `META_APP_SECRET`, `NEXT_PUBLIC_SITE_URL`, and an approved
Meta App Review plus a test account. Until then every card says "Credentials
missing" and no report may claim otherwise.
