import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import { PLATFORM_CAPABILITY_MATRIX } from "@/lib/social/capability-matrix";
import {
  claimNextProductionJob,
  enqueueProductionJob,
  enqueuePublishingItem,
  generateOrganicGrowthRecommendations,
  processPublishingQueueItem,
  syncPlatformAnalytics,
} from "@/lib/production/jobs-and-growth";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId") || undefined;

  const [queueItems, jobs, growth] = await Promise.all([
    db.publishingQueueItem.findMany({
      where: projectId ? { projectId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.productionJob.findMany({
      where: projectId ? { projectId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    generateOrganicGrowthRecommendations(projectId),
  ]);

  return NextResponse.json({
    capabilityMatrix: PLATFORM_CAPABILITY_MATRIX,
    queueItems,
    jobs,
    growth,
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  if (body.action === "enqueue_publish") {
    const item = await enqueuePublishingItem({
      projectId: String(body.projectId),
      platform: body.platform as "youtube" | "facebook" | "tiktok",
      assetId: body.assetId ? String(body.assetId) : undefined,
      clipId: body.clipId ? String(body.clipId) : undefined,
      thumbnailId: body.thumbnailId ? String(body.thumbnailId) : undefined,
      title: String(body.title || "Learning Journey Educational Video"),
      caption: String(body.caption || ""),
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
      madeForKidsConfirmed: Boolean(body.madeForKidsConfirmed),
      tiktokPrivacyLevel: typeof body.tiktokPrivacyLevel === "string" ? body.tiktokPrivacyLevel : undefined,
    });
    return NextResponse.json({ item }, { status: 201 });
  }

  if (body.action === "dispatch_publish") {
    const result = await processPublishingQueueItem(String(body.queueItemId));
    return NextResponse.json(result, { status: result.ok ? 200 : 202 });
  }

  if (body.action === "sync_analytics") {
    const result = await syncPlatformAnalytics({
      platform: body.platform as "youtube" | "facebook" | "tiktok",
      projectId: body.projectId ? String(body.projectId) : undefined,
      publishingItemId: body.publishingItemId ? String(body.publishingItemId) : undefined,
      remoteVideoId: body.remoteVideoId ? String(body.remoteVideoId) : undefined,
    });
    return NextResponse.json(result);
  }

  if (body.action === "create_experiment") {
    const { projectId, title, hypothesis, variableType, controlLabel, variantLabel } = body;
    if (!projectId || !title || !hypothesis) {
      return NextResponse.json({ error: "projectId, title, and hypothesis are required." }, { status: 400 });
    }
    const experiment = await db.organicGrowthExperiment.create({
      data: {
        projectId: String(projectId),
        title: String(title).trim(),
        hypothesis: String(hypothesis).trim(),
        variableType: String(variableType || "opening_hook"),
        controlLabel: String(controlLabel || "Control A"),
        variantLabel: String(variantLabel || "Variant B"),
        status: "running",
      },
    });
    return NextResponse.json({ experiment }, { status: 201 });
  }

  if (body.action === "enqueue_job") {
    const job = await enqueueProductionJob({
      projectId: body.projectId ? String(body.projectId) : undefined,
      jobType: String(body.jobType || "analytics_sync"),
      targetId: body.targetId ? String(body.targetId) : undefined,
      payload: typeof body.payload === "object" && body.payload ? body.payload : {},
    });
    return NextResponse.json({ job }, { status: 201 });
  }

  if (body.action === "claim_next_job") {
    const job = await claimNextProductionJob();
    return NextResponse.json({ job });
  }

  return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
}
