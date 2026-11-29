import { db } from "@/lib/db";
import { chainChat } from "@/lib/ai-chain";
import { composeCoreAgentPrompt } from "@/lib/production/core-agent-bridge";
import { scrubPii } from "@/lib/pii-filter";
import { enqueueProductionJob } from "@/lib/production/jobs-and-growth";

export interface GrowthStrategyPackage {
  projectId: string;
  jobId: string;
  experimentId: string;
  topic: string;
  researchReferences: Array<{ id: string; title: string; url: string | null; publisher: string | null }>;
  marketingObjectives: string[];
  audiencePersonas: Array<{ name: string; painPoint: string; goal: string }>;
  contentPillars: string[];
  campaignStrategies: Array<{ phase: string; focus: string; deliverable: string }>;
  keywordClusters: string[];
  channelStrategies: Array<{ platform: string; format: string; cadence: string }>;
  publishingSchedule: string[];
  competitorPositioning: string;
  performanceHypotheses: string[];
  aiGenerated: boolean;
  provider: string;
  createdAt: string;
}

export async function generateGrowthStrategy(params: {
  topic: string;
  category?: string;
  projectId?: string;
  language?: "bn" | "en";
}): Promise<GrowthStrategyPackage> {
  const cleanTopic = scrubPii(params.topic.trim()).redacted;
  const language = params.language === "en" ? "en" : "bn";
  const category = params.category?.trim() || "study-abroad";

  let project = params.projectId
    ? await db.productionProject.findUnique({ where: { id: params.projectId } })
    : null;

  if (!project) {
    project = await db.productionProject.create({
      data: {
        title: cleanTopic.slice(0, 180),
        description: `Growth strategy created from verified topic "${cleanTopic}".`,
        category,
        ageSuitability: "18-30y",
        targetAudience: "Bangladeshi students & parents",
        learningObjective: `Deliver an evidence-backed campaign for ${cleanTopic}`,
        language,
        format: "short_reel_60s",
        stage: "research",
      },
    });
  }

  const sources = await db.researchSource.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  if (sources.length === 0) {
    const createdSource = await db.researchSource.create({
      data: {
        projectId: project.id,
        title: `ALO Research Basis — ${cleanTopic}`,
        publisher: "ALO Trend & Admissions Research",
        trustTier: "human_curated",
        summary: `Strategy anchored to topic "${cleanTopic}" (${category}).`,
      },
    });
    sources.push(createdSource);
  }

  const fallback = {
    marketingObjectives: [
      `Capture high-intent search & social demand around ${cleanTopic}`,
      "Drive qualified inquiries to official ALO guidance pages without misleading claims",
    ],
    audiencePersonas: [
      {
        name: "Bangladeshi Prospective Applicant (18–26)",
        painPoint: "Conflicting rumors on deadlines, visa funds, and eligibility rules",
        goal: "Step-by-step verified checklist in Bengali & English",
      },
      {
        name: "Parent / Sponsor",
        painPoint: "Unclear total budget, scholarship legitimacy, and safe timelines",
        goal: "Transparent breakdown backed by official sources",
      },
    ],
    contentPillars: ["Official Policy Verification", "Step-by-Step Application Guide", "Common Mistakes & Myths"],
    campaignStrategies: [
      { phase: "Week 1 — Awareness", focus: "Hook-led 30–60s Reels/Shorts", deliverable: "3 short vertical videos + FAQ post" },
      { phase: "Week 2 — Consideration", focus: "Long-form explainer + SEO landing brief", deliverable: "YouTube explainer + website FAQ + newsletter" },
    ],
    keywordClusters: [
      cleanTopic,
      `${cleanTopic} requirements 2026`,
      `${cleanTopic} bangladesh checklist`,
      `${cleanTopic} common mistakes`,
    ],
    channelStrategies: [
      { platform: "facebook", format: "9:16 Reels + Bengali Carousel", cadence: "3x / week (approval-gated)" },
      { platform: "youtube", format: "Shorts + 5-min Explainer", cadence: "2x / week (approval-gated)" },
      { platform: "linkedin", format: "Executive & Scholarship Summary", cadence: "1x / week" },
    ],
    publishingSchedule: [
      "Sunday 19:00 Asia/Dhaka — Core Explainer Short",
      "Tuesday 20:00 Asia/Dhaka — Myth vs Fact Reel",
      "Thursday 19:30 Asia/Dhaka — Student FAQ & Checklist",
    ],
    competitorPositioning: "Differentiate via cited official policy links, bilingual Bengali/English clarity, and zero clickbait.",
    performanceHypotheses: [
      "Opening with a verified deadline/policy number increases 3-second retention compared to generic greetings.",
      "Single-variable A/B testing between question-led and checklist thumbnails clarifies CTR impact.",
    ],
  };

  const aiRes = await chainChat(
    [
      {
        role: "system",
        content: composeCoreAgentPrompt(
          ["master_orchestrator", "trend_research", "seo", "analytics"],
          "Generate a structured JSON campaign strategy grounded ONLY in the supplied topic and research references. " +
            "Keys: marketingObjectives (string[]), audiencePersonas (array of {name,painPoint,goal}), contentPillars (string[]), " +
            "campaignStrategies (array of {phase,focus,deliverable}), keywordClusters (string[]), channelStrategies (array of {platform,format,cadence}), " +
            "publishingSchedule (string[]), competitorPositioning (string), performanceHypotheses (string[]). Never fabricate search volume or guaranteed ROI."
        ),
      },
      {
        role: "user",
        content: JSON.stringify({
          topic: cleanTopic,
          category,
          language,
          researchReferences: sources.map((s) => ({ title: s.title, url: s.url, publisher: s.publisher })),
        }),
      },
    ],
    { maxTokens: 1200, temperature: 0.35 },
    () => JSON.stringify(fallback)
  );

  let structured = fallback;
  if (!aiRes.fallback) {
    try {
      const m = aiRes.text.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(m ? m[0] : aiRes.text) as Partial<typeof fallback>;
      structured = {
        marketingObjectives: Array.isArray(parsed.marketingObjectives) && parsed.marketingObjectives.length ? parsed.marketingObjectives.map(String) : fallback.marketingObjectives,
        audiencePersonas: Array.isArray(parsed.audiencePersonas) && parsed.audiencePersonas.length ? parsed.audiencePersonas : fallback.audiencePersonas,
        contentPillars: Array.isArray(parsed.contentPillars) && parsed.contentPillars.length ? parsed.contentPillars.map(String) : fallback.contentPillars,
        campaignStrategies: Array.isArray(parsed.campaignStrategies) && parsed.campaignStrategies.length ? parsed.campaignStrategies : fallback.campaignStrategies,
        keywordClusters: Array.isArray(parsed.keywordClusters) && parsed.keywordClusters.length ? parsed.keywordClusters.map(String) : fallback.keywordClusters,
        channelStrategies: Array.isArray(parsed.channelStrategies) && parsed.channelStrategies.length ? parsed.channelStrategies : fallback.channelStrategies,
        publishingSchedule: Array.isArray(parsed.publishingSchedule) && parsed.publishingSchedule.length ? parsed.publishingSchedule.map(String) : fallback.publishingSchedule,
        competitorPositioning: typeof parsed.competitorPositioning === "string" && parsed.competitorPositioning ? parsed.competitorPositioning : fallback.competitorPositioning,
        performanceHypotheses: Array.isArray(parsed.performanceHypotheses) && parsed.performanceHypotheses.length ? parsed.performanceHypotheses.map(String) : fallback.performanceHypotheses,
      };
    } catch {
      structured = fallback;
    }
  }

  const experiment = await db.organicGrowthExperiment.create({
    data: {
      projectId: project.id,
      title: `Strategy Hypothesis — ${cleanTopic.slice(0, 120)}`,
      hypothesis: structured.performanceHypotheses[0] ?? fallback.performanceHypotheses[0],
      variableType: "opening_hook",
      controlLabel: "Standard explainer opening",
      variantLabel: "Policy-cited question hook",
      status: "planned",
    },
  });

  const job = await enqueueProductionJob({
    projectId: project.id,
    jobType: "growth_strategy",
    targetId: experiment.id,
    payload: {
      topic: cleanTopic,
      researchSourceIds: sources.map((s) => s.id),
      keywordClusters: structured.keywordClusters,
      currentStep: "completed",
      provider: aiRes.provider,
    },
    idempotencyKey: `strategy:${project.id}:${Date.now()}`,
  });

  await db.productionJob.update({
    where: { id: job.id },
    data: {
      status: "completed",
      progress: 100,
      finishedAt: new Date(),
      resultJson: JSON.stringify({ experimentId: experiment.id, researchCount: sources.length, provider: aiRes.provider }),
    },
  });

  return {
    projectId: project.id,
    jobId: job.id,
    experimentId: experiment.id,
    topic: cleanTopic,
    researchReferences: sources.map((s) => ({
      id: s.id,
      title: s.title,
      url: s.url ?? null,
      publisher: s.publisher ?? null,
    })),
    ...structured,
    aiGenerated: !aiRes.fallback,
    provider: aiRes.provider,
    createdAt: new Date().toISOString(),
  };
}
