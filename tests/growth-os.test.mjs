import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DEFAULT_TREND_CATEGORIES, DEFAULT_TREND_SOURCES, scoreTrendCandidate } from "../src/lib/production/trend-research.ts";
import { CONTENT_FORMATS_15, REELS_VARIATION_ANGLES } from "../src/lib/production/content-factory.ts";
import {
  buildSubtitlesFromLines,
  checkPaidVideoProviderPolicy,
  verifyRenderedVideoQuality,
} from "../src/lib/production/video-factory.ts";
import { localMediaBinaries, resolveFfmpegBinary, synthesizeLocalSpeech } from "../src/lib/local-audio.ts";
import { execAsync } from "../src/lib/video-exec.ts";
import { EXTENDED_SOCIAL_MATRIX } from "../src/lib/social/capability-matrix.ts";
import { auditPublicUrlTechnicalSeo } from "../src/lib/production/seo-intelligence.ts";
import { scrubPii } from "../src/lib/pii-filter.ts";
import { runTrendToVideoMilestone } from "../src/lib/production/growth-workflows.ts";
import { generateGrowthControlSummary } from "../src/lib/production/jobs-and-growth.ts";

test("Trend Research Engine exposes transparent 9-factor scoring and 16 ALO categories", () => {
  assert.equal(DEFAULT_TREND_CATEGORIES.length, 16);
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
  const threads = EXTENDED_SOCIAL_MATRIX.find((p) => p.platform === "threads");
  assert.equal(threads?.defaultStatus, "catalog_only");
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
