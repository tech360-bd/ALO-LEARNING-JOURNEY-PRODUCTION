import { NextResponse } from "next/server";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  buildAudienceRetentionIntelligence,
  cancelProductionJob,
  dispatchNextProductionJob,
  generateGrowthControlSummary,
  getPublishingCalendar,
  listProductionJobs,
  recordGrowthExperimentResult,
} from "@/lib/production/jobs-and-growth";
import { evaluatePlatformSeoScores } from "@/lib/production/seo-studio";
import {
  runContentRepurposingWorkflow,
  runSearchOpportunityWorkflow,
  runTrendToVideoMilestone,
} from "@/lib/production/growth-workflows";
import { generateGrowthStrategy } from "@/lib/production/strategy-engine";
import { getFullSocialCapabilityReport } from "@/lib/social/capability-matrix";
import {
  analyzeContentSeoIntelligence,
  auditPublicUrlTechnicalSeo,
} from "@/lib/production/seo-intelligence";
import { getGrowthCostAndProviderReport } from "@/lib/production/cost-monitor";
import type { VideoAspectKey } from "@/lib/production/video-factory";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const url = new URL(req.url);
  const search = url.searchParams.get("search") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const daysRaw = Number(url.searchParams.get("days") ?? "0");
  const days = Number.isFinite(daysRaw) && daysRaw > 0 ? daysRaw : undefined;

  const [summary, socialMatrix, seoIntelligence, costMonitor, recentJobs, calendar, retentionIntelligence] =
    await Promise.all([
      generateGrowthControlSummary(),
      getFullSocialCapabilityReport(),
      analyzeContentSeoIntelligence(),
      getGrowthCostAndProviderReport(),
      listProductionJobs({ search, status, days, limit: 30 }),
      getPublishingCalendar({ days: 14 }),
      buildAudienceRetentionIntelligence(),
    ]);

  return NextResponse.json({
    summary,
    socialMatrix,
    seoIntelligence,
    costMonitor,
    recentJobs,
    calendar,
    retentionIntelligence,
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  try {
    if (body.action === "run_trend_to_video") {
      const result = await runTrendToVideoMilestone({
        topic: typeof body.topic === "string" ? body.topic : undefined,
        sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
        sourceTitle: typeof body.sourceTitle === "string" ? body.sourceTitle : undefined,
        publisher: typeof body.publisher === "string" ? body.publisher : undefined,
        language: body.language === "en" ? "en" : "bn",
        aspect: typeof body.aspect === "string" ? (body.aspect as VideoAspectKey) : "9:16",
        platform: body.platform === "youtube" || body.platform === "tiktok" ? body.platform : "facebook",
        idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
      });
      return NextResponse.json({ milestone: result }, { status: 201 });
    }

    if (body.action === "run_repurpose") {
      if (typeof body.sourceProjectId !== "string" || !body.sourceProjectId.trim()) {
        return NextResponse.json({ error: "sourceProjectId is required." }, { status: 400 });
      }
      const result = await runContentRepurposingWorkflow({
        sourceProjectId: body.sourceProjectId.trim(),
        targetAspect: typeof body.aspect === "string" ? (body.aspect as VideoAspectKey) : "9:16",
      });
      return NextResponse.json({ milestone: result }, { status: 201 });
    }

    if (body.action === "run_search_opportunity") {
      if (typeof body.query !== "string" || !body.query.trim()) {
        return NextResponse.json({ error: "query is required." }, { status: 400 });
      }
      const result = await runSearchOpportunityWorkflow({
        query: body.query.trim(),
        targetUrl: typeof body.targetUrl === "string" ? body.targetUrl : undefined,
      });
      return NextResponse.json({ milestone: result }, { status: 201 });
    }

    if (body.action === "dispatch_next_job") {
      const dispatch = await dispatchNextProductionJob();
      return NextResponse.json({ dispatch });
    }

    if (body.action === "technical_seo_audit") {
      if (typeof body.url !== "string" || !body.url.trim()) {
        return NextResponse.json({ error: "url is required." }, { status: 400 });
      }
      const audit = await auditPublicUrlTechnicalSeo(body.url.trim());
      return NextResponse.json({ audit });
    }

    if (body.action === "generate_strategy") {
      if (typeof body.topic !== "string" || !body.topic.trim()) {
        return NextResponse.json({ error: "topic is required." }, { status: 400 });
      }
      const strategy = await generateGrowthStrategy({
        topic: body.topic.trim(),
        category: typeof body.category === "string" ? body.category : undefined,
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
        language: body.language === "en" ? "en" : "bn",
      });
      return NextResponse.json({ strategy }, { status: 201 });
    }

    if (body.action === "cancel_job") {
      if (typeof body.jobId !== "string" || !body.jobId.trim()) {
        return NextResponse.json({ error: "jobId is required." }, { status: 400 });
      }
      const job = await cancelProductionJob(
        body.jobId.trim(),
        typeof body.reason === "string" && body.reason.trim() ? body.reason.trim() : undefined
      );
      return NextResponse.json({ job });
    }

    if (body.action === "platform_seo_scores") {
      if (typeof body.title !== "string" || typeof body.description !== "string") {
        return NextResponse.json({ error: "title and description are required." }, { status: 400 });
      }
      const platformSeo = evaluatePlatformSeoScores({
        title: body.title,
        description: body.description,
        primaryKeyword: typeof body.primaryKeyword === "string" ? body.primaryKeyword : body.title,
        secondaryKeywords: Array.isArray(body.secondaryKeywords) ? body.secondaryKeywords.map(String) : [],
        hasChaptersOrClips: Boolean(body.hasChaptersOrClips),
        hasCaptions: Boolean(body.hasCaptions),
        hasTranscript: Boolean(body.hasTranscript),
        hasThumbnail: Boolean(body.hasThumbnail),
        hasEducationalSummary: Boolean(body.hasEducationalSummary),
        claimsVerified: Boolean(body.claimsVerified),
        watchPageComplete: Boolean(body.watchPageComplete ?? true),
      });
      return NextResponse.json({ platformSeo });
    }

    if (body.action === "record_experiment") {
      if (typeof body.experimentId !== "string" || !body.experimentId.trim()) {
        return NextResponse.json({ error: "experimentId is required." }, { status: 400 });
      }
      const experiment = await recordGrowthExperimentResult({
        experimentId: body.experimentId.trim(),
        variantAViews: Number(body.variantAViews ?? 0),
        variantBViews: Number(body.variantBViews ?? 0),
        variantARetention: Number(body.variantARetention ?? 0),
        variantBRetention: Number(body.variantBRetention ?? 0),
        sampleSize: Number(body.sampleSize ?? 0),
        testPeriod: typeof body.testPeriod === "string" ? body.testPeriod : "14d",
        platform: typeof body.platform === "string" ? body.platform : "youtube",
        baseline: typeof body.baseline === "string" ? body.baseline : "prior_4_videos",
        confidenceLimitations:
          typeof body.confidenceLimitations === "string"
            ? body.confidenceLimitations
            : "Small sample organic observation; not statistically significant.",
        recommendation:
          typeof body.recommendation === "string"
            ? body.recommendation
            : "Continue measuring retention in real platform analytics.",
      });
      return NextResponse.json({ experiment });
    }

    if (body.action === "export_report") {
      const [summary, socialMatrix, seoIntelligence, costMonitor, recentJobs] = await Promise.all([
        generateGrowthControlSummary(),
        getFullSocialCapabilityReport(),
        analyzeContentSeoIntelligence(),
        getGrowthCostAndProviderReport(),
        listProductionJobs({ limit: 50 }),
      ]);
      return NextResponse.json({
        exportedAt: new Date().toISOString(),
        summary,
        socialMatrix,
        seoIntelligence,
        costMonitor,
        recentJobs,
      });
    }

    return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Growth workflow action failed." },
      { status: 500 }
    );
  }
}
