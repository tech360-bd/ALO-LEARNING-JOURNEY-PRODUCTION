import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  dispatchNextProductionJob,
  generateGrowthControlSummary,
} from "@/lib/production/jobs-and-growth";
import {
  runContentRepurposingWorkflow,
  runSearchOpportunityWorkflow,
  runTrendToVideoMilestone,
} from "@/lib/production/growth-workflows";
import { getFullSocialCapabilityReport } from "@/lib/social/capability-matrix";
import {
  analyzeContentSeoIntelligence,
  auditPublicUrlTechnicalSeo,
} from "@/lib/production/seo-intelligence";
import { getGrowthCostAndProviderReport } from "@/lib/production/cost-monitor";
import type { VideoAspectKey } from "@/lib/production/video-factory";

export async function GET() {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const [summary, socialMatrix, seoIntelligence, costMonitor, recentJobs] = await Promise.all([
    generateGrowthControlSummary(),
    getFullSocialCapabilityReport(),
    analyzeContentSeoIntelligence(),
    getGrowthCostAndProviderReport(),
    db.productionJob.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  return NextResponse.json({
    summary,
    socialMatrix,
    seoIntelligence,
    costMonitor,
    recentJobs,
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

    return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Growth workflow action failed." },
      { status: 500 }
    );
  }
}
