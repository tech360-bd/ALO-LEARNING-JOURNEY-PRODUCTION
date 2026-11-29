# ALO Learning Journey — Free-First Growth & Production OS Baseline Audit (Phase 0)

**Date:** 2026-11-28  
**Repository:** `tech360-bd/ALO-LEARNING-JOURNEY-PRODUCTION`  
**Active Working Branch:** `arena/910dafda-alo-learning-journey-productio`  
**Baseline HEAD:** `27ee110de82c5bba67ce46f55e901888fafc8610` (PR #54, branched from `main` @ `d550e9c7ec28c0666efe8b27c0607c30167f7c05`)

> **Branch & PR Note:** Per repository and Arena branch-tracking rules, all work is committed on `arena/910dafda-alo-learning-journey-productio`. `main` (`d550e9c`) and draft **PR #55** (`arena/alo-production-agent-integration`, targeting `arena/910dafda-alo-learning-journey-productio`) are preserved untouched and are not overwritten, duplicated, or merged.

---

## 1. Open PRs & Branch Inspection

| Reference | Base | Head | Status | Scope & Relationship |
|---|---|---|---|---|
| **PR #54** | `main` | `arena/910dafda-alo-learning-journey-productio` | Open (`27ee110`) | Security remediation, tenant isolation, SSRF/DNS pinning, TypeScript/Docker parity, Playwright E2E, and Learning Journey Production OS (19 MySQL models, 9 API endpoints, watch pages, video sitemap). |
| **PR #55** | `arena/910dafda-alo-learning-journey-productio` | `arena/alo-production-agent-integration` | Draft | Connects canonical 40-agent `AGENTS` prompts into `ideas-research.ts` and `script-storyboard.ts` via `src/lib/production/core-agent-bridge.ts`. **Preserved untouched** to avoid conflicts or duplication. |

---

## 2. Existing Module Ownership Map (Reuse Inventory)

| Capability | Existing Owner Module(s) | Current Verified State | Gaps Addressed by This Upgrade |
|---|---|---|---|
| **AI Text & Routing** | `src/lib/ai-chain.ts`, `src/lib/omni/router.ts`, `src/lib/agentos/payment-guard.ts`, `src/lib/pii-filter.ts` | Local-first Ollama (`OLLAMA_BASE_URL`) + free-tier registry chain (`groq`, `gemini`, `openrouter-free`, `zai`) + deterministic fallback. `isExternalAiAllowed()` fails closed unless both `ALO_PAID_AI_API_ALLOWED=true` and `ALO_OWNER_APPROVED_PAID_AI_API=true`. `scrubPii()` redacts BD phones, emails, NID, passport, birth dates, student IDs before remote calls. | Connect explicit Cost & Provider Monitor classifying free software, free API quota, local compute, and paid-blocked services. |
| **Canonical Agents** | `src/lib/agents.ts` (40 agents), PR #55 `core-agent-bridge.ts` | 40 canonical agent definitions (`status: "configured"`). | Reuse `AGENTS` read-only for metadata & role alignment without duplicating the roster or conflicting with PR #55. |
| **Trend & Web Search** | `src/lib/feed-parser.ts`, `src/lib/local-web-search.ts`, `src/lib/public-http.ts`, `src/lib/ssrf.ts` | RSS/Atom/RDF XML parser (`fetchAndParseFeed`, `parseFeedXml`) and `$0` SearXNG/Wigolo/Crawl4AI/native extractor exist, but **no Production OS Trend Research Engine** exists yet; `WorkflowView` explicitly states trends are not fetched. | Build `src/lib/production/trend-research.ts` + `/api/production/trends` using official RSS feeds, Search Console (when connected), aggregated non-PII CRM topic demand, and explainable 9-factor scoring persisted in `ContentOpportunityScore` + `ResearchSource`. |
| **Content Studio & Ideas** | `src/lib/production/ideas-research.ts`, `src/lib/production/script-storyboard.ts`, `src/lib/production/child-safety.ts` | Claim pre-screening (`analyzeEducationalClaimText`), child safety gates, consent verification, and script/storyboard DB models exist. | Add `src/lib/production/content-factory.ts` to produce 15 platform-specific adaptations + Facebook Reels creative hook/angle variations from one verified research brief. |
| **Local Audio & Video Pipeline** | `src/lib/local-audio.ts`, `src/lib/production/media-pipeline.ts`, `src/lib/long-video-plan.ts`, `src/lib/video-exec.ts`, `public/fonts/HindSiliguri-*.ttf` | Verified in sandbox: `@ffmpeg-installer/linux-x64/ffmpeg` (`true`), `@ffprobe-installer/linux-x64/ffprobe` (`true`), built-in formant TTS (`true`), `piper` (`false` in minimal sandbox, configurable via `PIPER_MODEL_PATH`). `media-pipeline.ts` handles raw footage derivative transcoding & ASR transcripts, but **lacks script-to-video local FFmpeg motion-graphic rendering + SRT/VTT/thumbnail generation + automated video quality verification**. | Build `src/lib/production/video-factory.ts` reusing `resolveFfmpegBinary`, `resolveFfprobeBinary`, `synthesizeSpeech`, `probeMediaMetadata`, and `HindSiliguri-Bold.ttf` to render 9:16 / 1:1 / 4:5 / 16:9 videos locally with automated FFprobe/file/audio/subtitle/thumbnail quality checks. |
| **Social Publishing & Capability Matrix** | `src/lib/social/capability-matrix.ts`, `youtube-adapter.ts`, `facebook-adapter.ts`, `tiktok-adapter.ts`, `src/lib/postiz-adapter.ts`, `src/lib/providers.ts` | YouTube, Facebook Page/Reels, TikTok, and Postiz (`isPostizConfigured`) exist with encrypted Vault resolution (`src/lib/vault.ts`). Only 3 platforms are in `PLATFORM_CAPABILITY_MATRIX`; Instagram Reels upload and full 9+ platform honest status matrix are incomplete; `ProductionJob` has claim/recover helpers but **no worker dispatcher**. | Expand `PLATFORM_CAPABILITY_MATRIX` to 9+ platforms with honest statuses, add Instagram Reels Graph API adapter, implement `ProductionJob` handler dispatcher, and build observed-metrics recommendation logic in `jobs-and-growth.ts`. |
| **SEO & Watch Pages** | `src/lib/production/seo-studio.ts`, `src/app/watch/[slug]/page.tsx`, `src/app/video-sitemap.xml/route.ts`, `src/app/api/seo/route.ts` | Explainable 0–100 metadata scorer, `VideoObject` + `Clip` JSON-LD, public `/watch/[slug]`, and `/video-sitemap.xml` exist. Lacks real technical SEO crawler (canonical, robots, headers, alt text, duplicate titles/descriptions, sitemap check) and keyword cannibalization analysis. | Build `src/lib/production/seo-intelligence.ts` using SSRF-safe `fetchSafePublicUrl` for real technical SEO audits, content/cannibalization checks, and Search Console/GA4/Bing/IndexNow status reporting. |
| **Workflow Engine** | `src/lib/production/jobs-and-growth.ts`, `src/app/api/workflows/**` | MarketingOS `Workflow`/`WorkflowRun` and Production OS `ProductionJob` (`idempotencyKey`, lease lock, retry count) exist separately. Production OS lacked executable end-to-end workflows (Trend-to-Video, Content Repurposing, Search Opportunity-to-Content). | Add `src/lib/production/growth-workflows.ts` executing durable, idempotent, approval-gated workflows backed by `ProductionJob`. |
| **Database & Migrations** | `prisma/schema.prisma`, `prisma/migrations/` (9 MySQL migrations, 169 models, 2,207 scalar columns) | Verified via `npm run verify:migrations` (`PASS`). Existing models (`ProductionProject`, `ResearchSource`, `ContentOpportunityScore`, `ProductionScript`, `ProductionMediaAsset`, `VideoSeoRecord`, `PublishingQueueItem`, `ProductionJob`, `OrganicGrowthExperiment`, `PlatformAnalyticsRecord`, `ChildSafetyReview`, `SocialAccount`, `Integration`) already cover all required entities. | **Zero new migrations needed** — all Growth OS upgrades persist in the existing verified MySQL schema, preserving 100% migration & rollback parity. |

---

## 3. Sandbox & Runtime Verification Evidence at Baseline

- `npm run verify:migrations`: **PASS** (`169` Prisma models, `2207` scalar columns, `9` additive MySQL migrations, `101` TEXT expression defaults).
- `localMediaBinaries()`: `{ ffmpeg: true, ffprobe: true, espeak: true, piper: false }`.
- `public/fonts/HindSiliguri-{Regular,Medium,SemiBold,Bold}.ttf`: Present and verified (`~1.08 MB`).
- External OAuth / Live Social / MySQL DB in sandbox: **Not connected** (no `GOOGLE_OAUTH_CLIENT_ID`, `META_APP_ID`, `TIKTOK_CLIENT_KEY`, `POSTIZ_API_KEY`, or live MySQL server in sandbox). All unconfigured external integrations must report `BLOCKED` / `not_connected` honestly.
