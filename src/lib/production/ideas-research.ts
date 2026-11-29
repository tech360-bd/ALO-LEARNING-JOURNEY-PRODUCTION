import { db } from "@/lib/db";
import { chainChat } from "@/lib/ai-chain";
import { composeCoreAgentPrompt } from "@/lib/production/core-agent-bridge";

export const EDUCATIONAL_CATEGORIES = [
  { id: "early-childhood", label: "Early Childhood Learning" },
  { id: "alphabet-language", label: "Alphabet & Language Learning" },
  { id: "numbers-math", label: "Numbers & Basic Mathematics" },
  { id: "science-experiments", label: "Child-Safe Science Experiments" },
  { id: "creativity-drawing", label: "Creativity & Drawing" },
  { id: "moral-stories", label: "Moral Stories & Good Habits" },
  { id: "parenting-education", label: "Parenting Education" },
  { id: "parent-child-activities", label: "Parent-Child Activities" },
  { id: "emotional-development", label: "Emotional Development" },
  { id: "everyday-life-skills", label: "Everyday Life Skills" },
  { id: "reading-storytelling", label: "Reading & Storytelling" },
] as const;

export const SCRIPT_FORMATS = [
  { id: "short_15_30", label: "15-30s Short / Reel / TikTok", defaultSec: 25 },
  { id: "clip_30_60", label: "30-60s Educational Clip", defaultSec: 45 },
  { id: "lesson_1_3m", label: "1-3 min Mini Lesson", defaultSec: 120 },
  { id: "video_5_10m", label: "5-10 min Educational Video", defaultSec: 420 },
  { id: "parent_long", label: "Long Parent-Focused Video (10+ min)", defaultSec: 720 },
] as const;

const MEDICAL_PSYCH_KEYWORDS = [
  "autism", "adhd", "diagnos", "disorder", "medication", "medicine", "syrup",
  "vaccine", "fever", "allergy", "therapy", "depression", "anxiety", "trauma",
  "pediatrician", "doctor", "symptom", "disease", "infection", "dosage",
  "ওষুধ", "জ্বর", "অটিজম", "চিকিৎসা", "ডাক্তার", "রোগ", "মানসিক রোগ", "ভ্যাকসিন",
];

const UNSAFE_ACTIVITY_KEYWORDS = [
  "unattended water", "hot stove", "open flame", "lighter", "matches", "knife",
  "blade", "scissors unattended", "button battery", "bleach", "chemical",
  "choking hazard", "small bead", "high ladder", "electrical outlet",
  "আগুন", "ছুরি", "ব্লেড", "ব্যাটারি", "বিষ", "অসতর্ক", "গলায় আটকা",
];

export interface ClaimAnalysis {
  claimText: string;
  claimType: "educational" | "developmental" | "safety" | "medical" | "psychological";
  requiresQualifiedReview: boolean;
  safetyFlag: boolean;
  reason: string | null;
}

/**
 * Deterministic pre-screening for factual/developmental/safety claims.
 * Never fabricates external citations or claims an expert reviewed the content.
 */
export function analyzeEducationalClaimText(text: string): ClaimAnalysis {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  const isUnsafe = UNSAFE_ACTIVITY_KEYWORDS.some((kw) => lower.includes(kw));
  const isMedicalOrPsych = MEDICAL_PSYCH_KEYWORDS.some((kw) => lower.includes(kw));

  let claimType: ClaimAnalysis["claimType"] = "educational";
  if (isUnsafe) claimType = "safety";
  else if (/\b(autism|adhd|therapy|anxiety|depression|trauma|মানসিক)\b/i.test(lower)) claimType = "psychological";
  else if (isMedicalOrPsych) claimType = "medical";
  else if (/\b(milestone|month|year|speech|motor|cognitive|বিকাশ|মাস|বছর)\b/i.test(lower)) claimType = "developmental";

  const reasons: string[] = [];
  if (isUnsafe) reasons.push("Contains potentially unsafe child activity keywords; requires adult supervision check.");
  if (isMedicalOrPsych) reasons.push("Contains medical/developmental/psychological claim requiring qualified review.");

  return {
    claimText: clean,
    claimType,
    requiresQualifiedReview: isMedicalOrPsych || isUnsafe,
    safetyFlag: isUnsafe,
    reason: reasons.length > 0 ? reasons.join(" ") : null,
  };
}

export async function generateEducationalIdeas(input: {
  seedTopic: string;
  category?: string;
  ageSuitability?: string;
  language?: string;
  format?: string;
  count?: number;
}) {
  const count = Math.min(6, Math.max(1, input.count ?? 3));
  const category = input.category || "early-childhood";
  const ageSuitability = input.ageSuitability || "2-5y";
  const language = input.language || "bn";
  const format = input.format || "video_5_10m";

  const fallbackIdeas = [
    {
      title: `${input.seedTopic.trim()} — Practical Parent & Child Activity`,
      description: `Hands-on ${category} lesson for ages ${ageSuitability} led by real family presenters with everyday household items.`,
      learningObjective: `Help children aged ${ageSuitability} practice core observation and language skills around ${input.seedTopic.trim()}.`,
      targetAudience: `Parents & children (${ageSuitability})`,
      parentQuestions: [
        `How can parents practice ${input.seedTopic.trim()} safely at home in 10 minutes a day?`,
        `What signs show my child (${ageSuitability}) is enjoying and learning from this activity?`,
      ],
      estimatedDurationSec: SCRIPT_FORMATS.find((f) => f.id === format)?.defaultSec ?? 180,
    },
    {
      title: `${input.seedTopic.trim()} — Story & Question Time`,
      description: `Interactive storytelling episode encouraging children to respond aloud and parents to guide gently without pressure.`,
      learningObjective: `Build curiosity, vocabulary, and turn-taking through guided parent-child dialogue.`,
      targetAudience: `Families (${ageSuitability})`,
      parentQuestions: [`What open-ended questions keep toddlers engaged during storytime?`],
      estimatedDurationSec: 120,
    },
    {
      title: `${input.seedTopic.trim()} — 45s Quick Home Tip`,
      description: `Short, actionable parent demonstration showing one safe, realistic routine step.`,
      learningObjective: `Give busy parents one immediately usable educational activity.`,
      targetAudience: `Parents of ${ageSuitability} children`,
      parentQuestions: [`How do I adapt this if my child loses focus quickly?`],
      estimatedDurationSec: 45,
    },
  ].slice(0, count);

  const aiRes = await chainChat(
    [
      {
        role: "system",
        content: composeCoreAgentPrompt(
          ["trend_research", "topic_ideation", "research", "safety_guardian", "fact_check"],
          "Act as an educational curriculum planner for Learning Journey, a family-run channel featuring real parents and a young child. " +
            "Return a JSON array of ideas with fields: title, description, learningObjective, targetAudience, parentQuestions (array), estimatedDurationSec (number). " +
            "Never fabricate research citations, medical guarantees, or expert endorsements. Distinguish trend hypotheses from verified facts; do not claim live trend data unless a source is actually supplied."
        ),
      },
      {
        role: "user",
        content: `Generate ${count} original educational video ideas for topic "${input.seedTopic}" in language "${language}", category "${category}", age group "${ageSuitability}", preferred format "${format}". Return valid JSON array only.`,
      },
    ],
    { maxTokens: 900, temperature: 0.4 },
    () => JSON.stringify(fallbackIdeas)
  );

  let ideas = fallbackIdeas;
  let aiGenerated = false;
  if (!aiRes.fallback) {
    try {
      const jsonMatch = aiRes.text.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : aiRes.text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        ideas = parsed.slice(0, count).map((item: Record<string, unknown>, idx: number) => ({
          title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 180) : fallbackIdeas[idx % fallbackIdeas.length].title,
          description: typeof item.description === "string" ? item.description.trim() : fallbackIdeas[idx % fallbackIdeas.length].description,
          learningObjective: typeof item.learningObjective === "string" ? item.learningObjective.trim() : fallbackIdeas[idx % fallbackIdeas.length].learningObjective,
          targetAudience: typeof item.targetAudience === "string" ? item.targetAudience.trim() : `Parents & children (${ageSuitability})`,
          parentQuestions: Array.isArray(item.parentQuestions) ? item.parentQuestions.map(String).slice(0, 4) : [],
          estimatedDurationSec: Math.max(15, Math.min(1800, Number(item.estimatedDurationSec) || 180)),
        }));
        aiGenerated = true;
      }
    } catch {
      ideas = fallbackIdeas;
    }
  }

  return {
    ideas,
    aiGenerated,
    provider: aiRes.fallback ? "deterministic-curriculum-template" : `${aiRes.provider}:${aiRes.model}`,
  };
}

export async function validateProjectResearchReadiness(projectId: string) {
  const [sources, claims] = await Promise.all([
    db.researchSource.findMany({ where: { projectId } }),
    db.educationalClaim.findMany({ where: { projectId } }),
  ]);

  const unverified = claims.filter((c) => c.verificationStatus === "unverified" || c.verificationStatus === "uncertain");
  const unsafeFlagged = claims.filter((c) => c.verificationStatus === "flagged_unsafe");
  const needsQualified = claims.filter((c) => c.requiresQualifiedReview && c.verificationStatus !== "verified");
  const unlinked = claims.filter((c) => c.verificationStatus === "verified" && !c.sourceId);

  const ready =
    sources.length > 0 &&
    unverified.length === 0 &&
    unsafeFlagged.length === 0 &&
    needsQualified.length === 0 &&
    unlinked.length === 0;

  return {
    ready,
    sourceCount: sources.length,
    claimCount: claims.length,
    unverifiedCount: unverified.length,
    unsafeFlaggedCount: unsafeFlagged.length,
    qualifiedReviewPendingCount: needsQualified.length,
    verifiedWithoutSourceCount: unlinked.length,
  };
}
