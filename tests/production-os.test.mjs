import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { analyzeEducationalClaimText } from "../src/lib/production/ideas-research.ts";
import { AGENTS } from "../src/lib/agents.ts";
import { composeCoreAgentPrompt, getCoreAgent } from "../src/lib/production/core-agent-bridge.ts";
import { detectSensitiveExposure } from "../src/lib/production/child-safety.ts";
import {
  buildPlatformSeoPackages,
  buildVideoObjectJsonLd,
  evaluateExplainableSeoScore,
  slugifyWatchSlug,
} from "../src/lib/production/seo-studio.ts";
import {
  buildSrtFromSegments,
  buildVttFromSegments,
  detectProductionMediaFile,
  resolvePrivateProductionPath,
} from "../src/lib/production/media-pipeline.ts";
import { isTikTokClientAudited, publishTikTokVideo } from "../src/lib/social/tiktok-adapter.ts";
import { PLATFORM_CAPABILITY_MATRIX } from "../src/lib/social/capability-matrix.ts";
import { PROVIDERS } from "../src/lib/providers.ts";

const ROOT = process.cwd();


test("Production OS resolves prompts from the canonical 40-agent roster", () => {
  assert.equal(AGENTS.length, 40);
  assert.equal(new Set(AGENTS.map((agent) => agent.id)).size, 40);
  assert.ok(AGENTS.every((agent) => agent.status === "configured"));
  assert.equal(getCoreAgent("topic_ideation").id, "topic_ideation");
  assert.equal(getCoreAgent("safety_guardian").id, "safety_guardian");

  const prompt = composeCoreAgentPrompt(
    ["trend_research", "topic_ideation", "research", "safety_guardian", "fact_check"],
    "Return structured educational ideas without fabricated citations."
  );
  for (const id of ["trend_research", "topic_ideation", "research", "safety_guardian", "fact_check"]) {
    assert.ok(prompt.includes(id), `Missing canonical role prompt: ${id}`);
  }
  assert.ok(prompt.includes("do not invent agents"));
});

test("Educational claim analyzer flags medical and unsafe child-activity claims", () => {
  const medical = analyzeEducationalClaimText("Give syrup dosage to treat child fever and autism symptoms.");
  assert.equal(medical.requiresQualifiedReview, true);
  assert.equal(medical.claimType, "psychological");

  const unsafe = analyzeEducationalClaimText("Let toddlers play near an open flame or unattended water.");
  assert.equal(unsafe.safetyFlag, true);
  assert.equal(unsafe.requiresQualifiedReview, true);
  assert.equal(unsafe.claimType, "safety");

  const safe = analyzeEducationalClaimText("Sort wooden blocks by color with a parent beside the child.");
  assert.equal(safe.requiresQualifiedReview, false);
  assert.equal(safe.safetyFlag, false);
  assert.equal(safe.claimType, "educational");
});

test("Sensitive exposure scanner detects Bangladeshi phone numbers, addresses, school uniforms, and live locations", () => {
  const flags = detectSensitiveExposure([
    "Call us at 01712345678 or visit House #14 Road #5",
    "Child wearing school uniform badge every morning at 8",
    "Passport and birth certificate visible on desk",
  ]);
  const categories = new Set(flags.map((f) => f.category));
  assert.ok(categories.has("phone_number"));
  assert.ok(categories.has("home_address"));
  assert.ok(categories.has("school_or_uniform"));
  assert.ok(categories.has("personal_document"));
  assert.ok(categories.has("live_location_or_routine"));
});

test("Explainable SEO scorer produces deterministic 0-100 score and valid VideoObject + Clip JSON-LD", () => {
  const score = evaluateExplainableSeoScore({
    title: "Color Sorting Activity for Toddlers at Home",
    description:
      "This Color Sorting Activity for toddlers is a practical parent-child educational video helping children aged two to five practice color recognition, sorting by category, hand-eye coordination, and Bangla vocabulary safely at home with everyday wooden blocks under gentle adult guidance during daily play.",
    primaryKeyword: "Color Sorting Activity",
    secondaryKeywords: ["toddlers", "early learning", "parent guide", "bangla"],
    hasTranscript: true,
    hasCaptions: true,
    hasThumbnail: true,
    hasEducationalSummary: true,
    hasChaptersOrClips: true,
    claimsVerified: true,
    watchPageComplete: true,
  });
  assert.equal(score.totalScore, 100);
  assert.equal(score.components.length, 9);

  const slug = slugifyWatchSlug("Color Sorting Activity!", "proj_abc123def");
  assert.equal(slug, "color-sorting-activity-123def");

  const ld = buildVideoObjectJsonLd({
    siteUrl: "https://learn.alolabs.net",
    watchSlug: slug,
    name: "Color Sorting Activity for Toddlers",
    description: "Learn colors safely at home.",
    thumbnailUrl: "https://learn.alolabs.net/icon.png",
    uploadDateIso: "2026-11-28T00:00:00.000Z",
    durationSec: 185,
    clips: [{ name: "Warm Intro", startOffset: 0, endOffset: 30 }],
  });
  assert.equal(ld["@type"], "VideoObject");
  assert.equal(ld.duration, "PT185S");
  assert.ok(Array.isArray(ld.hasPart));

  const pkg = buildPlatformSeoPackages({
    title: "Color Sorting Activity",
    learningObjective: "Learn primary colors together",
    ageSuitability: "2-5y",
    primaryKeyword: "color sorting",
    secondaryKeywords: ["toddlers", "learning"],
    parentQuestions: ["How to start color sorting at age 2?"],
    clips: [{ title: "Intro", startSec: 0, endSec: 25 }],
  });
  assert.ok(pkg.youtube.description.includes("Key Moments:"));
  assert.ok(pkg.tiktok.hashtags.length > 0);
});

test("Media pipeline validates magic bytes, rejects path traversal, and formats SRT/VTT captions", async () => {
  const mp4Header = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  assert.deepEqual(detectProductionMediaFile(mp4Header), { mimeType: "video/mp4", extension: "mp4" });

  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.deepEqual(detectProductionMediaFile(pngHeader), { mimeType: "image/png", extension: "png" });

  assert.equal(detectProductionMediaFile(Buffer.from("not a video")), null);
  assert.equal(await resolvePrivateProductionPath("../../etc/passwd"), null);
  assert.equal(await resolvePrivateProductionPath("public/icon.png"), null);

  const srt = buildSrtFromSegments([{ start: 0, end: 2.5, text: "Hello children!" }]);
  assert.ok(srt.includes("00:00:00,000 --> 00:00:02,500"));
  const vtt = buildVttFromSegments([{ start: 0, end: 2.5, text: "Hello children!" }]);
  assert.ok(vtt.startsWith("WEBVTT"));
});

test("TikTok adapter blocks unaudited public posting and enforces explicit privacy_level", async () => {
  assert.equal(isTikTokClientAudited(), false);

  const missingPrivacy = await publishTikTokVideo({
    accessToken: "fake",
    filePath: "/nonexistent.mp4",
    title: "Test",
  });
  assert.equal(missingPrivacy.ok, false);
  assert.equal(missingPrivacy.httpStatus, 400);

  const unauditedPublic = await publishTikTokVideo({
    accessToken: "fake",
    filePath: "/nonexistent.mp4",
    title: "Test",
    privacyLevel: "PUBLIC_TO_EVERYONE",
  });
  assert.equal(unauditedPublic.ok, false);
  assert.equal(unauditedPublic.httpStatus, 403);
});

test("Providers registry and capability matrix include upload & insights scopes", () => {
  assert.ok(PROVIDERS.youtube.scopes.includes("https://www.googleapis.com/auth/youtube.upload"));
  assert.ok(PROVIDERS.meta.scopes.includes("read_insights"));
  assert.ok(PROVIDERS.tiktok.scopes.includes("video.upload"));
  assert.ok(PLATFORM_CAPABILITY_MATRIX.youtube.requiredScopes.includes("https://www.googleapis.com/auth/youtube.upload"));
});

test("Production OS routes, watch page, sitemap, and proxy exemptions exist", () => {
  for (const rel of [
    "src/app/api/production/projects/route.ts",
    "src/app/api/production/projects/[id]/route.ts",
    "src/app/api/production/ideas-research/route.ts",
    "src/app/api/production/scripts/route.ts",
    "src/app/api/production/media/route.ts",
    "src/app/api/production/media/[versionId]/route.ts",
    "src/app/api/production/safety/route.ts",
    "src/app/api/production/seo/route.ts",
    "src/app/api/production/publishing/route.ts",
    "src/app/watch/[slug]/page.tsx",
    "src/app/video-sitemap.xml/route.ts",
    "src/components/alo/ProductionOsView.tsx",
    "docs/CREATOR-TOOLS-RESEARCH.md",
    "docs/PLATFORM-CAPABILITY-MATRIX.md",
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing expected file: ${rel}`);
  }

  const proxySrc = fs.readFileSync(path.join(ROOT, "src/proxy.ts"), "utf8");
  assert.ok(proxySrc.includes('"/video-sitemap.xml"'));
  assert.ok(proxySrc.includes('pathname.startsWith("/watch/")'));
});
