import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  buildPlatformSeoPackages,
  buildVideoObjectJsonLd,
  evaluateExplainableSeoScore,
  slugifyWatchSlug,
} from "@/lib/production/seo-studio";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ error: "projectId is required." }, { status: 400 });

  const record = await db.videoSeoRecord.findFirst({
    where: { projectId },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ seoRecord: record });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || !body.projectId) {
    return NextResponse.json({ error: "projectId is required." }, { status: 400 });
  }

  const projectId = String(body.projectId);
  const project = await db.productionProject.findUnique({
    where: { id: projectId },
    include: {
      educationalClaims: true,
      mediaAssets: { include: { transcripts: true } },
      clips: true,
      thumbnails: true,
      safetyReviews: { orderBy: { updatedAt: "desc" }, take: 1 },
    },
  });
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

  const primaryKeyword = String(body.primaryKeyword || project.title).trim();
  const secondaryKeywords = Array.isArray(body.secondaryKeywords) ? body.secondaryKeywords.map(String) : [];
  const parentQuestions = Array.isArray(body.parentQuestions) ? body.parentQuestions.map(String) : [];
  const watchSlug = slugifyWatchSlug(String(body.watchSlug || project.title), project.id);

  const hasTranscript = project.mediaAssets.some((a) => a.transcripts.some((t) => Boolean(t.fullText)));
  const hasCaptions = project.mediaAssets.some((a) => a.transcripts.some((t) => Boolean(t.srtContent || t.vttContent)));
  const hasThumbnail = project.thumbnails.some((t) => t.approved);
  const claimsVerified =
    project.educationalClaims.length > 0 &&
    project.educationalClaims.every((c) => c.verificationStatus === "verified");

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://learn.aloeducation.com";
  const packages = buildPlatformSeoPackages({
    title: String(body.title || project.title),
    learningObjective: String(body.description || project.learningObjective || project.description || project.title),
    ageSuitability: project.ageSuitability,
    primaryKeyword,
    secondaryKeywords,
    parentQuestions,
    clips: project.clips.map((c) => ({ title: c.title, startSec: c.startSec, endSec: c.endSec })),
  });

  const jsonLd = buildVideoObjectJsonLd({
    siteUrl,
    watchSlug,
    name: packages.youtube.title,
    description: packages.youtube.description,
    thumbnailUrl: `${siteUrl.replace(/\/+$/, "")}/branding/alo-logo.png`,
    uploadDateIso: new Date().toISOString(),
    durationSec: project.estimatedDurationSec || 180,
    transcriptText: project.mediaAssets.flatMap((a) => a.transcripts).find((t) => t.fullText)?.fullText ?? undefined,
    clips: project.clips.map((c) => ({ name: c.title, startOffset: c.startSec, endOffset: c.endSec })),
  });

  const score = evaluateExplainableSeoScore({
    title: packages.youtube.title,
    description: packages.youtube.description,
    primaryKeyword,
    secondaryKeywords,
    hasTranscript,
    hasCaptions,
    hasThumbnail,
    hasEducationalSummary: Boolean(project.learningObjective || project.description),
    hasChaptersOrClips: project.clips.length > 0,
    claimsVerified,
    watchPageComplete: true,
  });

  // Only allow public watch page publishing if safety review is approved
  const safetyApproved = project.safetyReviews[0]?.status === "approved";
  const isPublic = Boolean(body.isPublic) && safetyApproved;

  const existing = await db.videoSeoRecord.findFirst({ where: { projectId } });
  const data = {
    primaryKeyword,
    secondaryKeywordsJson: JSON.stringify(secondaryKeywords),
    longTailQueriesJson: JSON.stringify(Array.isArray(body.longTailQueries) ? body.longTailQueries : []),
    parentQuestionsJson: JSON.stringify(parentQuestions),
    searchIntent: String(body.searchIntent || "educational_informational"),
    language: project.language,
    region: String(body.region || "BD"),
    seasonality: body.seasonality ? String(body.seasonality) : null,
    volumeSource: "estimated_ai",
    youtubeMetaJson: JSON.stringify(packages.youtube),
    facebookMetaJson: JSON.stringify(packages.facebook),
    tiktokMetaJson: JSON.stringify(packages.tiktok),
    scoreBreakdownJson: JSON.stringify(score),
    totalScore: score.totalScore,
    watchSlug,
    isPublic,
    jsonLdString: JSON.stringify(jsonLd),
  };

  const seoRecord = existing
    ? await db.videoSeoRecord.update({ where: { id: existing.id }, data })
    : await db.videoSeoRecord.create({ data: { projectId, ...data } });

  return NextResponse.json({
    seoRecord,
    score,
    packages,
    jsonLd,
    publicNotice:
      Boolean(body.isPublic) && !safetyApproved
        ? "Public watch page kept private until Child Safety Review is approved."
        : null,
  });
}
