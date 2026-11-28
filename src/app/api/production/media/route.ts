import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  EXPORT_PRESETS,
  extractThumbnailFrame,
  generateTranscriptForAsset,
  renderDerivativeAssetVersion,
  renderShortClipDerivative,
  storeRawProductionAsset,
  suggestMeaningfulClipsFromTranscript,
  type ExportPresetKey,
  type TranscriptSegment,
} from "@/lib/production/media-pipeline";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ presets: EXPORT_PRESETS });

  const [assets, clips, thumbnails] = await Promise.all([
    db.productionMediaAsset.findMany({
      where: { projectId },
      include: { versions: { orderBy: { versionNumber: "asc" } }, transcripts: true },
      orderBy: { createdAt: "desc" },
    }),
    db.videoClip.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    db.thumbnailAsset.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } }),
  ]);

  return NextResponse.json({ assets, clips, thumbnails, presets: EXPORT_PRESETS });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const contentType = req.headers.get("content-type") || "";

  // Multipart raw footage upload (preserves original binary immutably under storage/production/)
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const projectId = String(form.get("projectId") || "").trim();
    const file = form.get("file");
    if (!projectId || !(file instanceof File)) {
      return NextResponse.json({ error: "projectId and file are required." }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length === 0 || buf.length > 512 * 1024 * 1024) {
      return NextResponse.json({ error: "File must be between 1 byte and 512 MB." }, { status: 400 });
    }

    const asset = await storeRawProductionAsset({
      projectId,
      sceneId: form.get("sceneId") ? String(form.get("sceneId")) : null,
      presenterId: form.get("presenterId") ? String(form.get("presenterId")) : null,
      title: String(form.get("title") || file.name || "Raw Footage"),
      assetRole: String(form.get("assetRole") || "raw_footage"),
      originalFileName: file.name || "raw.mp4",
      buffer: buf,
    });

    await db.productionProject.update({
      where: { id: projectId },
      data: { stage: "raw_footage" },
    });

    return NextResponse.json({ asset }, { status: 201 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  if (body.action === "render_preset") {
    const preset = String(body.preset || "youtube_landscape") as ExportPresetKey;
    if (!(preset in EXPORT_PRESETS)) {
      return NextResponse.json({ error: `Invalid preset: ${preset}` }, { status: 400 });
    }
    const version = await renderDerivativeAssetVersion({
      assetId: String(body.assetId),
      preset,
      denoiseAudio: Boolean(body.denoiseAudio),
      normalizeLoudness: body.normalizeLoudness !== false,
      safePadCrop: body.safePadCrop !== false,
    });
    return NextResponse.json({ version }, { status: 201 });
  }

  if (body.action === "transcribe") {
    const transcript = await generateTranscriptForAsset({
      assetId: String(body.assetId),
      language: typeof body.language === "string" ? body.language : "bn",
      manualSegments: Array.isArray(body.manualSegments) ? (body.manualSegments as TranscriptSegment[]) : undefined,
    });
    return NextResponse.json({ transcript }, { status: 201 });
  }

  if (body.action === "suggest_clips") {
    const { projectId, assetId } = body;
    const [project, transcript] = await Promise.all([
      db.productionProject.findUnique({ where: { id: String(projectId) } }),
      db.videoTranscript.findFirst({ where: { assetId: String(assetId) }, orderBy: { createdAt: "desc" } }),
    ]);
    if (!project || !transcript) {
      return NextResponse.json({ error: "Project and completed transcript are required." }, { status: 404 });
    }
    let segments: TranscriptSegment[] = [];
    try {
      segments = JSON.parse(transcript.segmentsJson || "[]") as TranscriptSegment[];
    } catch {
      segments = [];
    }
    const suggestion = await suggestMeaningfulClipsFromTranscript({
      segments,
      projectTitle: project.title,
      maxClips: Number(body.maxClips || 3),
    });

    const createdClips = await Promise.all(
      suggestion.clips.map((c) =>
        db.videoClip.create({
          data: {
            projectId: project.id,
            sourceAssetId: String(assetId),
            title: c.title,
            rationale: c.rationale,
            startSec: c.startSec,
            endSec: c.endSec,
            aspectRatio: "9:16",
            platformTarget: c.platformTarget,
            captionText: c.captionText,
            status: "draft",
          },
        })
      )
    );

    return NextResponse.json({ clips: createdClips, aiGenerated: suggestion.aiGenerated }, { status: 201 });
  }

  if (body.action === "render_clip") {
    const clip = await renderShortClipDerivative(String(body.clipId));
    return NextResponse.json({ clip });
  }

  if (body.action === "extract_thumbnail") {
    const thumb = await extractThumbnailFrame({
      assetId: String(body.assetId),
      projectId: String(body.projectId),
      platform: (body.platform || "youtube") as "youtube" | "facebook" | "tiktok",
      atSec: Number(body.atSec ?? 1),
      titleOverlay: typeof body.titleOverlay === "string" ? body.titleOverlay : undefined,
      variantTag: typeof body.variantTag === "string" ? body.variantTag : "A",
    });
    return NextResponse.json({ thumbnail: thumb }, { status: 201 });
  }

  if (body.action === "approve_thumbnail") {
    const thumb = await db.thumbnailAsset.update({
      where: { id: String(body.thumbnailId) },
      data: { approved: body.approved !== false },
    });
    return NextResponse.json({ thumbnail: thumb });
  }

  return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
}
