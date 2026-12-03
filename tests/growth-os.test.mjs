import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  AUDIENCE_INTELLIGENCE_SEGMENTS,
  DEFAULT_TREND_CATEGORIES,
  DEFAULT_TREND_SOURCES,
  discoverAudienceIntelligence,
  runRealTimeTrendResearch,
  scoreTrendCandidate,
} from "../src/lib/production/trend-research.ts";
import {
  CONTENT_FORMATS_15,
  REELS_VARIATION_ANGLES,
  generateParentCommunityPack,
  optimizeVideoHookAndRetention,
} from "../src/lib/production/content-factory.ts";
import {
  buildSubtitlesFromLines,
  checkPaidVideoProviderPolicy,
  repurposeVideoMultiPlatform,
  verifyRenderedVideoQuality,
} from "../src/lib/production/video-factory.ts";
import { evaluatePlatformSeoScores } from "../src/lib/production/seo-studio.ts";
import { addVideoToYouTubePlaylist } from "../src/lib/social/youtube-adapter.ts";
import {
  buildManualPublishingPackage,
  initTikTokInboxDraftUpload,
} from "../src/lib/social/tiktok-adapter.ts";
import { localMediaBinaries, resolveFfmpegBinary, synthesizeLocalSpeech } from "../src/lib/local-audio.ts";
import { execAsync } from "../src/lib/video-exec.ts";
import { EXTENDED_SOCIAL_MATRIX } from "../src/lib/social/capability-matrix.ts";
import { auditPublicUrlTechnicalSeo } from "../src/lib/production/seo-intelligence.ts";
import { scrubPii } from "../src/lib/pii-filter.ts";
import { runTrendToVideoMilestone } from "../src/lib/production/growth-workflows.ts";
import {
  buildAudienceRetentionIntelligence,
  cancelProductionJob,
  generateGrowthControlSummary,
  getPublishingCalendar,
  listProductionJobs,
  recordGrowthExperimentResult,
} from "../src/lib/production/jobs-and-growth.ts";
import { generateGrowthStrategy } from "../src/lib/production/strategy-engine.ts";
import { refreshOAuthConnectionToken, revokeOAuthConnection } from "../src/lib/oauth-lifecycle.ts";
import { db } from "../src/lib/db.ts";

test("Trend Research Engine exposes transparent 9-factor scoring and all 26 ALO + early-learning categories", () => {
  assert.ok(DEFAULT_TREND_CATEGORIES.length >= 26);
  assert.ok(DEFAULT_TREND_SOURCES.some((s) => s.kind === "google_trends_rss"));
  assert.ok(DEFAULT_TREND_SOURCES.some((s) => s.kind === "crm_aggregated"));

  const verified = scoreTrendCandidate({
    title: "UK Student Visa Update 2026 Deadline for Bangladeshi Students",
    category: "Student visa updates",
    publishedAt: new Date(),
    hasOfficialSource: true,
    sourceCount: 2,
    observedDemandCount: 4,
  });

  assert.ok(verified.finalScore >= 70 && verified.finalScore <= 100);
  assert.equal(verified.classification, "breaking_time_sensitive");
  assert.match(verified.reason, /Audience relevance/);

  const unverified = scoreTrendCandidate({
    title: "Random Rumor",
    category: "Study abroad",
    hasOfficialSource: false,
    sourceCount: 0,
  });
  assert.equal(unverified.classification, "unverified_needs_research");
});

test("Topic-to-Content Factory defines 15 formats, 10 Reels variations, and PII scrubbing", () => {
  assert.equal(CONTENT_FORMATS_15.length, 15);
  assert.equal(REELS_VARIATION_ANGLES.length, 10);

  const scrubbed = scrubPii("Student Rahim phone +8801712345678 email rahim@example.com SID-12345");
  assert.equal(scrubbed.wasModified, true);
  assert.ok(!scrubbed.redacted.includes("01712345678"));
  assert.ok(!scrubbed.redacted.includes("rahim@example.com"));
  assert.ok(!scrubbed.redacted.includes("SID-12345"));
});

test("Paid video providers are blocked by budget policy by default", () => {
  for (const vendor of ["sora", "veo", "runway", "kling", "heygen", "elevenlabs"]) {
    const check = checkPaidVideoProviderPolicy(vendor);
    assert.equal(check.allowed, false, `${vendor} must fail closed`);
    assert.match(check.reason, /blocked by Free-First Budget Policy/i);
  }
  assert.equal(checkPaidVideoProviderPolicy("ffmpeg").allowed, true);
});

test("Local FFmpeg video render + Bengali voiceover + SRT/VTT + thumbnail + FFprobe quality checks succeed end-to-end", async () => {
  const bins = localMediaBinaries();
  assert.equal(bins.ffmpeg, true, "FFmpeg binary must be available");
  assert.equal(bins.ffprobe, true, "FFprobe binary must be available");

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "alo-video-test-"));
  try {
    const wavPath = path.join(tmpDir, "voiceover.wav");
    const speech = await synthesizeLocalSpeech("শিক্ষার্থীদের জন্য সঠিক ভিসা ও স্কলারশিপ তথ্য যাচাই করুন।", wavPath, "bn");
    assert.ok(speech.durationSeconds > 1);

    const subs = buildSubtitlesFromLines(["শিক্ষার্থীদের জন্য সঠিক তথ্য", "অফিশিয়াল সূত্র যাচাই করুন"], 4);
    const srtPath = path.join(tmpDir, "subtitles.srt");
    const vttPath = path.join(tmpDir, "subtitles.vtt");
    await fsp.writeFile(srtPath, subs.srt, "utf8");
    await fsp.writeFile(vttPath, subs.vtt, "utf8");

    const videoPath = path.join(tmpDir, "test_9x16.mp4");
    const thumbPath = path.join(tmpDir, "thumb.jpg");
    const ffmpeg = resolveFfmpegBinary();

    await execAsync(
      ffmpeg,
      [
        "-y",
        "-f", "lavfi",
        "-i", "color=c=#0f172a:s=1080x1920:d=3:r=25",
        "-i", wavPath,
        "-t", "3",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-shortest",
        videoPath,
      ],
      60_000
    );

    await execAsync(
      ffmpeg,
      ["-y", "-ss", "0.5", "-i", videoPath, "-frames:v", "1", "-q:v", "2", thumbPath],
      20_000
    );

    const quality = await verifyRenderedVideoQuality({
      videoPath,
      srtPath,
      vttPath,
      thumbnailPath: thumbPath,
      expectedWidth: 1080,
      expectedHeight: 1920,
      requireAudio: true,
    });

    assert.equal(quality.passed, true, `Quality issues: ${quality.issues.join("; ")}`);
    assert.equal(quality.width, 1080);
    assert.equal(quality.height, 1920);
    assert.equal(quality.hasAudioStream, true);
    assert.equal(quality.srtExists, true);
    assert.equal(quality.vttExists, true);
    assert.equal(quality.thumbnailExists, true);
    assert.equal(quality.assetHonestyLabel, "rendered_motion_graphic");
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("Extended social matrix covers all 9 prioritized platforms with honest non-mocked defaults", () => {
  const platforms = EXTENDED_SOCIAL_MATRIX.map((p) => p.platform);
  for (const required of ["facebook", "instagram", "youtube", "linkedin", "pinterest", "x", "tiktok", "threads", "telegram"]) {
    assert.ok(platforms.includes(required), `Missing ${required} in social capability matrix`);
  }
  // Threads OAuth is implemented as its own provider, so the honest default is
  // "provider review required" (every threads_* scope needs Meta App Review),
  // not "catalog only / OAuth not implemented".
  const threads = EXTENDED_SOCIAL_MATRIX.find((p) => p.platform === "threads");
  assert.equal(threads?.oauthAvailable, true);
  assert.equal(threads?.defaultStatus, "provider_review_required");
  // Telegram has no OAuth surface at all; it is a bot token, not a Connect flow.
  const telegram = EXTENDED_SOCIAL_MATRIX.find((p) => p.platform === "telegram");
  assert.equal(telegram?.oauthAvailable, false);
});

test("Technical SEO audit fails closed against private/loopback SSRF URLs", async () => {
  const res = await auditPublicUrlTechnicalSeo("http://127.0.0.1:8080/internal");
  assert.equal(res.reachable, false);
  assert.match(res.issues[0], /SSRF guard/);
});

test("All new Growth OS API routes require requireOwnerOrResponse authentication", () => {
  for (const rel of [
    "src/app/api/production/trends/route.ts",
    "src/app/api/production/content-factory/route.ts",
    "src/app/api/production/video-factory/route.ts",
    "src/app/api/production/growth-control/route.ts",
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(src, /requireOwnerOrResponse\(\)/, `${rel} must gate on requireOwnerOrResponse()`);
  }
});

test("First working end-to-end milestone executes topic -> brief -> BN script -> local 9:16 FFmpeg video -> SRT/VTT/thumb -> SEO -> approval gate -> honest blocked publish", async () => {
  const tmpDb = path.join(os.tmpdir(), `alo-growth-db-${Date.now()}.json`);
  const prevDbEnv = process.env.ALO_LOCAL_DB_FILE;
  process.env.ALO_LOCAL_DB_FILE = tmpDb;
  let createdProjectDir = "";

  try {
    const milestone = await runTrendToVideoMilestone({
      topic: "UK Student Visa Maintenance Funds Guide 2026",
      sourceTitle: "GOV.UK Student Visa Financial Requirements",
      sourceUrl: "https://www.gov.uk/student-visa/money",
      publisher: "GOV.UK",
      language: "bn",
      aspect: "9:16",
      platform: "facebook",
    });

    createdProjectDir = path.join(process.cwd(), "storage", "production", milestone.projectId);
    assert.equal(milestone.scriptGenerated, true);
    assert.equal(milestone.videoRendered, true);
    assert.equal(milestone.qualityPassed, true);
    assert.ok(milestone.seoScore > 0);
    assert.equal(milestone.approvalStatus, "pending_review");
    assert.equal(milestone.publishingStatus, "blocked_missing_authorization");
    assert.ok(fs.existsSync(path.join(process.cwd(), milestone.videoRelPath)));
    assert.ok(fs.existsSync(path.join(process.cwd(), milestone.srtRelPath)));
    assert.ok(fs.existsSync(path.join(process.cwd(), milestone.vttRelPath)));
    assert.ok(fs.existsSync(path.join(process.cwd(), milestone.thumbnailRelPath)));

    const summary = await generateGrowthControlSummary();
    assert.equal(summary.metrics.videosRendered >= 1, true);
    assert.equal(summary.metrics.analyticsSnapshotsCount, 0);
  } finally {
    if (prevDbEnv === undefined) delete process.env.ALO_LOCAL_DB_FILE;
    else process.env.ALO_LOCAL_DB_FILE = prevDbEnv;
    await fsp.rm(tmpDb, { force: true }).catch(() => {});
    if (createdProjectDir) await fsp.rm(createdProjectDir, { recursive: true, force: true }).catch(() => {});
  }
});

test("Public login page and OTP config endpoint never leak env var names or password hash parsing details", () => {
  const loginSrc = fs.readFileSync(path.join(process.cwd(), "src/app/login/page.tsx"), "utf8");
  const otpConfigSrc = fs.readFileSync(path.join(process.cwd(), "src/app/api/auth/otp/config/route.ts"), "utf8");
  const proxySrc = fs.readFileSync(path.join(process.cwd(), "src/proxy.ts"), "utf8");

  for (const forbidden of ["ADMIN_PASSWORD_HASH", "NEXTAUTH_SECRET", "hash-admin-password", "dotenv rewrote"]) {
    assert.ok(!loginSrc.includes(forbidden), `/login page must not expose "${forbidden}"`);
  }
  assert.ok(!otpConfigSrc.includes("passwordHash:"), "/api/auth/otp/config must not expose passwordHash state");
  assert.ok(!proxySrc.includes('pathname === "/api/health/diagnose" && !isAdminAuthenticationConfigured()'), "/api/health/diagnose must not bypass proxy");
});

test("Health route exposes explicit liveness probe alongside strict readiness and login rate limiting exists", () => {
  const healthSrc = fs.readFileSync(path.join(process.cwd(), "src/app/api/health/route.ts"), "utf8");
  const authSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/auth.ts"), "utf8");
  assert.match(healthSrc, /probe"\) === "live"/);
  assert.match(authSrc, /rateLimiter\(/);
});

test("AI Strategy Engine links research sources and ProductionJob supports filtering and cancellation", async () => {
  const tmpDb = path.join(os.tmpdir(), `alo-strategy-db-${Date.now()}.json`);
  const prevDbEnv = process.env.ALO_LOCAL_DB_FILE;
  process.env.ALO_LOCAL_DB_FILE = tmpDb;

  try {
    const strategy = await generateGrowthStrategy({
      topic: "Canada Study Permit PAL Update 2026",
      category: "Canada education",
      language: "en",
    });

    assert.ok(strategy.projectId);
    assert.ok(strategy.jobId);
    assert.ok(strategy.researchReferences.length >= 1);
    assert.ok(strategy.marketingObjectives.length >= 1);
    assert.ok(strategy.keywordClusters.length >= 1);

    const queued = await db.productionJob.create({
      data: {
        projectId: strategy.projectId,
        jobType: "publish",
        idempotencyKey: `cancel-test-${Date.now()}`,
        status: "queued",
      },
    });
    const cancelled = await cancelProductionJob(queued.id, "Operator test cancellation");
    assert.equal(cancelled.status, "cancelled");

    const filtered = await listProductionJobs({ status: "cancelled", search: "publish" });
    assert.ok(filtered.some((j) => j.id === queued.id));
  } finally {
    if (prevDbEnv === undefined) delete process.env.ALO_LOCAL_DB_FILE;
    else process.env.ALO_LOCAL_DB_FILE = prevDbEnv;
    await fsp.rm(tmpDb, { force: true }).catch(() => {});
  }
});

test("Google OAuth authorize URL requests offline refresh tokens and refresh/revoke lifecycle endpoints are wired", () => {
  const authorizeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/v1/integrations/[provider]/authorize/route.ts"),
    "utf8"
  );
  // URL construction lives in a pure module (unit-tested in
  // tests/oauth-authorization-url.test.mjs); the route delegates to it.
  const authorizeUrlSrc = fs.readFileSync(
    path.join(process.cwd(), "src/lib/oauth-authorization-url.ts"),
    "utf8"
  );
  const refreshSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/v1/integrations/[provider]/connections/[connectionId]/refresh/route.ts"),
    "utf8"
  );
  const revokeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/v1/integrations/[provider]/connections/[connectionId]/revoke/route.ts"),
    "utf8"
  );

  assert.match(authorizeUrlSrc, /access_type.*offline/);
  assert.match(authorizeUrlSrc, /prompt.*consent/);
  assert.match(authorizeSrc, /buildAuthorizationUrl/);
  assert.match(refreshSrc, /getSessionContext/);
  assert.match(revokeSrc, /getSessionContext/);
  assert.equal(typeof refreshOAuthConnectionToken, "function");
  assert.equal(typeof revokeOAuthConnection, "function");
});

test("Organic Audience Growth Engine covers 10 parenting/early-learning categories, Hook Optimizer, Bilingual Multi-Platform Video, Platform SEO, Calendar, Retention & Owned SEO", async () => {
  for (const requiredCat of [
    "Parents of toddlers",
    "Parents of preschool children",
    "Early learning",
    "Language development",
    "Child psychology and development",
    "Parenting education",
    "Home learning",
    "Educational activities",
    "Family learning routines",
    "Bengali and English learning",
  ]) {
    assert.ok(DEFAULT_TREND_CATEGORIES.includes(requiredCat), `Missing category: ${requiredCat}`);
  }
  assert.ok(AUDIENCE_INTELLIGENCE_SEGMENTS.length >= 8);

  const seoBreakdown = evaluatePlatformSeoScores({
    title: "Early Learning Calm Bedtime Routine for Parents",
    description:
      "A practical 3-minute Bengali and English bedtime reading activity that parents and preschoolers can practice calmly every evening without extra screen time.",
    primaryKeyword: "Early Learning",
    secondaryKeywords: ["Bengali", "Parenting", "Home Routine"],
    hasChaptersOrClips: true,
    hasCaptions: true,
    hasTranscript: true,
    hasThumbnail: true,
    hasEducationalSummary: true,
    claimsVerified: true,
  });
  assert.equal(seoBreakdown.youtube.metricType, "estimated_recommendation");
  assert.equal(seoBreakdown.tiktok.metricType, "estimated_recommendation");
  assert.equal(seoBreakdown.facebook.metricType, "estimated_recommendation");
  assert.ok(seoBreakdown.youtube.score >= 85);
  assert.ok(seoBreakdown.tiktok.score >= 80);
  assert.ok(seoBreakdown.facebook.score >= 80);

  const bilingualSubs = buildSubtitlesFromLines(["প্রথম ধাপ", "দ্বিতীয় ধাপ"], 10, {
    mode: "bilingual",
    bilingualCompanionLines: ["Step one", "Step two"],
  });
  assert.match(bilingualSubs.srt, /প্রথম ধাপ\nStep one/);
  assert.match(bilingualSubs.vtt, /WEBVTT/);

  assert.equal(typeof addVideoToYouTubePlaylist, "function");
  assert.equal(typeof initTikTokInboxDraftUpload, "function");
  const manualPkg = buildManualPublishingPackage({
    platform: "tiktok",
    title: "Calm Reading Routine",
    caption: "Practice together tonight",
    tags: ["#EarlyLearning", "#Parenting"],
    videoRelPath: "storage/production/demo/video_9x16.mp4",
    srtRelPath: "storage/production/demo/subtitles.srt",
    reason: "TikTok app awaiting Direct Post audit",
  });
  assert.equal(manualPkg.mode, "manual_native_export");
  assert.equal(manualPkg.files.subtitlesSrt, "storage/production/demo/subtitles.srt");

  const tmpDb = path.join(os.tmpdir(), `alo-organic-engine-${Date.now()}.json`);
  const prevDbEnv = process.env.ALO_LOCAL_DB_FILE;
  process.env.ALO_LOCAL_DB_FILE = tmpDb;
  let createdProjectDir = "";

  try {
    const project = await db.productionProject.create({
      data: {
        title: "Home Reading Routine for Preschoolers",
        language: "bn",
        category: "Early learning",
        ageSuitability: "3-5y",
        learningObjective: "Build calm 5-minute parent-child reading habit",
      },
    });
    createdProjectDir = path.join(process.cwd(), "storage", "production", project.id);

    const hookOpt = await optimizeVideoHookAndRetention({ projectId: project.id, language: "bn" });
    assert.ok(hookOpt.openingHooks.length >= 3 && hookOpt.openingHooks.length <= 5);
    assert.equal(hookOpt.titleAlternatives.length, 3);
    assert.equal(hookOpt.captionAlternatives.length, 3);
    assert.ok(hookOpt.scenes.length >= 3);
    assert.ok(hookOpt.thumbnailConcepts.length >= 1);

    const community = await generateParentCommunityPack({ topic: project.title, projectId: project.id, language: "bn" });
    assert.equal(community.commentModerationPolicy.automatedSpam, false);
    assert.equal(community.commentModerationPolicy.unsolicitedBulkDms, false);
    assert.equal(community.commentModerationPolicy.engagementPods, false);

    const multi = await repurposeVideoMultiPlatform({
      projectId: project.id,
      title: project.title,
      scriptText: "আজ আমরা একসাথে ছোট গল্প পড়ে শেখা শুরু করব।",
      language: "bn",
      subtitleMode: "bilingual",
      bilingualCompanionScript: "Today we will begin a calm reading routine together.",
    });
    assert.equal(multi.vertical9x16.quality.passed, true);
    assert.equal(multi.youtube16x9.quality.passed, true);
    assert.ok(multi.vertical9x16.outputChecksum.length === 64);
    assert.ok(multi.youtube16x9.outputChecksum.length === 64);

    const calendar = await getPublishingCalendar({ days: 14, timeZone: "Asia/Dhaka" });
    assert.equal(calendar.timeZone, "Asia/Dhaka");
    assert.match(calendar.suggestedScheduleNote, /never guarantee/i);

    const retention = await buildAudienceRetentionIntelligence();
    assert.equal(retention.dataAvailability, "NOT_AVAILABLE");
    assert.equal(retention.platformSummary.find((p) => p.platform === "tiktok")?.views, "NOT_AVAILABLE");

    const exp = await db.organicGrowthExperiment.create({
      data: {
        projectId: project.id,
        title: "Opening Hook Retention Test",
        hypothesis: "Question hook vs story hook",
        variableType: "opening_hook",
        controlLabel: "Question hook",
        variantLabel: "Story hook",
        status: "running",
      },
    });
    const recorded = await recordGrowthExperimentResult({
      experimentId: exp.id,
      variantAViews: 120,
      variantBViews: 145,
      variantARetention: 44.2,
      variantBRetention: 51.8,
      sampleSize: 45,
      testPeriod: "14d",
      platform: "youtube",
      baseline: "prior_4_videos",
      confidenceLimitations: "Small organic sample (n=45)",
      recommendation: "Continue testing calm question openings.",
    });
    assert.equal(recorded.status, "completed");
    assert.equal(recorded.winner, "variant_b");

    const audience = await discoverAudienceIntelligence({ segment: "Parents of preschool children (3–5y)" });
    assert.match(audience.privacyNote, /zero child PII/i);
    assert.ok(Array.isArray(audience.insights));

    const trendRun = await runRealTimeTrendResearch({ region: "BD" });
    assert.ok(Array.isArray(trendRun.risingThemes));
    assert.ok(Array.isArray(trendRun.seasonalThemes));
    assert.ok(Array.isArray(trendRun.contentGaps));

    const persistedVersion = await db.mediaAssetVersion.findUnique({ where: { id: multi.vertical9x16.versionId } });
    assert.ok(persistedVersion?.operationsJson?.includes(multi.vertical9x16.outputChecksum));
    assert.ok(persistedVersion?.operationsJson?.includes("ffmpegLog"));

    const jobsSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/production/jobs-and-growth.ts"), "utf8");
    assert.match(jobsSrc, /addVideoToYouTubePlaylist/);
    assert.match(jobsSrc, /initTikTokInboxDraftUpload/);
    assert.match(jobsSrc, /buildManualPublishingPackage/);
  } finally {
    if (prevDbEnv === undefined) delete process.env.ALO_LOCAL_DB_FILE;
    else process.env.ALO_LOCAL_DB_FILE = prevDbEnv;
    await fsp.rm(tmpDb, { force: true }).catch(() => {});
    if (createdProjectDir) await fsp.rm(createdProjectDir, { recursive: true, force: true }).catch(() => {});
  }

  const watchSrc = fs.readFileSync(path.join(process.cwd(), "src/app/watch/[slug]/page.tsx"), "utf8");
  const topicSrc = fs.readFileSync(path.join(process.cwd(), "src/app/topics/[slug]/page.tsx"), "utf8");
  const sitemapSrc = fs.readFileSync(path.join(process.cwd(), "src/app/sitemap.ts"), "utf8");
  const videoSitemapSrc = fs.readFileSync(path.join(process.cwd(), "src/app/video-sitemap.xml/route.ts"), "utf8");
  const proxySrc = fs.readFileSync(path.join(process.cwd(), "src/proxy.ts"), "utf8");
  assert.match(watchSrc, /generateMetadata/);
  assert.match(watchSrc, /BreadcrumbList/);
  assert.match(topicSrc, /generateMetadata/);
  assert.match(videoSitemapSrc, /\/watch\//);
  assert.match(sitemapSrc, /\/topics\//);
  assert.match(proxySrc, /pathname\.startsWith\("\/topics\/"\)/);
});
