import { db } from "@/lib/db";
import { chainChat } from "@/lib/ai-chain";
import { AGENTS } from "@/lib/agents";
import { composeCoreAgentPrompt } from "@/lib/production/core-agent-bridge";
import { scrubPii } from "@/lib/pii-filter";
import { estimateCost } from "@/lib/cost-estimator";

export const CONTENT_FORMATS_15 = [
  "research_article",
  "seo_blog",
  "fb_post",
  "fb_reel_script",
  "ig_reel_script",
  "yt_shorts_script",
  "yt_long_script",
  "linkedin_post",
  "ig_carousel",
  "infographic_brief",
  "newsletter",
  "website_faq",
  "short_caption",
  "bn_version",
  "en_version",
] as const;

export type ContentFormatKey = (typeof CONTENT_FORMATS_15)[number];

export const REELS_VARIATION_ANGLES = [
  { id: "question_led", label: "Question-led opening" },
  { id: "surprising_fact", label: "Surprising verified fact" },
  { id: "myth_vs_fact", label: "Myth vs fact" },
  { id: "step_by_step", label: "Step-by-step explanation" },
  { id: "mistakes_to_avoid", label: "Mistakes to avoid" },
  { id: "case_study", label: "Short case study" },
  { id: "deadline_reminder", label: "Deadline reminder" },
  { id: "student_faq", label: "Student FAQ" },
  { id: "expert_explanation", label: "Expert explanation" },
  { id: "story_based", label: "Story-based educational content" },
] as const;

export type ReelsVariationAngle = (typeof REELS_VARIATION_ANGLES)[number]["id"];

export interface MultiFormatContentBundle {
  projectId: string;
  topic: string;
  sourceIds: string[];
  provider: string;
  model: string;
  estimatedCostUsd: number;
  piiRedactionCount: number;
  canonicalAgentsReferenced: string[];
  formats: Record<ContentFormatKey, string>;
  reelsVariations: Array<{
    angle: ReelsVariationAngle;
    hook: string;
    body: string;
    onScreenText: string[];
    cta: string;
  }>;
  generatedAt: string;
}

function buildDeterministicFormats(topic: string, facts: string[], sources: string[]): Record<ContentFormatKey, string> {
  const factLine = facts.length > 0 ? facts.join(" ") : `Verified guidance on ${topic} for Bangladeshi students and parents.`;
  const srcNote = sources.length > 0 ? `Sources: ${sources.join(", ")}` : "Verify official source links prior to publishing.";

  return {
    research_article: `# ${topic} — Verified Research Brief\n\n## Key Verified Facts\n${factLine}\n\n## Context for Students & Families\nUnderstand eligibility, documentation, and realistic timelines without relying on rumours.\n\n## References\n${srcNote}`,
    seo_blog: `# ${topic}: Complete Step-by-Step Guide (2026)\n\n${factLine}\n\n## Checklist Before Applying\n1. Verify official requirements.\n2. Prepare academic & financial documents early.\n3. Confirm official deadlines.\n\n${srcNote}`,
    fb_post: `${topic} সম্পর্কে সঠিক ও যাচাইকৃত তথ্য জেনে নিন।\n\nমূল বিষয়:\n• ${factLine}\n• গুজব নয়, সবসময় অফিশিয়াল উৎস থেকে তথ্য যাচাই করুন।\n\nপ্রশ্ন থাকলে কমেন্ট করুন।`,
    fb_reel_script: `[0-3s Hook] "${topic} নিয়ে সবচেয়ে জরুরি সত্যটা জানেন তো?"\n[3-18s Body] ${factLine}\n[18-26s Checklist] আবেদন বা সিদ্ধান্ত নেওয়ার আগে অবশ্যই অফিশিয়াল ওয়েবসাইট থেকে তারিখ ও শর্ত যাচাই করুন।\n[26-30s CTA] সঠিক গাইড পেতে ভিডিওটি সেভ করুন এবং আপনার প্রশ্ন কমেন্টে লিখুন।`,
    ig_reel_script: `[Visual Hook] Bold text card: ${topic}\n[Narration] ${factLine}\n[Carousel/Overlay] Save this checklist before deadlines close.\n[CTA] Save & share with a friend planning to study abroad.`,
    yt_shorts_script: `[Hook 0-3s] Stop scrolling if you are checking ${topic}!\n[Explanation 3-35s] ${factLine}\n[Action 35-45s] Check our watch page and official links in the pinned comment.`,
    yt_long_script: `Intro: Welcome to ALO Learning Journey. Today we examine ${topic} in full detail.\nSection 1 — Official Rules: ${factLine}\nSection 2 — Common Mistakes: Skipping primary source verification.\nSection 3 — Next Steps & FAQ.\nOutro: Subscribe for evidence-based educational updates.`,
    linkedin_post: `Key insight on ${topic}:\n\n${factLine}\n\nFor education advisors and families: verified information and early preparation prevent costly mistakes.\n\n${srcNote}`,
    ig_carousel: `Slide 1: ${topic} (What Actually Matters)\nSlide 2: Core Fact — ${factLine.slice(0, 120)}\nSlide 3: Common Mistake to Avoid\nSlide 4: Document & Timeline Checklist\nSlide 5: Verify at Official Source + Save Post`,
    infographic_brief: `Title: ${topic} at a Glance | 3 Blocks: (1) Official Requirement, (2) Timeline/Deadline, (3) Verified Source URL | Colors: Amber & Slate | Font: Hind Siliguri.`,
    newsletter: `Subject: ${topic} — Verified Update for Families\n\nHello,\n\nHere is our verified update on ${topic}:\n${factLine}\n\n${srcNote}\n\nWarm regards,\nALO Learning Journey`,
    website_faq: `Q: What should families verify first about ${topic}?\nA: ${factLine}\n\nQ: Where are sources verified?\nA: ${srcNote}`,
    short_caption: `${topic} — যাচাইকৃত তথ্য ও করণীয়। বিস্তারিত জানতে সেভ করে রাখুন। #ALOLearningJourney #EducationUpdate`,
    bn_version: `${topic} — বাংলা সারসংক্ষেপ:\n${factLine}\nসবসময় অফিশিয়াল সূত্র মিলিয়ে পরবর্তী ধাপ অনুসরণ করুন।`,
    en_version: `${topic} — English Summary:\n${factLine}\nAlways confirm dates and rules against official institutional notices.`,
  };
}

function buildDeterministicReelsVariations(topic: string, facts: string[]): MultiFormatContentBundle["reelsVariations"] {
  const core = facts[0] || `Verified facts about ${topic}`;
  return [
    {
      angle: "question_led",
      hook: `${topic} নিয়ে এই ভুলটা কি আপনিও করছেন?`,
      body: `অনেকেই যাচাই না করে সিদ্ধান্ত নেন। আসল তথ্য হলো: ${core}`,
      onScreenText: [topic, "যাচাইকৃত তথ্য দেখুন", "অফিশিয়াল সূত্র মিলিয়ে নিন"],
      cta: "আপনার প্রশ্ন কমেন্টে লিখুন, পরের রিলসে উত্তর দেব।",
    },
    {
      angle: "myth_vs_fact",
      hook: `গুজব বনাম সত্য: ${topic}`,
      body: `গুজব: সব নিয়ম সবার জন্য এক। সত্য: ${core}`,
      onScreenText: ["ভুল ধারণা ❌", "যাচাইকৃত সত্য ✅", "সংরক্ষণ করুন"],
      cta: "বন্ধুদের সাথে শেয়ার করে সঠিক তথ্য পৌঁছে দিন।",
    },
    {
      angle: "step_by_step",
      hook: `${topic} — ৩টি সহজ ধাপে প্রস্তুতি`,
      body: `ধাপ ১: অফিশিয়াল ওয়েবসাইট দেখুন। ধাপ ২: ${core}। ধাপ ৩: সময়মতো ডকুমেন্ট গুছিয়ে রাখুন।`,
      onScreenText: ["ধাপ ১: যাচাই", "ধাপ ২: প্রস্তুতি", "ধাপ ৩: আবেদন"],
      cta: "চেকলিস্টের জন্য ভিডিওটি সেভ করুন।",
    },
    {
      angle: "mistakes_to_avoid",
      hook: `${topic} — যে ৩টি ভুল এড়িয়ে চলবেন`,
      body: `ভুল তথ্য বিশ্বাস করা, শেষ মুহূর্ত পর্যন্ত অপেক্ষা করা, এবং মূল শর্ত না পড়া। মনে রাখুন: ${core}`,
      onScreenText: ["ভুল #১: গুজব", "ভুল #২: দেরি", "সঠিক উপায় ✅"],
      cta: "নিরাপদ গাইডের জন্য ফলো করুন।",
    },
  ];
}

export async function generateMultiFormatBundle(params: {
  projectId: string;
  angles?: ReelsVariationAngle[];
}): Promise<MultiFormatContentBundle> {
  const [project, researchSources, educationalClaims] = await Promise.all([
    db.productionProject.findUnique({ where: { id: params.projectId } }),
    db.researchSource.findMany({ where: { projectId: params.projectId } }),
    db.educationalClaim.findMany({ where: { projectId: params.projectId } }),
  ]);
  if (!project) throw new Error("ProductionProject not found");

  const sourceIds = researchSources.map((s) => s.id);
  const sourceLabels = researchSources.map((s) => `${s.publisher || s.title}${s.url ? ` (${s.url})` : ""}`);
  const facts = [
    ...researchSources.map((s) => s.summary).filter((x): x is string => Boolean(x)),
    ...educationalClaims.map((c) => c.claimText),
  ].slice(0, 5);

  // Scrub any accidental PII before sending context to AI router
  const safeInput = scrubPii(
    JSON.stringify({
      title: project.title,
      category: project.category,
      language: project.language,
      objective: project.learningObjective,
      facts,
      sources: sourceLabels,
    })
  );

  const agentIds = ["trend_research", "content_writer", "bn_brand_voice", "seo", "platform_formatter", "safety_guardian"];
  const usedAgents = agentIds
    .map((id) => AGENTS.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  const fallbackFormats = buildDeterministicFormats(project.title, facts, sourceLabels);
  const aiRes = await chainChat(
    [
      {
        role: "system",
        content: composeCoreAgentPrompt(
          agentIds,
          "Create distinct platform-adapted drafts (NOT identical copy-paste) for keys: " +
            CONTENT_FORMATS_15.join(", ") +
            ". Return valid JSON object with those keys only. Never invent citations or statistics."
        ),
      },
      {
        role: "user",
        content: `Create adapted multi-format content from this verified brief: ${safeInput.redacted}`,
      },
    ],
    { maxTokens: 1600, temperature: 0.45 },
    () => JSON.stringify(fallbackFormats)
  );

  let formats = fallbackFormats;
  if (!aiRes.fallback) {
    try {
      const m = aiRes.text.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(m ? m[0] : aiRes.text) as Record<string, unknown>;
      const merged = { ...fallbackFormats };
      for (const key of CONTENT_FORMATS_15) {
        if (typeof parsed[key] === "string" && parsed[key].trim().length > 10) {
          merged[key] = parsed[key].trim();
        }
      }
      formats = merged;
    } catch {
      formats = fallbackFormats;
    }
  }

  const reelsVariations = buildDeterministicReelsVariations(project.title, facts);
  const cost = estimateCost(aiRes.provider, aiRes.model, aiRes.promptTokens ?? 0, aiRes.completionTokens ?? 0);

  // Persist into ProductionScript + ContentPackage so lineage to project & sources is durable
  await db.productionScript.create({
    data: {
      projectId: project.id,
      format: project.format,
      language: project.language,
      titleSuggestionsJson: JSON.stringify([project.title, formats.short_caption.slice(0, 90)]),
      openingHook: reelsVariations[0]?.hook || formats.fb_reel_script.slice(0, 140),
      presenterDialogue: formats.fb_reel_script,
      narration: formats.bn_version,
      scenesScriptJson: JSON.stringify({ formats, reelsVariations, sourceIds }),
      childQuestionsJson: JSON.stringify([formats.website_faq]),
      parentInstructions: formats.newsletter,
      learningOutcomesJson: JSON.stringify([project.learningObjective || project.title]),
      closingSection: formats.en_version,
      cta: reelsVariations[0]?.cta || "Save & follow for verified updates.",
      suggestedDurationSec: 35,
      aiGenerated: !aiRes.fallback,
      provider: aiRes.provider,
      status: "draft",
    },
  });

  await db.productionProject.update({
    where: { id: project.id },
    data: { stage: "script", reviewStatus: "script_review" },
  });

  return {
    projectId: project.id,
    topic: project.title,
    sourceIds,
    provider: aiRes.provider,
    model: aiRes.model,
    estimatedCostUsd: cost.estimatedCostUsd,
    piiRedactionCount: safeInput.redactions.length,
    canonicalAgentsReferenced: usedAgents.map((a) => a.id),
    formats,
    reelsVariations,
    generatedAt: new Date().toISOString(),
  };
}
