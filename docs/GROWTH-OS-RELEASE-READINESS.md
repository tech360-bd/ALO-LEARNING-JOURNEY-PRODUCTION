# Growth OS Release Readiness, Migration Plan & Rollback Guide

- **Branch:** `arena/910dafda-alo-learning-journey-productio` (PR #54, branched from `main` commit `d550e9c`)
- **Production Domain / Target:** `https://learn.alolabs.net` · PM2 app `learn` · Expected port `3061` (per `.github/workflows/deploy.yml` and `ecosystem.learn.config.cjs`, subject to live VPS check)

## 1. Accurate Database & Migration Comparison (vs `main` `d550e9c`)

Previously, release notes stated "zero new migrations" relative to intermediate commit `27ee110`. **Relative to `main` (`d550e9c`), PR #54 DOES introduce one additive migration:**

- **Migration:** `prisma/migrations/20261128000000_learning_journey_production_os/migration.sql` (441 lines)
- **Tables Created (19 additive tables, 0 alterations, 0 destructive statements):**
  `ProductionProject`, `ResearchSource`, `EducationalClaim`, `ProductionScript`, `ScriptVersion`, `ProductionStoryboard`, `StoryboardScene`, `PresenterConsent`, `ProductionMediaAsset`, `MediaAssetVersion`, `VideoTranscript`, `VideoClip`, `ThumbnailAsset`, `VideoSeoRecord`, `ChildSafetyReview`, `PublishingQueueItem`, `ProductionJob`, `OrganicGrowthExperiment`, `PlatformAnalyticsRecord`.
- **Existing Production Data Compatibility:** Safe additive-only DDL (`CREATE TABLE ... IF NOT EXISTS`-equivalent fresh tables); zero existing tables, columns, rows, or enums are modified or dropped.
- **Verification:** `npm run verify:migrations` verifies schema/migration parity (`169` models, `2207` scalar columns, `9` migrations); CI also runs `scripts/test-migrations.mjs` (double-apply + drift check against disposable MySQL) and `scripts/test-backup-restore.mjs`.

## 2. Explicit Production Migration & Backup Plan (Requires Owner Approval)

Do **not** run against production without explicit owner approval and GitHub `production` environment review:

1. **Backup First:** Take and verify a full compressed `mysqldump --single-transaction` backup (`deploy/backup.sh` / `scripts/deploy-production.sh`) and confirm restore integrity on an isolated database (`VPS_RESTORE_TEST_SHA`).
2. **Preflight:** Run `.github/workflows/deploy.yml` in `mode=preflight-only` to verify Tailscale connectivity, SSH host key, and `mysql` reachability.
3. **Apply Migration:** Execute `npx prisma migrate deploy` (never `prisma db push` or `migrate reset`) against the backed-up MySQL database.
4. **Verify Health & Auth:** Confirm PM2 process `learn` is `online`, `GET /api/health` returns HTTP `200`, `GET /api/health?probe=live` returns HTTP `200`, and `/login` authenticates without leaking internal environment details.

## 3. Rollback & Recovery Instructions

1. **Application Code Rollback:** Switch the atomic release symlink back to `PREV_TARGET` (`scripts/deploy-production.sh` rollback target) and run `pm2 reload learn --update-env`.
2. **Database Recovery:** Because `20261128000000_learning_journey_production_os` is strictly additive (19 new tables, zero modified existing tables), rolling back application code leaves existing Learning Journey, CRM, MarketingOS, and Voice tables untouched. If full schema reversion is required, restore from the pre-deploy `mysqldump` snapshot taken in Step 1.

## 4. Organic Audience Growth Engine Modules (Follow-On Phase)

Extended existing Growth OS services in place with zero duplicate tables or parallel services:

- **Audience & Trend Intelligence (`src/lib/production/trend-research.ts`):** Added 10 parent/early-learning/Bengali-English segments, `discoverAudienceIntelligence()` (real source URL, name, timestamp, evidence, confidence; zero child PII/profiling), and seasonal/content-gap/question aggregation.
- **Hook & Retention Optimizer + Parent Community Pack (`src/lib/production/content-factory.ts`):** Added `optimizeVideoHookAndRetention()` (3–5 safe hooks, 3 title/caption variants, scene storyboard, educational outcome, parent CTA, thumbnail concepts) and `generateParentCommunityPack()` (no auto-spam, no bulk DMs, no engagement pods).
- **Bilingual & Multi-Platform FFmpeg Video Studio (`src/lib/production/video-factory.ts`):** Added `subtitleMode: "bn" | "en" | "bilingual"`, `repurposeVideoMultiPlatform()` (`9:16` + `16:9` MP4s with FFprobe validation), FFmpeg execution logs, and SHA-256 `outputChecksum`.
- **Platform-Specific SEO Scoring (`src/lib/production/seo-studio.ts`):** Added `evaluatePlatformSeoScores()` scoring YouTube, TikTok, and Facebook separately (`metricType: "estimated_recommendation"`).
- **Distribution, Calendar & Retention Intelligence (`src/lib/social/{youtube,tiktok}-adapter.ts`, `src/lib/production/jobs-and-growth.ts`):** Added `addVideoToYouTubePlaylist()`, `initTikTokInboxDraftUpload()`, `buildManualPublishingPackage()`, `getPublishingCalendar()`, `buildAudienceRetentionIntelligence()` (marks unsynced platforms `NOT_AVAILABLE`), and `recordGrowthExperimentResult()`.
- **Owned SEO Assets (`src/app/watch/[slug]/page.tsx`, `src/app/topics/[slug]/page.tsx`, `src/app/sitemap.ts`, `public/robots.txt`, `src/proxy.ts`):** Added `generateMetadata` (canonical, Open Graph, language), breadcrumbs + `BreadcrumbList` JSON-LD, accessible captions/transcript details, safety-gated `/topics/[slug]` topic pages, and `sitemap.xml` / `video-sitemap.xml` entries.

## 5. Required Owner Approvals & Environment Setup Before Production Activation

1. Review & approve the Organic Audience Growth Engine PR before merging to `main` (PR #54 already merged).
2. Configure server-side PM2 env / `.env` (escaped `scrypt\$…\$…` if in `.env`) for `DATABASE_URL`, `NEXTAUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `JWT_SECRET`, `VAULT_MASTER_KEY`, and `ADMIN_OTP_REQUIRED`.
3. Authorize Google OAuth (`GOOGLE_OAUTH_CLIENT_ID`/`SECRET`), Meta App (`META_APP_ID`/`SECRET`), and TikTok Developer App (`TIKTOK_CLIENT_KEY`/`SECRET`) for live publishing & analytics (currently `NOT VERIFIED` without live credentials).
4. Approve `.github/workflows/deploy.yml` in GitHub `production` environment (`VPS_DEPLOY_ENABLED=true`).
