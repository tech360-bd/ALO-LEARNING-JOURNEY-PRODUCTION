import { db } from "@/lib/db";
import { fetchAndParseFeed } from "@/lib/feed-parser";
import { isUrlSafe } from "@/lib/ssrf";
import { analyzeEducationalClaimText } from "@/lib/production/ideas-research";

export const DEFAULT_TREND_CATEGORIES = [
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
  "Study abroad",
  "International student admissions",
  "Student visa updates",
  "Scholarships and funding",
  "UK education",
  "Australia education",
  "Canada education",
  "Europe education",
  "University admission deadlines",
  "IELTS and English preparation",
  "AI in education",
  "Career and employability",
  "International student opportunities",
  "Student success stories",
  "Education policy changes",
  "Seasonal and current affairs",
] as const;

export const AUDIENCE_INTELLIGENCE_SEGMENTS = [
  { id: "parents_toddlers", label: "Parents of toddlers (1–3y)", languageFocus: "bn/en" },
  { id: "parents_preschool", label: "Parents of preschool children (3–5y)", languageFocus: "bn/en" },
  { id: "early_learning", label: "Early learning & play-based literacy", languageFocus: "bn/en" },
  { id: "language_development", label: "Bengali & English language development", languageFocus: "bn/en" },
  { id: "child_psychology", label: "Child psychology & emotional regulation", languageFocus: "bn/en" },
  { id: "parenting_education", label: "Parenting education & screen-healthy habits", languageFocus: "bn/en" },
  { id: "home_learning", label: "Home learning & family routines", languageFocus: "bn/en" },
  { id: "educational_activities", label: "Hands-on educational activities", languageFocus: "bn/en" },
] as const;

export interface AudienceIntelligenceInsight {
  sourceUrl: string;
  sourceName: string;
  collectedAt: string;
  topic: string;
  audienceSegment: string;
  audienceRelevance: number;
  evidence: string;
  confidence: "high" | "medium" | "low";
  suggestedAngle: string;
}

export type TrendClassification =
  | "breaking_time_sensitive"
  | "rising"
  | "consistently_relevant"
  | "seasonal"
  | "declining"
  | "unverified_needs_research";

export interface TrendSourceSpec {
  id: string;
  name: string;
  url: string | null;
  kind: "google_trends_rss" | "official_rss" | "website_seo" | "crm_aggregated" | "google_search_console" | "ga4" | "youtube_api" | "meta_creator";
  region: string;
}

export const DEFAULT_TREND_SOURCES: TrendSourceSpec[] = [
  { id: "google-trends-bd", name: "Google Trends (Bangladesh RSS)", url: "https://trends.google.com/trending/rss?geo=BD", kind: "google_trends_rss", region: "BD" },
  { id: "google-trends-gb", name: "Google Trends (UK RSS)", url: "https://trends.google.com/trending/rss?geo=GB", kind: "google_trends_rss", region: "GB" },
  { id: "govuk-visas", name: "UK Gov Student Visa & Immigration Atom", url: "https://www.gov.uk/student-visa.atom", kind: "official_rss", region: "GB" },
  { id: "bbc-education", name: "BBC Education RSS", url: "https://feeds.bbci.co.uk/news/education/rss.xml", kind: "official_rss", region: "Global" },
  { id: "alo-website-seo", name: "ALO Website Search & Video SEO Records", url: null, kind: "website_seo", region: "BD" },
  { id: "alo-crm-aggregated", name: "ALO Aggregated Non-PII Admissions Demand", url: null, kind: "crm_aggregated", region: "BD" },
  { id: "google-search-console", name: "Google Search Console API", url: null, kind: "google_search_console", region: "Global" },
  { id: "google-analytics-4", name: "Google Analytics 4 API", url: null, kind: "ga4", region: "Global" },
  { id: "youtube-data-api", name: "YouTube Data API v3", url: null, kind: "youtube_api", region: "Global" },
  { id: "meta-creator-reels", name: "Meta Creator / Reels Insights", url: null, kind: "meta_creator", region: "Global" },
];

export interface TrendSourceHealth {
  id: string;
  name: string;
  kind: TrendSourceSpec["kind"];
  status: "connected" | "accessible" | "not_connected" | "unreachable" | "blocked";
  checkedAt: string;
  itemsFound: number;
  quotaNote: string;
  error?: string;
}

export interface TransparentTrendScore {
  freshness: number;
  searchDemand: number;
  growth: number;
  audienceRelevance: number;
  platformOpportunity: number;
  competition: number;
  accuracy: number;
  contentOpportunity: number;
  expiry: number;
  finalScore: number;
  classification: TrendClassification;
  reason: string;
}

export interface TopicResearchReport {
  id?: string;
  topicTitle: string;
  category: string;
  countryRegion: string;
  researchedAt: string;
  sourceLinks: Array<{ title: string; url: string; publisher: string; publishedAt: string; trustTier: string }>;
  keyFacts: string[];
  officialSourceVerified: boolean;
  searchIntent: "informational" | "navigational" | "transactional" | "deadline_alert";
  audienceQuestions: string[];
  competingContentObservations: string;
  suggestedAngles: string[];
  suggestedFormats: string[];
  suggestedKeywords: string[];
  riskAndAccuracyNotes: string;
  expiryOrRecheckDate: string;
  score: TransparentTrendScore;
  approved?: boolean;
  provider?: string;
}

const RELEVANT_KEYWORDS = [
  "study", "student", "visa", "scholarship", "university", "ielts", "uk", "australia",
  "canada", "europe", "admission", "tuition", "degree", "abroad", "learning", "child",
  "parent", "education", "exam", "bangladesh", "dhaka", "career", "ai", "english",
  "ভর্তি", "ভিসা", "বৃত্তি", "বিদেশে", "শিক্ষা", "শিশু", "অভিভাবক",
];

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function scoreTrendCandidate(input: {
  title: string;
  category: string;
  publishedAt?: Date;
  hasOfficialSource: boolean;
  sourceCount: number;
  observedDemandCount?: number;
  summary?: string;
}): TransparentTrendScore {
  const lower = `${input.title} ${input.summary ?? ""}`.toLowerCase();
  const ageHours = input.publishedAt
    ? Math.max(0, (Date.now() - input.publishedAt.getTime()) / 3_600_000)
    : 72;

  const freshness = ageHours <= 24 ? 95 : ageHours <= 72 ? 80 : ageHours <= 168 ? 60 : 40;
  const keywordHits = RELEVANT_KEYWORDS.filter((k) => lower.includes(k)).length;
  const audienceRelevance = clamp100(35 + keywordHits * 12);
  const searchDemand = clamp100(
    input.observedDemandCount !== undefined
      ? Math.min(95, 30 + input.observedDemandCount * 15)
      : Math.min(75, 25 + input.sourceCount * 18)
  );
  const growth = clamp100(freshness >= 80 && input.sourceCount >= 1 ? 72 : 45);
  const platformOpportunity = clamp100(
    /\b(how|why|guide|update|deadline|visa|scholarship|ielts|tips|mistake)\b/i.test(lower) ? 84 : 62
  );
  const competition = clamp100(input.hasOfficialSource ? 45 : 60);
  const accuracy = clamp100(input.hasOfficialSource ? 90 : input.sourceCount > 0 ? 68 : 30);
  const contentOpportunity = clamp100((audienceRelevance * 0.5) + (platformOpportunity * 0.3) + ((100 - competition) * 0.2));
  const isTimeSensitive = /\b(deadline|update|2026|2027|intake|closing|new rule|policy|breaking)\b/i.test(lower);
  const expiry = isTimeSensitive ? 82 : 35;

  const finalScore = clamp100(
    freshness * 0.14 +
      searchDemand * 0.14 +
      growth * 0.10 +
      audienceRelevance * 0.22 +
      platformOpportunity * 0.12 +
      (100 - competition) * 0.08 +
      accuracy * 0.12 +
      contentOpportunity * 0.08
  );

  let classification: TrendClassification = "consistently_relevant";
  if (!input.hasOfficialSource && input.sourceCount === 0) classification = "unverified_needs_research";
  else if (isTimeSensitive && freshness >= 75) classification = "breaking_time_sensitive";
  else if (growth >= 70 && freshness >= 70) classification = "rising";
  else if (/\b(january|september|autumn|spring|intake|ramadan|eid|winter|summer)\b/i.test(lower)) classification = "seasonal";
  else if (freshness <= 40 && searchDemand < 40) classification = "declining";

  const reason = [
    `Audience relevance ${audienceRelevance}/100 (${keywordHits} ALO domain matches)`,
    `Freshness ${freshness}/100`,
    `Accuracy ${accuracy}/100 (${input.hasOfficialSource ? "authoritative/official source present" : "needs official verification"})`,
    `Demand ${searchDemand}/100 (${input.observedDemandCount !== undefined ? `${input.observedDemandCount} observed internal inquiries` : `${input.sourceCount} public source signal(s)`})`,
  ].join("; ");

  return {
    freshness,
    searchDemand,
    growth,
    audienceRelevance,
    platformOpportunity,
    competition,
    accuracy,
    contentOpportunity,
    expiry,
    finalScore,
    classification,
    reason,
  };
}

export async function getTrendCategories(): Promise<string[]> {
  try {
    const row = await db.omniRouterState.findUnique({ where: { key: "trend_categories" } });
    if (row?.value) {
      const parsed = JSON.parse(row.value) as unknown;
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string" && x.trim().length > 0)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to defaults if DB state absent
  }
  return [...DEFAULT_TREND_CATEGORIES];
}

export async function updateTrendCategories(categories: string[]): Promise<string[]> {
  const cleaned = Array.from(new Set(categories.map((c) => c.trim()).filter(Boolean))).slice(0, 40);
  const finalList = cleaned.length > 0 ? cleaned : [...DEFAULT_TREND_CATEGORIES];
  await db.omniRouterState.upsert({
    where: { key: "trend_categories" },
    create: { key: "trend_categories", value: JSON.stringify(finalList) },
    update: { value: JSON.stringify(finalList) },
  });
  return finalList;
}

function classifyCategory(text: string, categories: string[]): string {
  const lower = text.toLowerCase();
  if (/\b(visa|immigration|ukvi|cas)\b/.test(lower)) return categories.find((c) => /visa/i.test(c)) ?? categories[0];
  if (/\b(scholarship|funding|grant|bursary|chevening|daad)\b/.test(lower)) return categories.find((c) => /scholarship/i.test(c)) ?? categories[0];
  if (/\b(ielts|english|toefl|pte|language)\b/.test(lower)) return categories.find((c) => /ielts|english/i.test(c)) ?? categories[0];
  if (/\b(uk|britain|london|british)\b/.test(lower)) return categories.find((c) => /uk/i.test(c)) ?? categories[0];
  if (/\b(australia|sydney|melbourne)\b/.test(lower)) return categories.find((c) => /australia/i.test(c)) ?? categories[0];
  if (/\b(canada|toronto|vancouver)\b/.test(lower)) return categories.find((c) => /canada/i.test(c)) ?? categories[0];
  if (/\b(europe|germany|france|netherlands|schengen)\b/.test(lower)) return categories.find((c) => /europe/i.test(c)) ?? categories[0];
  if (/\b(ai|artificial intelligence|automation|digital)\b/.test(lower)) return categories.find((c) => /ai/i.test(c)) ?? categories[0];
  if (/\b(career|job|employability|graduate)\b/.test(lower)) return categories.find((c) => /career/i.test(c)) ?? categories[0];
  if (/\b(deadline|intake|admission)\b/.test(lower)) return categories.find((c) => /admission|deadline/i.test(c)) ?? categories[0];
  return categories[0] ?? "Study abroad";
}

function buildTopicReport(params: {
  title: string;
  category: string;
  countryRegion: string;
  sourceLinks: TopicResearchReport["sourceLinks"];
  keyFacts: string[];
  officialSourceVerified: boolean;
  observedDemandCount?: number;
  summary?: string;
}): TopicResearchReport {
  const claimCheck = analyzeEducationalClaimText(`${params.title} ${params.summary ?? ""}`);
  const score = scoreTrendCandidate({
    title: params.title,
    category: params.category,
    publishedAt: params.sourceLinks[0]?.publishedAt ? new Date(params.sourceLinks[0].publishedAt) : new Date(),
    hasOfficialSource: params.officialSourceVerified,
    sourceCount: params.sourceLinks.length,
    observedDemandCount: params.observedDemandCount,
    summary: params.summary,
  });

  const recheckDays = score.classification === "breaking_time_sensitive" ? 7 : 30;
  const expiryOrRecheckDate = new Date(Date.now() + recheckDays * 86_400_000).toISOString().slice(0, 10);

  return {
    topicTitle: params.title,
    category: params.category,
    countryRegion: params.countryRegion,
    researchedAt: new Date().toISOString(),
    sourceLinks: params.sourceLinks,
    keyFacts: params.keyFacts.length > 0 ? params.keyFacts : ["Requires verified source confirmation before publishing."],
    officialSourceVerified: params.officialSourceVerified,
    searchIntent: score.classification === "breaking_time_sensitive" ? "deadline_alert" : "informational",
    audienceQuestions: [
      `How does "${params.title}" affect students and parents in Bangladesh?`,
      `What are the verified steps, documents, or deadlines for ${params.title}?`,
    ],
    competingContentObservations:
      params.sourceLinks.length > 0
        ? `Observed ${params.sourceLinks.length} source item(s); differentiate with accurate Bengali guidance and official citation links.`
        : "No external articles crawled yet; verify competing coverage before filming.",
    suggestedAngles: [
      "Step-by-step parent & student breakdown (Bengali)",
      "Myth vs Verified Official Rule",
      "Deadline & document checklist",
    ],
    suggestedFormats: ["fb_reel_script", "ig_reel_script", "yt_shorts_script", "seo_blog", "website_faq"],
    suggestedKeywords: [
      params.title.toLowerCase().slice(0, 60),
      `${params.category.toLowerCase()} bangladesh`,
      `${params.countryRegion.toLowerCase()} student guide 2026`,
    ],
    riskAndAccuracyNotes:
      claimCheck.reason ||
      (params.officialSourceVerified
        ? "Supported by official/institutional feed; verify dates before posting."
        : "Unverified public signal — confirm against official university/government notice before publishing."),
    expiryOrRecheckDate,
    score,
  };
}

export async function runRealTimeTrendResearch(options?: {
  region?: string;
  customFeedUrls?: string[];
  queryFilter?: string;
}): Promise<{
  checkedAt: string;
  categories: string[];
  sources: TrendSourceHealth[];
  reports: TopicResearchReport[];
  risingThemes: string[];
  seasonalThemes: string[];
  contentGaps: string[];
  audienceQuestions: string[];
}> {
  const checkedAt = new Date().toISOString();
  const categories = await getTrendCategories();
  const sourceHealth: TrendSourceHealth[] = [];
  const reports: TopicResearchReport[] = [];

  // 1. Check connected official Google/YouTube/Meta APIs honestly
  const integrations = await db.integration.findMany({
    where: { provider: { in: ["google", "youtube", "meta"] }, status: "connected" },
    select: { provider: true, lastValidatedAt: true },
  });
  const connectedSet = new Set(integrations.map((i) => i.provider));

  for (const spec of DEFAULT_TREND_SOURCES) {
    if (spec.kind === "google_search_console" || spec.kind === "ga4") {
      const ok = connectedSet.has("google");
      sourceHealth.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        status: ok ? "connected" : "not_connected",
        checkedAt,
        itemsFound: 0,
        quotaNote: ok ? "OAuth connected; sync queries via SEO Intelligence" : "Requires Google OAuth connection",
        error: ok ? undefined : "Google OAuth token not connected in workspace.",
      });
      continue;
    }
    if (spec.kind === "youtube_api") {
      const ok = connectedSet.has("youtube") || connectedSet.has("google");
      sourceHealth.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        status: ok ? "connected" : "not_connected",
        checkedAt,
        itemsFound: 0,
        quotaNote: "10,000 units/day free quota when connected",
        error: ok ? undefined : "YouTube OAuth token not connected.",
      });
      continue;
    }
    if (spec.kind === "meta_creator") {
      const ok = connectedSet.has("meta");
      sourceHealth.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        status: ok ? "connected" : "not_connected",
        checkedAt,
        itemsFound: 0,
        quotaNote: "Meta Graph Business Use Case limits",
        error: ok ? undefined : "Meta Page / Instagram OAuth not connected.",
      });
      continue;
    }

    // 2. Aggregated non-PII CRM topic demand (NO names, emails, phones, or student IDs leave DB)
    if (spec.kind === "crm_aggregated") {
      try {
        const grouped = await db.lead.groupBy({
          by: ["targetCountry", "courseInterest"],
          _count: { id: true },
          orderBy: { _count: { id: "desc" } },
          take: 6,
        });
        let found = 0;
        for (const g of grouped) {
          const label = [g.targetCountry, g.courseInterest].filter(Boolean).join(" — ").trim();
          if (!label || g._count.id < 1) continue;
          found++;
          const topic = `${label} Admissions & Visa Guidance`;
          reports.push(
            buildTopicReport({
              title: topic,
              category: classifyCategory(topic, categories),
              countryRegion: g.targetCountry || options?.region || "BD",
              sourceLinks: [],
              keyFacts: [`Observed ${g._count.id} aggregated anonymized student inquiry cluster(s) in ALO CRM.`],
              officialSourceVerified: false,
              observedDemandCount: g._count.id,
              summary: topic,
            })
          );
        }
        sourceHealth.push({
          id: spec.id,
          name: spec.name,
          kind: spec.kind,
          status: "accessible",
          checkedAt,
          itemsFound: found,
          quotaNote: "Internal aggregated non-PII counts only (zero PII exposed)",
        });
      } catch (err) {
        sourceHealth.push({
          id: spec.id,
          name: spec.name,
          kind: spec.kind,
          status: "unreachable",
          checkedAt,
          itemsFound: 0,
          quotaNote: "Internal SQL query",
          error: err instanceof Error ? err.message : "CRM query unavailable",
        });
      }
      continue;
    }

    // 3. Existing ALO Website Video SEO records
    if (spec.kind === "website_seo") {
      try {
        const seoRecords = await db.videoSeoRecord.findMany({
          take: 5,
          orderBy: { updatedAt: "desc" },
          select: { primaryKeyword: true, region: true, watchSlug: true, updatedAt: true },
        });
        for (const rec of seoRecords) {
          reports.push(
            buildTopicReport({
              title: rec.primaryKeyword,
              category: classifyCategory(rec.primaryKeyword, categories),
              countryRegion: rec.region || "BD",
              sourceLinks: rec.watchSlug
                ? [{ title: rec.primaryKeyword, url: `/watch/${rec.watchSlug}`, publisher: "ALO Learning Journey", publishedAt: rec.updatedAt.toISOString(), trustTier: "verified_guide" }]
                : [],
              keyFacts: ["Existing ALO Video SEO target keyword; check for refresh or Reels spin-off."],
              officialSourceVerified: true,
              observedDemandCount: 1,
            })
          );
        }
        sourceHealth.push({
          id: spec.id,
          name: spec.name,
          kind: spec.kind,
          status: "accessible",
          checkedAt,
          itemsFound: seoRecords.length,
          quotaNote: "Internal database",
        });
      } catch (err) {
        sourceHealth.push({
          id: spec.id,
          name: spec.name,
          kind: spec.kind,
          status: "unreachable",
          checkedAt,
          itemsFound: 0,
          quotaNote: "Internal database",
          error: err instanceof Error ? err.message : "SEO query failed",
        });
      }
      continue;
    }

    // 4. Public RSS/Atom feeds via SSRF-safe publicHttp
    if (spec.url) {
      const safe = await isUrlSafe(spec.url);
      if (!safe) {
        sourceHealth.push({
          id: spec.id,
          name: spec.name,
          kind: spec.kind,
          status: "blocked",
          checkedAt,
          itemsFound: 0,
          quotaNote: "Blocked by SSRF guard",
          error: "URL failed SSRF safety check",
        });
        continue;
      }
      const feed = await fetchAndParseFeed(spec.url);
      if (!feed) {
        sourceHealth.push({
          id: spec.id,
          name: spec.name,
          kind: spec.kind,
          status: "unreachable",
          checkedAt,
          itemsFound: 0,
          quotaNote: "Public RSS/Atom feed",
          error: "Feed fetch timed out, returned non-2xx, or network is restricted in this environment.",
        });
        continue;
      }

      const relevantItems = feed.items
        .filter((item) => {
          const text = `${item.title} ${item.description ?? ""}`.toLowerCase();
          if (options?.queryFilter && !text.includes(options.queryFilter.toLowerCase())) return false;
          return spec.kind === "official_rss" || RELEVANT_KEYWORDS.some((kw) => text.includes(kw));
        })
        .slice(0, 6);

      for (const item of relevantItems) {
        reports.push(
          buildTopicReport({
            title: item.title,
            category: classifyCategory(`${item.title} ${item.description ?? ""}`, categories),
            countryRegion: spec.region,
            sourceLinks: [
              {
                title: item.title,
                url: item.link || spec.url,
                publisher: feed.title || spec.name,
                publishedAt: item.publishedAt.toISOString(),
                trustTier: spec.kind === "official_rss" ? "institutional" : "human_curated",
              },
            ],
            keyFacts: item.description ? [item.description.slice(0, 320)] : [],
            officialSourceVerified: spec.kind === "official_rss",
            summary: item.description ?? undefined,
          })
        );
      }

      sourceHealth.push({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        status: "accessible",
        checkedAt,
        itemsFound: relevantItems.length,
        quotaNote: "Public RSS/Atom (no API key required)",
      });
    }
  }

  // Optional custom verified public feeds provided by admin
  for (const rawUrl of options?.customFeedUrls ?? []) {
    const safe = await isUrlSafe(rawUrl);
    if (!safe) {
      sourceHealth.push({
        id: `custom-${rawUrl.slice(0, 24)}`,
        name: rawUrl,
        kind: "official_rss",
        status: "blocked",
        checkedAt,
        itemsFound: 0,
        quotaNote: "Blocked by SSRF guard",
        error: "Custom feed URL rejected by SSRF guard.",
      });
      continue;
    }
    const feed = await fetchAndParseFeed(rawUrl);
    if (!feed) {
      sourceHealth.push({
        id: `custom-${rawUrl.slice(0, 24)}`,
        name: rawUrl,
        kind: "official_rss",
        status: "unreachable",
        checkedAt,
        itemsFound: 0,
        quotaNote: "Custom public feed",
        error: "Could not fetch or parse feed.",
      });
      continue;
    }
    for (const item of feed.items.slice(0, 5)) {
      reports.push(
        buildTopicReport({
          title: item.title,
          category: classifyCategory(`${item.title} ${item.description ?? ""}`, categories),
          countryRegion: options?.region || "Global",
          sourceLinks: [
            {
              title: item.title,
              url: item.link || rawUrl,
              publisher: feed.title || rawUrl,
              publishedAt: item.publishedAt.toISOString(),
              trustTier: "verified_guide",
            },
          ],
          keyFacts: item.description ? [item.description.slice(0, 320)] : [],
          officialSourceVerified: true,
          summary: item.description ?? undefined,
        })
      );
    }
    sourceHealth.push({
      id: `custom-${rawUrl.slice(0, 24)}`,
      name: feed.title || rawUrl,
      kind: "official_rss",
      status: "accessible",
      checkedAt,
      itemsFound: Math.min(5, feed.items.length),
      quotaNote: "Custom public RSS/Atom",
    });
  }

  // Persist discovered reports into ContentOpportunityScore for review queue
  for (const r of reports) {
    const saved = await db.contentOpportunityScore.create({
      data: {
        topic: r.topicTitle.slice(0, 180),
        searchDemand: r.score.searchDemand,
        parentRelevance: r.score.audienceRelevance,
        bangladeshRelevance: r.countryRegion === "BD" ? 90 : 65,
        competition: r.score.competition,
        videoPotential: r.score.platformOpportunity,
        brandFit: r.score.contentOpportunity,
        finalScore: r.score.finalScore,
        rationale: JSON.stringify(r),
        approved: false,
        provider: r.officialSourceVerified ? "official-rss" : "trend-research",
      },
    });
    r.id = saved.id;
    r.approved = saved.approved;
    r.provider = saved.provider;
  }

  reports.sort((a, b) => b.score.finalScore - a.score.finalScore);

  const risingThemes = reports
    .filter((r) => r.score.classification === "rising" || r.score.classification === "breaking_time_sensitive")
    .slice(0, 6)
    .map((r) => r.topicTitle);
  const seasonalThemes = reports
    .filter((r) => r.score.classification === "seasonal" || /season|ramadan|eid|winter|summer|intake|admission|back to school/i.test(r.topicTitle))
    .slice(0, 6)
    .map((r) => r.topicTitle);
  const contentGaps = reports
    .filter((r) => r.score.competition >= 65)
    .slice(0, 6)
    .map((r) => `${r.topicTitle} (${r.category})`);
  const audienceQuestions = Array.from(new Set(reports.flatMap((r) => r.audienceQuestions))).slice(0, 10);

  return {
    checkedAt,
    categories,
    sources: sourceHealth,
    reports,
    risingThemes,
    seasonalThemes,
    contentGaps,
    audienceQuestions,
  };
}

export async function discoverAudienceIntelligence(options?: {
  segment?: string;
  customFeedUrls?: string[];
}): Promise<{
  collectedAt: string;
  segments: typeof AUDIENCE_INTELLIGENCE_SEGMENTS;
  insights: AudienceIntelligenceInsight[];
  privacyNote: string;
}> {
  const discovery = await runRealTimeTrendResearch({
    region: "BD",
    customFeedUrls: options?.customFeedUrls,
  });

  const insights: AudienceIntelligenceInsight[] = discovery.reports.slice(0, 12).map((r, idx) => {
    const seg =
      options?.segment ||
      AUDIENCE_INTELLIGENCE_SEGMENTS[idx % AUDIENCE_INTELLIGENCE_SEGMENTS.length].label;
    const primarySource = r.sourceLinks[0];
    return {
      sourceUrl: primarySource?.url || "internal://alo/research",
      sourceName: primarySource?.publisher || "ALO Internal Research",
      collectedAt: r.researchedAt,
      topic: r.topicTitle,
      audienceSegment: seg,
      audienceRelevance: r.score.audienceRelevance,
      evidence: r.keyFacts[0] || r.score.reason,
      confidence: r.officialSourceVerified ? "high" : r.sourceLinks.length > 0 ? "medium" : "low",
      suggestedAngle: r.suggestedAngles[0] || "Parent-guided Bengali/English educational activity",
    };
  });

  return {
    collectedAt: discovery.checkedAt,
    segments: AUDIENCE_INTELLIGENCE_SEGMENTS,
    insights,
    privacyNote: "Aggregated educational & public research only — zero child PII and zero individual behavioral profiling.",
  };
}

export async function listTrendOpportunities(limit = 40): Promise<TopicResearchReport[]> {
  const rows = await db.contentOpportunityScore.findMany({
    orderBy: [{ approved: "desc" }, { finalScore: "desc" }, { createdAt: "desc" }],
    take: limit,
  });

  return rows.map((row) => {
    try {
      if (row.rationale && row.rationale.trim().startsWith("{")) {
        const parsed = JSON.parse(row.rationale) as TopicResearchReport;
        return { ...parsed, id: row.id, approved: row.approved, provider: row.provider };
      }
    } catch {
      // Legacy plain-text rationale fallback
    }
    return {
      id: row.id,
      topicTitle: row.topic,
      category: "Study abroad",
      countryRegion: "BD",
      researchedAt: row.createdAt.toISOString(),
      sourceLinks: [],
      keyFacts: row.rationale ? [row.rationale] : [],
      officialSourceVerified: false,
      searchIntent: "informational",
      audienceQuestions: [],
      competingContentObservations: "Legacy opportunity score entry.",
      suggestedAngles: ["Educational breakdown"],
      suggestedFormats: ["fb_reel_script", "seo_blog"],
      suggestedKeywords: [row.topic.toLowerCase()],
      riskAndAccuracyNotes: "Needs source verification before publishing.",
      expiryOrRecheckDate: new Date(row.createdAt.getTime() + 30 * 86_400_000).toISOString().slice(0, 10),
      score: {
        freshness: 50,
        searchDemand: row.searchDemand,
        growth: 50,
        audienceRelevance: row.parentRelevance,
        platformOpportunity: row.videoPotential,
        competition: row.competition,
        accuracy: 40,
        contentOpportunity: row.brandFit,
        expiry: 40,
        finalScore: row.finalScore,
        classification: "unverified_needs_research",
        reason: row.rationale || "Legacy score record",
      },
      approved: row.approved,
      provider: row.provider,
    };
  });
}

export async function promoteTrendToProductionProject(params: {
  opportunityId: string;
  language?: string;
  format?: string;
}) {
  const opp = await db.contentOpportunityScore.findUnique({ where: { id: params.opportunityId } });
  if (!opp) throw new Error("Trend opportunity not found");

  let report: TopicResearchReport | null = null;
  try {
    if (opp.rationale?.trim().startsWith("{")) {
      report = JSON.parse(opp.rationale) as TopicResearchReport;
    }
  } catch {
    report = null;
  }

  await db.contentOpportunityScore.update({
    where: { id: opp.id },
    data: { approved: true },
  });

  const project = await db.productionProject.create({
    data: {
      title: opp.topic.slice(0, 180),
      description: report?.keyFacts?.join(" ") || opp.rationale || opp.topic,
      category: report?.category || "Study abroad",
      ageSuitability: "students-parents",
      targetAudience: "Bangladeshi students & parents",
      learningObjective: `Deliver accurate, verified guidance on ${opp.topic}`,
      language: params.language || "bn",
      format: params.format || "short_15_30",
      stage: "research",
      reviewStatus: "research_pending",
      sourceIdeaId: opp.id,
    },
  });

  if (report?.sourceLinks?.length) {
    for (const src of report.sourceLinks) {
      await db.researchSource.create({
        data: {
          projectId: project.id,
          title: src.title.slice(0, 180),
          url: src.url,
          publisher: src.publisher,
          trustTier: src.trustTier || "human_curated",
          summary: report.keyFacts.join(" ").slice(0, 1000) || null,
          accessedAt: new Date(report.researchedAt || Date.now()),
        },
      });
    }
  }

  return { project, report };
}
