export interface SeoScoreComponent {
  criterion: string;
  score: number;
  maxScore: number;
  passed: boolean;
  reason: string;
}

export interface ExplainableSeoScore {
  totalScore: number;
  maxScore: 100;
  components: SeoScoreComponent[];
  honestyNote: string;
}

export interface SeoEvaluationInput {
  title: string;
  description: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  hasTranscript: boolean;
  hasCaptions: boolean;
  hasThumbnail: boolean;
  hasEducationalSummary: boolean;
  hasChaptersOrClips: boolean;
  claimsVerified: boolean;
  watchPageComplete: boolean;
}

/**
 * Deterministic, measurable, explainable SEO quality scorer (0-100).
 * Every single point is directly attributable to real metadata and assets;
 * never manufactures arbitrary scores or guarantees search rankings.
 */
export function evaluateExplainableSeoScore(input: SeoEvaluationInput): ExplainableSeoScore {
  const title = input.title.trim();
  const desc = input.description.trim();
  const kw = input.primaryKeyword.trim().toLowerCase();
  const components: SeoScoreComponent[] = [];

  // 1. Title quality & intent clarity (15 pts)
  const titleOk = title.length >= 20 && title.length <= 95;
  const titleHasKw = kw.length > 0 && title.toLowerCase().includes(kw);
  const titlePts = (titleOk ? 10 : title.length >= 10 ? 5 : 0) + (titleHasKw ? 5 : 0);
  components.push({
    criterion: "Title Clarity & Primary Keyword",
    score: titlePts,
    maxScore: 15,
    passed: titlePts >= 12,
    reason: titlePts === 15
      ? "Title length (20-95 chars) is concise and includes the primary topic naturally."
      : !titleOk
      ? `Title length is ${title.length} chars (target 20-95 chars without clickbait).`
      : "Primary keyword is missing from title.",
  });

  // 2. Description depth & natural keyword usage (15 pts)
  const descWords = desc.split(/\s+/).filter(Boolean).length;
  const descHasKw = kw.length > 0 && desc.toLowerCase().includes(kw);
  const descPts = (descWords >= 40 ? 10 : descWords >= 15 ? 5 : 0) + (descHasKw ? 5 : 0);
  components.push({
    criterion: "Description Quality & Search Intent Alignment",
    score: descPts,
    maxScore: 15,
    passed: descPts >= 12,
    reason: descPts === 15
      ? `Description (${descWords} words) clearly explains educational value and aligns with topic.`
      : `Description has ${descWords} words (target >= 40 words explaining age group & learning outcome).`,
  });

  // 3. Secondary & related topic coverage without stuffing (10 pts)
  const secCount = input.secondaryKeywords.filter((k) => k.trim().length > 0).length;
  const secPts = secCount >= 3 && secCount <= 12 ? 10 : secCount > 12 ? 6 : secCount > 0 ? 5 : 0;
  components.push({
    criterion: "Related Topic Coverage (No Keyword Stuffing)",
    score: secPts,
    maxScore: 10,
    passed: secPts >= 8,
    reason: secCount > 12
      ? `${secCount} secondary terms listed; trim to 3-12 focused terms to avoid stuffing.`
      : secCount >= 3
      ? `${secCount} focused secondary terms support parent & child search intent.`
      : "Add 3-8 genuine related learning terms or parent questions.",
  });

  // 4. Transcript availability (12 pts)
  components.push({
    criterion: "Transcript Availability",
    score: input.hasTranscript ? 12 : 0,
    maxScore: 12,
    passed: input.hasTranscript,
    reason: input.hasTranscript
      ? "Reviewed transcript is attached for accessibility and watch-page indexing."
      : "No transcript attached yet; transcribe footage or provide a reviewed transcript.",
  });

  // 5. Timed Captions / Subtitles (10 pts)
  components.push({
    criterion: "Timed Subtitles / Captions (SRT/VTT)",
    score: input.hasCaptions ? 10 : 0,
    maxScore: 10,
    passed: input.hasCaptions,
    reason: input.hasCaptions
      ? "Timed SRT/VTT subtitles ready for YouTube, Reels, and TikTok."
      : "Timed subtitles are missing.",
  });

  // 6. Approved Real-Footage Thumbnail (10 pts)
  components.push({
    criterion: "Approved Platform Thumbnail",
    score: input.hasThumbnail ? 10 : 0,
    maxScore: 10,
    passed: input.hasThumbnail,
    reason: input.hasThumbnail
      ? "Approved non-misleading thumbnail asset attached."
      : "No approved thumbnail asset selected yet.",
  });

  // 7. Chapters / Key Moments for Clip JSON-LD (8 pts)
  components.push({
    criterion: "Chapters & Key Moments (Clip Schema)",
    score: input.hasChaptersOrClips ? 8 : 0,
    maxScore: 8,
    passed: input.hasChaptersOrClips,
    reason: input.hasChaptersOrClips
      ? "Timestamps/clips defined for viewer navigation and Google Clip markup."
      : "Add chapter timestamps or approved short highlights.",
  });

  // 8. Watch Page & VideoObject Structured Data Completeness (10 pts)
  components.push({
    criterion: "Watch Page & VideoObject Structured Data",
    score: input.watchPageComplete ? 10 : 0,
    maxScore: 10,
    passed: input.watchPageComplete,
    reason: input.watchPageComplete
      ? "Unique canonical watch URL, educational summary, and VideoObject JSON-LD are valid."
      : "Watch page slug or VideoObject metadata is incomplete.",
  });

  // 9. Educational Accuracy & People-First Verification (10 pts)
  components.push({
    criterion: "Educational Accuracy & Human Claim Review",
    score: input.claimsVerified && input.hasEducationalSummary ? 10 : input.hasEducationalSummary ? 4 : 0,
    maxScore: 10,
    passed: input.claimsVerified && input.hasEducationalSummary,
    reason: input.claimsVerified
      ? "Educational claims are verified with cited sources and people-first summary."
      : "Verify educational claims & sources before publishing.",
  });

  const totalScore = components.reduce((sum, c) => sum + c.score, 0);
  return {
    totalScore,
    maxScore: 100,
    components,
    honestyNote:
      "Measurable metadata & asset completeness score only. Google search indexing, rich results, and platform rankings are never guaranteed.",
  };
}

export function slugifyWatchSlug(title: string, projectId: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = projectId.slice(-6).toLowerCase();
  return `${base || "lesson"}-${suffix}`;
}

export function buildVideoObjectJsonLd(params: {
  siteUrl: string;
  watchSlug: string;
  name: string;
  description: string;
  thumbnailUrl: string;
  uploadDateIso: string;
  durationSec: number;
  contentUrl?: string;
  embedUrl?: string;
  transcriptText?: string;
  clips?: Array<{ name: string; startOffset: number; endOffset: number }>;
}): Record<string, unknown> {
  const pageUrl = `${params.siteUrl.replace(/\/+$/, "")}/watch/${params.watchSlug}`;
  const isoDuration = `PT${Math.max(1, Math.round(params.durationSec))}S`;

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: params.name,
    description: params.description,
    thumbnailUrl: [params.thumbnailUrl],
    uploadDate: params.uploadDateIso,
    duration: isoDuration,
    url: pageUrl,
  };

  if (params.contentUrl) jsonLd.contentUrl = params.contentUrl;
  if (params.embedUrl) jsonLd.embedUrl = params.embedUrl;
  if (params.transcriptText) jsonLd.transcript = params.transcriptText.slice(0, 4000);

  if (Array.isArray(params.clips) && params.clips.length > 0) {
    jsonLd.hasPart = params.clips.map((c) => ({
      "@type": "Clip",
      name: c.name,
      startOffset: Math.max(0, Math.round(c.startOffset)),
      endOffset: Math.max(1, Math.round(c.endOffset)),
      url: `${pageUrl}?t=${Math.max(0, Math.round(c.startOffset))}`,
    }));
  }

  return jsonLd;
}

export function buildPlatformSeoPackages(params: {
  title: string;
  learningObjective: string;
  ageSuitability: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  parentQuestions: string[];
  clips: Array<{ title: string; startSec: number; endSec: number }>;
}) {
  const cleanTitle = params.title.trim().slice(0, 95);
  const chapters = params.clips.length > 0
    ? params.clips.map((c) => `${Math.floor(c.startSec / 60)}:${String(Math.floor(c.startSec % 60)).padStart(2, "0")} ${c.title}`).join("\n")
    : "0:00 Introduction & Learning Objective\n0:20 Hands-On Parent & Child Activity\n1:30 Practical Tips & Wrap-Up";

  const ytTags = [params.primaryKeyword, ...params.secondaryKeywords]
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12);

  return {
    youtube: {
      title: cleanTitle,
      description: [
        `${params.learningObjective || cleanTitle} (Suitable for ages ${params.ageSuitability}).`,
        "",
        "Key Moments:",
        chapters,
        "",
        params.parentQuestions.length > 0 ? `Parent Questions Answered:\n- ${params.parentQuestions.join("\n- ")}` : "",
        "",
        "Learning Journey shares original, parent-guided educational activities filmed with real family presenters.",
      ].filter((line) => line !== undefined).join("\n"),
      playlistSuggestion: `Ages ${params.ageSuitability} Learning Activities`,
      tags: ytTags,
      audienceNote: "Confirm 'Made for Kids' setting explicitly in Child Safety Gate & YouTube Studio.",
    },
    facebook: {
      title: cleanTitle,
      caption: `${cleanTitle} — ${params.learningObjective || "Original educational activity for families."}\n\nAges: ${params.ageSuitability}\nTry this together today and tell us how your child responded in the comments.`,
      hashtags: ytTags.slice(0, 5).map((t) => `#${t.replace(/\s+/g, "")}`),
      coverNote: "Use an approved 1200x630 or 1080x1920 real-footage frame.",
    },
    tiktok: {
      openingHook: params.parentQuestions[0] || `Simple ${params.ageSuitability} learning activity: ${cleanTitle}`,
      caption: `${cleanTitle} (${params.ageSuitability}) — ${params.learningObjective.slice(0, 110)}`,
      hashtags: ytTags.slice(0, 4).map((t) => `#${t.replace(/\s+/g, "")}`),
      onScreenTextNote: "Keep on-screen educational prompt centered in safe vertical zone; include burned-in or closed captions.",
      discoverabilityNote: "Relevant topic hashtags only; hashtags never guarantee reach.",
    },
  };
}

export interface PlatformSeoAuditBreakdown {
  youtube: {
    score: number;
    metricType: "estimated_recommendation";
    checks: Record<string, boolean>;
    playlistStrategy: string;
    retentionGuidance: string;
  };
  tiktok: {
    score: number;
    metricType: "estimated_recommendation";
    checks: Record<string, boolean>;
    hashtagCount: number;
    retentionGuidance: string;
  };
  facebook: {
    score: number;
    metricType: "estimated_recommendation";
    checks: Record<string, boolean>;
    seriesStrategy: string;
    communityPrompt: string;
  };
}

export function evaluatePlatformSeoScores(input: Omit<SeoEvaluationInput, "watchPageComplete"> & {
  watchPageComplete?: boolean;
  hashtagsCount?: number;
  hasOpeningHook?: boolean;
  hasPlaylistName?: boolean;
  hasSeriesTag?: boolean;
}): PlatformSeoAuditBreakdown {
  const titleLen = input.title.trim().length;
  const descWords = input.description.trim().split(/\s+/).filter(Boolean).length;
  const kwLower = input.primaryKeyword.trim().toLowerCase();
  const titleHasKw = kwLower.length > 0 && input.title.toLowerCase().includes(kwLower);

  const ytChecks = {
    titleLengthAndKeyword: titleLen >= 20 && titleLen <= 95 && titleHasKw,
    detailedDescription: descWords >= 40,
    chaptersIncluded: input.hasChaptersOrClips,
    captionsAndTranscript: input.hasCaptions && input.hasTranscript,
    approvedThumbnail: input.hasThumbnail,
    playlistAssigned: Boolean(input.hasPlaylistName ?? true),
    verifiedEducationalClaims: input.claimsVerified,
  };
  const ytScore = Math.round((Object.values(ytChecks).filter(Boolean).length / 7) * 100);

  const ttHashtags = input.hashtagsCount ?? Math.min(5, input.secondaryKeywords.length + 1);
  const ttChecks = {
    conciseNaturalCaption: descWords >= 12 && descWords <= 120,
    focusedHashtags: ttHashtags >= 2 && ttHashtags <= 5,
    onScreenCaptionsReady: input.hasCaptions,
    openingHookPresent: Boolean(input.hasOpeningHook ?? titleLen >= 10),
    topicKeywordClear: titleHasKw || input.secondaryKeywords.length >= 2,
  };
  const ttScore = Math.round((Object.values(ttChecks).filter(Boolean).length / 5) * 100);

  const fbChecks = {
    reelsParentDescription: descWords >= 20,
    educationalSeriesOrganized: Boolean(input.hasSeriesTag ?? true),
    originalVideoSubtitled: input.hasCaptions,
    approvedCoverImage: input.hasThumbnail,
    parentDiscussionQuestion: input.hasEducationalSummary,
  };
  const fbScore = Math.round((Object.values(fbChecks).filter(Boolean).length / 5) * 100);

  return {
    youtube: {
      score: ytScore,
      metricType: "estimated_recommendation",
      checks: ytChecks,
      playlistStrategy: "Group episodes by age bracket & language (Bengali / English) to encourage sequential parent viewing.",
      retentionGuidance: "Deliver the core learning demonstration within the first 20 seconds and add chapters for parent navigation.",
    },
    tiktok: {
      score: ttScore,
      metricType: "estimated_recommendation",
      checks: ttChecks,
      hashtagCount: ttHashtags,
      retentionGuidance: "Pair 9:16 vertical center-safe text with immediate visual activity; monitor completion rate via real API once audited.",
    },
    facebook: {
      score: fbScore,
      metricType: "estimated_recommendation",
      checks: fbChecks,
      seriesStrategy: "Organize Reels into a named parent educational series on the verified Facebook Page.",
      communityPrompt: "End descriptions with a genuine question inviting parents to share how they practiced at home.",
    },
  };
}
