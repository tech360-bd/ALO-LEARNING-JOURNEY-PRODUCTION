import crypto from "node:crypto";
import path from "node:path";
import { db } from "@/lib/db";
import { evaluatePublishSafetyGate } from "@/lib/production/child-safety";
import { resolvePlatformCredential } from "@/lib/social/capability-matrix";
import {
  addVideoToYouTubePlaylist,
  fetchYouTubeAnalytics,
  setYouTubeThumbnail,
  uploadYouTubeVideo,
} from "@/lib/social/youtube-adapter";
import { publishFacebookPageVideo, fetchFacebookVideoInsights } from "@/lib/social/facebook-adapter";
import {
  buildManualPublishingPackage,
  initTikTokInboxDraftUpload,
  publishTikTokVideo,
  type TikTokPrivacyLevel,
} from "@/lib/social/tiktok-adapter";

export async function enqueueProductionJob(params: {
  projectId?: string;
  jobType: string;
  targetId?: string;
  payload: Record<string, unknown>;
  idempotencyKey?: string;
  maxAttempts?: number;
}) {
  const key =
    params.idempotencyKey ||
    crypto
      .createHash("sha256")
      .update(`${params.projectId ?? "global"}:${params.jobType}:${params.targetId ?? ""}:${JSON.stringify(params.payload)}`)
      .digest("hex");

  const existing = await db.productionJob.findUnique({ where: { idempotencyKey: key } });
  if (existing) return existing;

  return db.productionJob.create({
    data: {
      projectId: params.projectId ?? null,
      jobType: params.jobType,
      targetId: params.targetId ?? null,
      status: "queued",
      idempotencyKey: key,
      payloadJson: JSON.stringify(params.payload),
      maxRetries: params.maxAttempts ?? 3,
      auditHistoryJson: JSON.stringify([{ ts: new Date().toISOString(), event: "enqueued" }]),
    },
  });
}

export async function recoverStaleProductionJobs() {
  const now = new Date();
  const res = await db.productionJob.updateMany({
    where: {
      status: "running",
      lockedUntil: { lt: now },
    },
    data: {
      status: "queued",
      lockedUntil: null,
      lockToken: null,
      errorDetail: "Recovered stale worker lock after lease expiry.",
    },
  });
  return res.count;
}

export async function claimNextProductionJob(lockSeconds = 300) {
  await recoverStaleProductionJobs();
  const candidate = await db.productionJob.findFirst({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
  });
  if (!candidate) return null;

  const lockToken = crypto.randomUUID();
  const lockedUntil = new Date(Date.now() + lockSeconds * 1000);
  const claimed = await db.productionJob.updateMany({
    where: { id: candidate.id, status: "queued" },
    data: {
      status: "running",
      lockToken,
      lockedUntil,
      startedAt: candidate.startedAt ?? new Date(),
      retryCount: { increment: 1 },
    },
  });
  if (claimed.count === 0) return null;

  return db.productionJob.findUnique({ where: { id: candidate.id } });
}

export async function enqueuePublishingItem(params: {
  projectId: string;
  platform: "youtube" | "facebook" | "tiktok";
  assetId?: string;
  clipId?: string;
  thumbnailId?: string;
  title: string;
  caption: string;
  tags?: string[];
  scheduledAt?: Date | null;
  timezone?: string;
  madeForKidsConfirmed?: boolean;
  tiktokPrivacyLevel?: string;
}) {
  const idempotencyKey = crypto
    .createHash("sha256")
    .update(
      `${params.projectId}:${params.platform}:${params.assetId ?? ""}:${params.clipId ?? ""}:${params.title.trim()}`
    )
    .digest("hex");

  const existing = await db.publishingQueueItem.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  const gate = await evaluatePublishSafetyGate({
    projectId: params.projectId,
    platform: params.platform,
    madeForKidsConfirmed: params.madeForKidsConfirmed,
  });

  return db.publishingQueueItem.create({
    data: {
      projectId: params.projectId,
      platform: params.platform,
      assetId: params.assetId ?? null,
      clipId: params.clipId ?? null,
      thumbnailId: params.thumbnailId ?? null,
      title: params.title.slice(0, 180),
      caption: params.caption,
      metadataJson: JSON.stringify({
        tags: params.tags ?? [],
        safetyGate: gate,
      }),
      scheduledAt: params.scheduledAt ?? null,
      timezone: params.timezone || "Asia/Dhaka",
      idempotencyKey,
      status: gate.allowed ? (params.scheduledAt ? "scheduled" : "approved") : "pending_review",
      madeForKidsConfirmed: Boolean(params.madeForKidsConfirmed),
      tiktokPrivacyLevel: params.tiktokPrivacyLevel ?? (params.platform === "tiktok" ? "SELF_ONLY" : null),
      lastError: gate.allowed ? null : gate.reasons.join(" "),
    },
  });
}

export async function processPublishingQueueItem(queueItemId: string, companyId?: string) {
  const item = await db.publishingQueueItem.findUnique({
    where: { id: queueItemId },
    include: { project: true },
  });
  if (!item) return { ok: false, status: "not_found", message: "Publishing queue item not found." };

  if (item.status === "published" && (item.providerVideoId || item.providerPostId)) {
    return {
      ok: true,
      status: "already_published",
      remotePostId: item.providerVideoId || item.providerPostId,
      publishedUrl: item.publishedUrl,
      message: "Idempotent guard: this queue item was already published.",
    };
  }

  // Re-evaluate mandatory Child Safety & Consent Gate immediately prior to dispatch
  const gate = await evaluatePublishSafetyGate({
    projectId: item.projectId,
    platform: item.platform as "youtube" | "facebook" | "tiktok",
    madeForKidsConfirmed: item.madeForKidsConfirmed,
  });

  if (!gate.allowed) {
    await db.publishingQueueItem.update({
      where: { id: item.id },
      data: {
        status: "pending_review",
        lastError: gate.reasons.join(" "),
      },
    });
    return {
      ok: false,
      status: "blocked_safety_gate",
      reasons: gate.reasons,
      manualSteps: gate.manualSteps,
      message: gate.reasons.join(" "),
    };
  }

  // Resolve rendered video file path from clip or media asset latest processed version
  let mediaFilePath: string | null = null;
  if (item.clipId) {
    const clip = await db.videoClip.findUnique({ where: { id: item.clipId } });
    mediaFilePath = clip?.outputFilePath ?? null;
  } else if (item.assetId) {
    const asset = await db.productionMediaAsset.findUnique({
      where: { id: item.assetId },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
    });
    mediaFilePath = asset?.versions[0]?.filePath ?? asset?.originalFilePath ?? null;
  }

  if (!mediaFilePath) {
    await db.publishingQueueItem.update({
      where: { id: item.id },
      data: {
        status: "failed",
        lastError: "No rendered media asset or short clip attached to this queue item.",
      },
    });
    return {
      ok: false,
      status: "blocked_missing_media",
      message: "Attach a rendered media asset or clip before publishing.",
    };
  }

  const resolvedPath = path.isAbsolute(mediaFilePath)
    ? mediaFilePath
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), mediaFilePath);

  const cred = await resolvePlatformCredential(
    item.platform as "youtube" | "facebook" | "tiktok",
    companyId
  );

  const meta = safeParseJsonObj(item.metadataJson);
  const tags = Array.isArray(meta.tags) ? meta.tags.map(String) : [];

  if (!cred.configured || !cred.accessToken) {
    const reason =
      cred.reason ||
      `External OAuth connection missing for ${item.platform}. Configure credentials and connect account first.`;
    const manualPackage = buildManualPublishingPackage({
      platform: item.platform as "youtube" | "facebook" | "tiktok",
      title: item.title,
      caption: item.caption || item.title,
      tags,
      videoRelPath: mediaFilePath,
      reason,
    });
    await db.publishingQueueItem.update({
      where: { id: item.id },
      data: {
        status: "retry_pending",
        lastError: reason,
        providerResponseJson: JSON.stringify({ manualPackage }),
      },
    });
    return {
      ok: false,
      status: "blocked_external_setup",
      message: reason,
      manualPackage,
    };
  }

  await db.publishingQueueItem.update({
    where: { id: item.id },
    data: { status: "publishing", retryCount: { increment: 1 } },
  });

  if (item.platform === "youtube") {
    const res = await uploadYouTubeVideo({
      accessToken: cred.accessToken,
      filePath: resolvedPath,
      title: item.title,
      description: item.caption || item.title,
      tags,
      privacyStatus: "private",
      selfDeclaredMadeForKids: gate.madeForKidsDecision === "made_for_kids",
      defaultLanguage: item.project.language || "bn",
      publishAtIso: item.scheduledAt ? item.scheduledAt.toISOString() : undefined,
    });

    if (!res.ok) {
      await db.publishingQueueItem.update({
        where: { id: item.id },
        data: {
          status: "failed",
          lastError: res.error ?? "YouTube upload failed.",
          providerResponseJson: JSON.stringify(res),
        },
      });
      return { ok: false, status: "failed", message: res.error };
    }

    if (item.thumbnailId && res.videoId) {
      const thumb = await db.thumbnailAsset.findUnique({ where: { id: item.thumbnailId } });
      if (thumb?.imagePath) {
        const thumbPath = path.isAbsolute(thumb.imagePath)
          ? thumb.imagePath
          : path.resolve(/*turbopackIgnore: true*/ process.cwd(), thumb.imagePath);
        await setYouTubeThumbnail({ accessToken: cred.accessToken, videoId: res.videoId, imagePath: thumbPath });
      }
    }

    let playlistResult: Awaited<ReturnType<typeof addVideoToYouTubePlaylist>> | null = null;
    if (res.videoId && typeof meta.playlistId === "string" && meta.playlistId.trim()) {
      playlistResult = await addVideoToYouTubePlaylist({
        accessToken: cred.accessToken,
        videoId: res.videoId,
        playlistId: meta.playlistId.trim(),
      });
    }

    await db.publishingQueueItem.update({
      where: { id: item.id },
      data: {
        status: "published",
        providerVideoId: res.videoId ?? null,
        processingStatus: res.processingStatus ?? "processing",
        publishedUrl: res.publishedUrl ?? null,
        publishedAt: new Date(),
        lastError: null,
        providerResponseJson: JSON.stringify({ ...res, playlistResult }),
      },
    });
    return {
      ok: true,
      status: "published",
      remotePostId: res.videoId,
      publishedUrl: res.publishedUrl,
      manualStudioNote: res.manualStudioNote,
    };
  }

  if (item.platform === "facebook") {
    if (!cred.accountId) {
      await db.publishingQueueItem.update({
        where: { id: item.id },
        data: {
          status: "retry_pending",
          lastError: "Facebook Page ID is missing on the connected Meta integration/social account.",
        },
      });
      return { ok: false, status: "blocked_external_setup", message: "Facebook Page ID missing." };
    }

    const res = await publishFacebookPageVideo({
      pageAccessToken: cred.accessToken,
      pageId: cred.accountId,
      filePath: resolvedPath,
      title: item.title,
      description: item.caption || item.title,
      isReel: Boolean(item.clipId),
    });

    if (!res.ok) {
      await db.publishingQueueItem.update({
        where: { id: item.id },
        data: {
          status: "failed",
          lastError: res.error ?? "Facebook publish failed.",
          providerResponseJson: JSON.stringify(res),
        },
      });
      return { ok: false, status: "failed", message: res.error };
    }

    await db.publishingQueueItem.update({
      where: { id: item.id },
      data: {
        status: "published",
        providerVideoId: res.videoId ?? null,
        providerPostId: res.videoId ?? null,
        publishedUrl: res.publishedUrl ?? null,
        publishedAt: new Date(),
        lastError: null,
        providerResponseJson: JSON.stringify(res),
      },
    });
    return { ok: true, status: "published", remotePostId: res.videoId, publishedUrl: res.publishedUrl };
  }

  // TikTok
  const ttRes = await publishTikTokVideo({
    accessToken: cred.accessToken,
    filePath: resolvedPath,
    title: item.title,
    privacyLevel: (item.tiktokPrivacyLevel || undefined) as TikTokPrivacyLevel | undefined,
  });

  if (!ttRes.ok) {
    if (ttRes.httpStatus === 403) {
      const draftRes = await initTikTokInboxDraftUpload({
        accessToken: cred.accessToken,
        filePath: resolvedPath,
      });
      if (draftRes.ok) {
        await db.publishingQueueItem.update({
          where: { id: item.id },
          data: {
            status: "draft_uploaded",
            providerPostId: draftRes.publishId ?? null,
            lastError: "Direct Post restricted (unaudited); uploaded to TikTok creator inbox draft for manual review & posting.",
            providerResponseJson: JSON.stringify({ ttRes, draftRes }),
          },
        });
        return {
          ok: true,
          status: "draft_uploaded",
          remotePostId: draftRes.publishId,
          message: "Uploaded to TikTok creator inbox draft; complete final publish inside TikTok app.",
        };
      }
    }
    const manualPackage = buildManualPublishingPackage({
      platform: "tiktok",
      title: item.title,
      caption: item.caption || item.title,
      tags,
      videoRelPath: mediaFilePath,
      reason: ttRes.error ?? "TikTok publish blocked/failed.",
    });
    await db.publishingQueueItem.update({
      where: { id: item.id },
      data: {
        status: ttRes.httpStatus === 403 ? "pending_review" : "failed",
        lastError: ttRes.error ?? "TikTok publish failed.",
        providerResponseJson: JSON.stringify({ ttRes, manualPackage }),
      },
    });
    return {
      ok: false,
      status: ttRes.httpStatus === 403 ? "blocked_external_setup" : "failed",
      message: ttRes.error,
      manualPackage,
    };
  }

  await db.publishingQueueItem.update({
    where: { id: item.id },
    data: {
      status: "published",
      providerPostId: ttRes.publishId ?? null,
      publishedAt: new Date(),
      lastError: null,
      providerResponseJson: JSON.stringify(ttRes),
    },
  });
  return { ok: true, status: "published", remotePostId: ttRes.publishId };
}

export async function syncPlatformAnalytics(params: {
  platform: "youtube" | "facebook" | "tiktok";
  projectId?: string;
  publishingItemId?: string;
  remoteVideoId?: string;
  companyId?: string;
}) {
  const cred = await resolvePlatformCredential(params.platform, params.companyId);
  if (!cred.configured || !cred.accessToken) {
    return {
      ok: false,
      status: "blocked_external_setup",
      message: cred.reason || `No OAuth credential configured for ${params.platform}.`,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - 28 * 86400_000).toISOString().slice(0, 10);

  if (params.platform === "youtube") {
    const res = await fetchYouTubeAnalytics({ accessToken: cred.accessToken, startDate: start, endDate: today });
    if (!res.ok || !res.metrics) return { ok: false, status: "failed", message: res.error };

    return {
      ok: true,
      status: "synced",
      record: await db.platformAnalyticsRecord.create({
        data: {
          projectId: params.projectId ?? null,
          publishingItemId: params.publishingItemId ?? null,
          platform: "youtube",
          externalPostId: params.remoteVideoId ?? "channel:MINE",
          dataSource: "youtube_analytics_api",
          views: res.metrics.views,
          watchTimeSec: res.metrics.watchTimeSec,
          avgViewDurationSec: res.metrics.avgViewDurationSec,
          retentionPct: res.metrics.retentionPct,
          shares: res.metrics.shares ?? 0,
          followerDelta: res.metrics.followerDelta,
          trafficSourcesJson: JSON.stringify(res.metrics),
        },
      }),
    };
  }

  if (params.platform === "facebook" && params.remoteVideoId) {
    const res = await fetchFacebookVideoInsights({
      pageAccessToken: cred.accessToken,
      videoId: params.remoteVideoId,
    });
    if (!res.ok || !res.metrics) return { ok: false, status: "failed", message: res.error };
    const record = await db.platformAnalyticsRecord.create({
      data: {
        projectId: params.projectId ?? null,
        publishingItemId: params.publishingItemId ?? null,
        platform: "facebook",
        externalPostId: params.remoteVideoId,
        dataSource: "facebook_insights_api",
        views: res.metrics.views,
        reach: res.metrics.reach,
        avgViewDurationSec: res.metrics.avgViewDurationSec,
        trafficSourcesJson: JSON.stringify(res.metrics),
      },
    });
    return { ok: true, status: "synced", record };
  }

  return {
    ok: false,
    status: "not_applicable_or_missing_id",
    message:
      params.platform === "facebook"
        ? "Supply remoteVideoId to fetch Facebook Video Insights."
        : "TikTok analytics sync requires audited video.list token + published video reference.",
  };
}

export async function generateOrganicGrowthRecommendations(projectId?: string) {
  const analytics = await db.platformAnalyticsRecord.findMany({
    where: projectId ? { projectId } : {},
    orderBy: { syncedAt: "desc" },
    take: 50,
  });

  const experiments = await db.organicGrowthExperiment.findMany({
    where: projectId ? { projectId } : {},
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const totalViews = analytics.reduce((acc, r) => acc + r.views, 0);
  const avgRetention =
    analytics.length > 0
      ? Number((analytics.reduce((acc, r) => acc + r.retentionPct, 0) / analytics.length).toFixed(1))
      : 0;
  const avgWatchSec =
    analytics.length > 0
      ? Number((analytics.reduce((acc, r) => acc + r.avgViewDurationSec, 0) / analytics.length).toFixed(1))
      : 0;

  const recommendations: Array<{ area: string; finding: string; singleVariableTest: string }> = [];

  if (analytics.length === 0) {
    recommendations.push({
      area: "Baseline Analytics Collection",
      finding: "No verified platform analytics snapshots recorded yet (no fabricated metrics).",
      singleVariableTest: "Publish 1 family learning video with explicit presenter intro and sync YouTube/Facebook insights after 48 hours.",
    });
  } else {
    if (avgRetention < 45) {
      recommendations.push({
        area: "3-Second Hook & Pacing",
        finding: `Average retention across ${analytics.length} snapshots is ${avgRetention}% (<45% target).`,
        singleVariableTest: "Test changing ONLY the opening 5-second visual hook from greeting-first to curiosity-question-first.",
      });
    }
    if (avgWatchSec < 30) {
      recommendations.push({
        area: "Watch Duration & Segment Clarity",
        finding: `Average view duration is ${avgWatchSec}s across recorded snapshots.`,
        singleVariableTest: "Test changing ONLY the chapter pacing (visual prop reveal within 15s) while keeping topic identical.",
      });
    }
    if (recommendations.length === 0) {
      recommendations.push({
        area: "Format & Series Replication",
        finding: `Healthy retention (${avgRetention}%) across ${totalViews} recorded views.`,
        singleVariableTest: "Test converting the top-performing 5-minute segment into a 45-second bilingual vertical Reel/Short.",
      });
    }
  }

  return {
    snapshotCount: analytics.length,
    totalViews,
    avgRetentionPct: avgRetention,
    avgViewDurationSec: avgWatchSec,
    activeExperiments: experiments,
    recommendations,
    complianceNote: "Organic recommendations rely solely on real recorded metrics and single-variable A/B tests—never fake engagement or bots.",
  };
}

function safeParseJsonObj(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function dispatchNextProductionJob(): Promise<{
  claimed: boolean;
  jobId?: string;
  jobType?: string;
  status?: string;
  error?: string;
}> {
  const job = await claimNextProductionJob(180);
  if (!job) return { claimed: false };

  const history = (() => {
    try {
      const h = JSON.parse(job.auditHistoryJson || "[]");
      return Array.isArray(h) ? h : [];
    } catch {
      return [];
    }
  })();

  const appendEvent = (event: string, detail?: string) =>
    JSON.stringify([...history, { ts: new Date().toISOString(), event, detail }]);

  try {
    const payload = safeParseJsonObj(job.payloadJson);
    let result: unknown = { executed: true };

    if (job.jobType === "publish" && job.targetId) {
      result = await processPublishingQueueItem(
        job.targetId,
        typeof payload.companyId === "string" ? payload.companyId : undefined
      );
    } else if (job.jobType === "analytics_sync" && typeof payload.platform === "string") {
      result = await syncPlatformAnalytics({
        projectId: job.projectId ?? undefined,
        publishingItemId: job.targetId ?? undefined,
        platform: payload.platform as "youtube" | "facebook" | "tiktok",
        remoteVideoId: typeof payload.remoteVideoId === "string" ? payload.remoteVideoId : undefined,
      });
    } else {
      result = { acknowledged: true, jobType: job.jobType, targetId: job.targetId };
    }

    await db.productionJob.update({
      where: { id: job.id },
      data: {
        status: "completed",
        progress: 100,
        lockToken: null,
        lockedUntil: null,
        resultJson: JSON.stringify(result),
        auditHistoryJson: appendEvent("completed"),
        finishedAt: new Date(),
      },
    });
    return { claimed: true, jobId: job.id, jobType: job.jobType, status: "completed" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Job execution error";
    const willRetry = job.retryCount < job.maxRetries;
    await db.productionJob.update({
      where: { id: job.id },
      data: {
        status: willRetry ? "retry_pending" : "failed",
        lockToken: null,
        lockedUntil: null,
        errorDetail: message,
        auditHistoryJson: appendEvent(willRetry ? "retry_pending" : "dead_letter_failed", message),
        finishedAt: willRetry ? null : new Date(),
      },
    });
    return {
      claimed: true,
      jobId: job.id,
      jobType: job.jobType,
      status: willRetry ? "retry_pending" : "failed",
      error: message,
    };
  }
}

export async function cancelProductionJob(jobId: string, reason = "Cancelled by operator") {
  const existing = await db.productionJob.findUnique({ where: { id: jobId } });
  if (!existing) throw new Error("ProductionJob not found");
  if (existing.status === "completed" || existing.status === "cancelled") {
    return existing;
  }

  const history = (() => {
    try {
      const h = JSON.parse(existing.auditHistoryJson || "[]");
      return Array.isArray(h) ? h : [];
    } catch {
      return [];
    }
  })();

  return db.productionJob.update({
    where: { id: jobId },
    data: {
      status: "cancelled",
      lockToken: null,
      lockedUntil: null,
      errorDetail: reason,
      auditHistoryJson: JSON.stringify([
        ...history,
        { ts: new Date().toISOString(), event: "cancelled", detail: reason },
      ]),
      finishedAt: new Date(),
    },
  });
}

export async function listProductionJobs(filters?: {
  search?: string;
  status?: string;
  days?: number;
  limit?: number;
}) {
  const since =
    filters?.days && filters.days > 0
      ? new Date(Date.now() - filters.days * 86_400_000)
      : undefined;

  const jobs = await db.productionJob.findMany({
    where: {
      ...(filters?.status && filters.status !== "all" ? { status: filters.status } : {}),
      ...(since ? { createdAt: { gte: since } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(100, Math.max(1, filters?.limit ?? 30)),
  });

  const q = filters?.search?.trim().toLowerCase();
  if (!q) return jobs;
  return jobs.filter((job) =>
    `${job.id} ${job.jobType} ${job.status} ${job.errorDetail ?? ""} ${job.payloadJson ?? ""}`
      .toLowerCase()
      .includes(q)
  );
}

export async function generateGrowthControlSummary() {
  const now = new Date().toISOString();
  const [
    researchedToday,
    highPotentialPending,
    scriptsGenerated,
    videosRendered,
    awaitingApproval,
    scheduledOrPublished,
    failedJobs,
    analytics,
    seoRecords,
  ] = await Promise.all([
    db.contentOpportunityScore.count({
      where: { createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
    }).catch(() => 0),
    db.contentOpportunityScore.count({ where: { approved: false, finalScore: { gte: 65 } } }).catch(() => 0),
    db.productionScript.count().catch(() => 0),
    db.productionMediaAsset.count({ where: { processingStatus: "ready" } }).catch(() => 0),
    db.childSafetyReview.count({ where: { status: "pending" } }).catch(() => 0),
    db.publishingQueueItem.count({ where: { status: { in: ["scheduled", "published"] } } }).catch(() => 0),
    db.publishingQueueItem.count({ where: { status: { in: ["failed", "retry_pending"] } } }).catch(() => 0),
    db.platformAnalyticsRecord.findMany({ orderBy: { syncedAt: "desc" }, take: 30 }).catch(() => []),
    db.videoSeoRecord.findMany({ orderBy: { updatedAt: "desc" }, take: 20 }).catch(() => []),
  ]);

  const fbReels = analytics.filter((a) => a.platform === "facebook");
  const ytShorts = analytics.filter((a) => a.platform === "youtube");
  const growthRecs = await generateOrganicGrowthRecommendations();

  return {
    collectedAt: now,
    dataSource: "prisma_production_tables",
    metrics: {
      researchedToday,
      highPotentialPending,
      scriptsGenerated,
      videosRendered,
      awaitingApproval,
      scheduledOrPublished,
      failedPublishingJobs: failedJobs,
      facebookReelsViews: fbReels.reduce((s, r) => s + r.views, 0),
      facebookReelsReach: fbReels.reduce((s, r) => s + r.reach, 0),
      youtubeViews: ytShorts.reduce((s, r) => s + r.views, 0),
      avgSeoScore: seoRecords.length
        ? Math.round(seoRecords.reduce((s, r) => s + r.totalScore, 0) / seoRecords.length)
        : 0,
      analyticsSnapshotsCount: analytics.length,
    },
    recommendations: growthRecs.recommendations,
    honestyNote:
      analytics.length === 0
        ? "Zero live platform analytics snapshots collected yet (source: Prisma PlatformAnalyticsRecord). Connect OAuth & sync to populate reach, watch time, and retention."
        : `Computed strictly from ${analytics.length} recorded PlatformAnalyticsRecord row(s).`,
  };
}

export async function getPublishingCalendar(params?: { days?: number; timeZone?: string }) {
  const days = Math.max(1, Math.min(60, params?.days ?? 14));
  const timeZone = params?.timeZone || "Asia/Dhaka";
  const now = new Date();
  const windowEnd = new Date(now.getTime() + days * 86400_000);

  const items = await db.publishingQueueItem.findMany({
    where: {
      OR: [
        { scheduledAt: { gte: new Date(now.getTime() - 7 * 86400_000), lte: windowEnd } },
        { scheduledAt: null },
      ],
    },
    include: { project: { select: { title: true, language: true, ageSuitability: true, reviewStatus: true } } },
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
    take: 100,
  });

  const duplicateKeys = new Set<string>();
  const calendarEntries = items.map((item) => {
    const dt = item.scheduledAt || item.publishedAt || item.createdAt;
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(dt);
    const dedupKey = `${item.projectId}:${item.platform}:${localDate}`;
    const hasPotentialDuplicate = duplicateKeys.has(dedupKey);
    duplicateKeys.add(dedupKey);
    return {
      id: item.id,
      projectId: item.projectId,
      projectTitle: item.project?.title ?? "Untitled",
      platform: item.platform,
      status: item.status,
      humanApprovalRequired: item.status !== "published",
      retryCount: item.retryCount,
      maxRetries: item.maxRetries,
      lastError: item.lastError,
      localDate,
      scheduledAtIso: item.scheduledAt?.toISOString() ?? null,
      publishedAtIso: item.publishedAt?.toISOString() ?? null,
      hasPotentialDuplicate,
    };
  });

  return {
    timeZone,
    windowDays: days,
    entries: calendarEntries,
    suggestedScheduleNote: "Suggested Dhaka-evening (19:30 Asia/Dhaka) & weekend-morning slots are planning aids only and never guarantee organic reach.",
  };
}

export async function buildAudienceRetentionIntelligence() {
  const [records, projects] = await Promise.all([
    db.platformAnalyticsRecord.findMany({ orderBy: { syncedAt: "desc" }, take: 100 }),
    db.productionProject.findMany({
      select: { id: true, title: true, category: true, format: true, language: true },
      take: 100,
    }),
  ]);

  type ProjectFacts = { id: string; title?: string | null; category?: string | null; format?: string | null; language?: string | null };
  const projectMap = new Map<string, ProjectFacts>((projects as unknown as ProjectFacts[]).map((p) => [p.id, p]));
  const platforms = ["youtube", "facebook", "tiktok"] as const;

  const platformSummary = platforms.map((platform) => {
    const rows = records.filter((r) => r.platform === platform);
    if (rows.length === 0) {
      return {
        platform,
        dataStatus: "NOT_AVAILABLE" as const,
        snapshots: 0,
        views: "NOT_AVAILABLE" as const,
        avgViewDurationSec: "NOT_AVAILABLE" as const,
        retentionPct: "NOT_AVAILABLE" as const,
        shares: "NOT_AVAILABLE" as const,
        followerDelta: "NOT_AVAILABLE" as const,
      };
    }
    const avgRetention = Number((rows.reduce((s, r) => s + r.retentionPct, 0) / rows.length).toFixed(2));
    const avgDuration = Number((rows.reduce((s, r) => s + r.avgViewDurationSec, 0) / rows.length).toFixed(1));
    return {
      platform,
      dataStatus: "VERIFIED_API" as const,
      snapshots: rows.length,
      views: rows.reduce((s, r) => s + r.views, 0),
      avgViewDurationSec: avgDuration,
      retentionPct: avgRetention,
      shares: rows.reduce((s, r) => s + r.shares, 0),
      followerDelta: rows.reduce((s, r) => s + r.followerDelta, 0),
    };
  });

  const topicScores = new Map<string, { views: number; retentionSum: number; count: number; format: string }>();
  for (const r of records) {
    const p = r.projectId ? projectMap.get(r.projectId) : null;
    const key = p?.category || "general";
    const cur = topicScores.get(key) || { views: 0, retentionSum: 0, count: 0, format: p?.format || "short" };
    cur.views += r.views;
    cur.retentionSum += r.retentionPct;
    cur.count += 1;
    topicScores.set(key, cur);
  }

  const strongestTopics = Array.from(topicScores.entries())
    .map(([category, v]) => ({
      category,
      format: v.format,
      totalViews: v.views,
      avgRetentionPct: Number((v.retentionSum / v.count).toFixed(2)),
    }))
    .sort((a, b) => b.avgRetentionPct - a.avgRetentionPct);

  return {
    generatedAt: new Date().toISOString(),
    dataAvailability: records.length > 0 ? "PARTIAL_OR_VERIFIED" : "NOT_AVAILABLE",
    platformSummary,
    strongestTopics,
    openingDropOffDiagnostic:
      records.length === 0
        ? "NOT_AVAILABLE — connect & sync YouTube/Meta/TikTok analytics first; zero simulated retention curves."
        : "Measured from synced averageViewDurationSec and retentionPct across real PlatformAnalyticsRecord snapshots.",
  };
}

export async function recordGrowthExperimentResult(params: {
  experimentId: string;
  variantAViews: number;
  variantBViews: number;
  variantARetention: number;
  variantBRetention: number;
  sampleSize: number;
  testPeriod: string;
  platform: string;
  baseline: string;
  confidenceLimitations: string;
  recommendation: string;
}) {
  const winner =
    params.sampleSize < 30
      ? "inconclusive_small_sample"
      : params.variantBRetention > params.variantARetention
      ? "variant_b"
      : "variant_a";

  return db.organicGrowthExperiment.update({
    where: { id: params.experimentId },
    data: {
      winner,
      conclusion: JSON.stringify({
        variantAViews: params.variantAViews,
        variantBViews: params.variantBViews,
        variantARetention: params.variantARetention,
        variantBRetention: params.variantBRetention,
        winner,
        sampleSize: params.sampleSize,
        testPeriod: params.testPeriod,
        platform: params.platform,
        baseline: params.baseline,
        confidenceLimitations: params.confidenceLimitations,
        recommendation: params.recommendation,
      }),
      status: "completed",
    },
  });
}
