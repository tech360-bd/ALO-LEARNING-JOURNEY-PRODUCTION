import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { resolveFfmpegBinary, resolveFfprobeBinary } from "@/lib/local-audio";
import { execAsync } from "@/lib/video-exec";
import { transcribe } from "@/lib/asr-engine";
import { chainChat } from "@/lib/ai-chain";

export const PRODUCTION_MEDIA_ROOT = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "storage", "production");

export const EXPORT_PRESETS = {
  youtube_landscape: { label: "YouTube Landscape (16:9)", width: 1920, height: 1080, aspect: "16:9", maxDurationSec: 3600 },
  youtube_shorts: { label: "YouTube Shorts (9:16)", width: 1080, height: 1920, aspect: "9:16", maxDurationSec: 180 },
  facebook_reels: { label: "Facebook Reels (9:16)", width: 1080, height: 1920, aspect: "9:16", maxDurationSec: 90 },
  tiktok_vertical: { label: "TikTok Vertical (9:16)", width: 1080, height: 1920, aspect: "9:16", maxDurationSec: 600 },
} as const;

export type ExportPresetKey = keyof typeof EXPORT_PRESETS;

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export function detectProductionMediaFile(buffer: Buffer): { mimeType: string; extension: string } | null {
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp") {
    const brand = buffer.toString("ascii", 8, 12);
    if (brand === "qt  ") return { mimeType: "video/quicktime", extension: "mov" };
    return { mimeType: "video/mp4", extension: "mp4" };
  }
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return { mimeType: "video/webm", extension: "webm" };
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WAVE") {
    return { mimeType: "audio/wav", extension: "wav" };
  }
  if (buffer.length >= 3 && (buffer.toString("ascii", 0, 3) === "ID3" || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0))) {
    return { mimeType: "audio/mpeg", extension: "mp3" };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: "image/png", extension: "png" };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return { mimeType: "image/webp", extension: "webp" };
  }
  return null;
}

export async function resolvePrivateProductionPath(relOrStored: string): Promise<string | null> {
  if (!relOrStored || relOrStored.includes("\0")) return null;
  const candidate = path.isAbsolute(relOrStored)
    ? path.resolve(relOrStored)
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), relOrStored.replace(/^\/+/, ""));
  if (!candidate.startsWith(`${PRODUCTION_MEDIA_ROOT}${path.sep}`)) return null;
  try {
    const realRoot = await fs.realpath(PRODUCTION_MEDIA_ROOT).catch(() => PRODUCTION_MEDIA_ROOT);
    const realFile = await fs.realpath(candidate);
    if (!realFile.startsWith(`${realRoot}${path.sep}`)) return null;
    const st = await fs.stat(realFile);
    return st.isFile() ? realFile : null;
  } catch {
    return null;
  }
}

export async function probeMediaMetadata(filePath: string): Promise<{ durationSec: number; width: number; height: number; hasAudio: boolean }> {
  const ffprobe = resolveFfprobeBinary();
  try {
    if (fsSync.existsSync(ffprobe) || ffprobe === "ffprobe") {
      try {
        if (ffprobe !== "ffprobe") fsSync.chmodSync(ffprobe, 0o755);
      } catch {}
      const out = await execAsync(
        ffprobe,
        ["-v", "error", "-show_entries", "format=duration:stream=width,height,codec_type", "-of", "json", filePath],
        20_000
      );
      const parsed = JSON.parse(out || "{}") as {
        format?: { duration?: string };
        streams?: Array<{ width?: number; height?: number; codec_type?: string }>;
      };
      const video = parsed.streams?.find((s) => s.codec_type === "video");
      const audio = parsed.streams?.find((s) => s.codec_type === "audio");
      return {
        durationSec: Math.round((Number(parsed.format?.duration) || 0) * 10) / 10,
        width: Number(video?.width) || 0,
        height: Number(video?.height) || 0,
        hasAudio: Boolean(audio),
      };
    }
  } catch {
    // Graceful probe fallback if minimal container lacks ffprobe or media is synthetic
  }
  return { durationSec: 0, width: 0, height: 0, hasAudio: false };
}

export async function storeRawProductionAsset(params: {
  projectId: string;
  sceneId?: string | null;
  presenterId?: string | null;
  title: string;
  assetRole?: string;
  originalFileName: string;
  buffer: Buffer;
}) {
  const detected = detectProductionMediaFile(params.buffer);
  if (!detected) {
    throw new Error("Unsupported or unrecognized media file signature.");
  }
  const rawDir = path.join(PRODUCTION_MEDIA_ROOT, params.projectId, "raw");
  await fs.mkdir(rawDir, { recursive: true, mode: 0o700 });
  const storedName = `${randomUUID()}.${detected.extension}`;
  const diskPath = path.join(rawDir, storedName);
  // Write immutable original with wx so existing raw footage is NEVER overwritten
  await fs.writeFile(diskPath, params.buffer, { flag: "wx", mode: 0o600 });

  const checksum = createHash("sha256").update(params.buffer).digest("hex");
  const probe = await probeMediaMetadata(diskPath);
  const relPath = path.relative(process.cwd(), diskPath);

  const asset = await db.productionMediaAsset.create({
    data: {
      projectId: params.projectId,
      sceneId: params.sceneId ?? null,
      presenterId: params.presenterId ?? null,
      title: params.title.slice(0, 180),
      assetRole: params.assetRole || "raw_footage",
      originalFilePath: relPath,
      originalFileName: params.originalFileName.slice(0, 180),
      originalChecksum: checksum,
      mimeType: detected.mimeType,
      fileSize: params.buffer.length,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      processingStatus: "uploaded",
      accessScope: "private",
      metadataJson: JSON.stringify({ hasAudio: probe.hasAudio, immutableOriginal: true }),
    },
  });

  // Always record version 1 pointing to the immutable original archive
  await db.mediaAssetVersion.create({
    data: {
      assetId: asset.id,
      versionNumber: 1,
      filePath: relPath,
      preset: "original_archive",
      operationsJson: JSON.stringify(["preserve_original"]),
      ffmpegCommandSummary: "original_upload_preserved",
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      fileSize: params.buffer.length,
    },
  });

  return asset;
}

export async function renderDerivativeAssetVersion(params: {
  assetId: string;
  preset: ExportPresetKey;
  denoiseAudio?: boolean;
  normalizeLoudness?: boolean;
  safePadCrop?: boolean;
}) {
  const asset = await db.productionMediaAsset.findUnique({
    where: { id: params.assetId },
    include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
  });
  if (!asset) throw new Error("Media asset not found");

  const srcAbs = await resolvePrivateProductionPath(asset.originalFilePath);
  if (!srcAbs) throw new Error("Original raw footage file missing from private storage");

  const spec = EXPORT_PRESETS[params.preset];
  const editedDir = path.join(PRODUCTION_MEDIA_ROOT, asset.projectId, "versions");
  await fs.mkdir(editedDir, { recursive: true, mode: 0o700 });
  const nextVer = (asset.versions[0]?.versionNumber ?? 1) + 1;
  const outName = `${asset.id}_v${nextVer}_${params.preset}.mp4`;
  const outAbs = path.join(editedDir, outName);

  // Use safe pad-to-fit rather than aggressive center crop by default so faces/props/text are never sliced off
  const vf = params.safePadCrop === false
    ? `scale=${spec.width}:${spec.height}:force_original_aspect_ratio=increase,crop=${spec.width}:${spec.height}`
    : `scale=${spec.width}:${spec.height}:force_original_aspect_ratio=decrease,pad=${spec.width}:${spec.height}:(ow-iw)/2:(oh-ih)/2:color=black`;

  const audioFilters: string[] = [];
  if (params.denoiseAudio) audioFilters.push("afftdn=nf=-25");
  if (params.normalizeLoudness !== false) audioFilters.push("loudnorm=I=-16:TP=-1.5:LRA=11");

  const ffmpeg = resolveFfmpegBinary();
  const args = [
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", srcAbs,
    "-vf", vf,
    ...(audioFilters.length > 0 ? ["-af", audioFilters.join(",")] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    outAbs,
  ];

  await db.productionMediaAsset.update({
    where: { id: asset.id },
    data: { processingStatus: "processing" },
  });

  try {
    await execAsync(ffmpeg, args, 240_000);
    const st = await fs.stat(outAbs);
    const probe = await probeMediaMetadata(outAbs);
    const relOut = path.relative(process.cwd(), outAbs);

    const version = await db.mediaAssetVersion.create({
      data: {
        assetId: asset.id,
        versionNumber: nextVer,
        filePath: relOut,
        preset: params.preset,
        operationsJson: JSON.stringify({
          safePadCrop: params.safePadCrop !== false,
          denoiseAudio: Boolean(params.denoiseAudio),
          normalizeLoudness: params.normalizeLoudness !== false,
        }),
        ffmpegCommandSummary: `ffmpeg -vf "${vf}" ${audioFilters.length ? `-af "${audioFilters.join(",")}"` : ""}`.trim(),
        durationSec: probe.durationSec || asset.durationSec,
        width: probe.width || spec.width,
        height: probe.height || spec.height,
        fileSize: st.size,
      },
    });

    await db.productionMediaAsset.update({
      where: { id: asset.id },
      data: { processingStatus: "ready" },
    });

    return version;
  } catch (err) {
    await db.productionMediaAsset.update({
      where: { id: asset.id },
      data: { processingStatus: "failed" },
    });
    throw err;
  }
}

export async function extractThumbnailFrame(params: {
  assetId: string;
  projectId: string;
  platform: "youtube" | "facebook" | "tiktok";
  atSec: number;
  titleOverlay?: string;
  variantTag?: string;
}) {
  const asset = await db.productionMediaAsset.findUnique({ where: { id: params.assetId } });
  if (!asset) throw new Error("Media asset not found");
  const srcAbs = await resolvePrivateProductionPath(asset.originalFilePath);
  if (!srcAbs) throw new Error("Original media file missing");

  const dims =
    params.platform === "youtube"
      ? { width: 1280, height: 720 }
      : params.platform === "facebook"
      ? { width: 1200, height: 630 }
      : { width: 1080, height: 1920 };

  const thumbDir = path.join(PRODUCTION_MEDIA_ROOT, params.projectId, "thumbnails");
  await fs.mkdir(thumbDir, { recursive: true, mode: 0o700 });
  const outName = `thumb_${randomUUID()}.jpg`;
  const outAbs = path.join(thumbDir, outName);

  const ffmpeg = resolveFfmpegBinary();
  await execAsync(
    ffmpeg,
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-ss", String(Math.max(0, params.atSec)),
      "-i", srcAbs,
      "-vframes", "1",
      "-vf", `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease,pad=${dims.width}:${dims.height}:(ow-iw)/2:(oh-ih)/2:color=black`,
      outAbs,
    ],
    60_000
  );

  return db.thumbnailAsset.create({
    data: {
      projectId: params.projectId,
      platform: params.platform,
      width: dims.width,
      height: dims.height,
      titleOverlay: params.titleOverlay?.slice(0, 120) ?? null,
      imagePath: path.relative(process.cwd(), outAbs),
      sourceFrameSec: Math.max(0, params.atSec),
      variantTag: params.variantTag || "A",
      approved: false,
    },
  });
}

function formatSrtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rem = ms % 1000;
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(rem, 3)}`;
}

function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(",", ".");
}

export function buildSrtFromSegments(segments: TranscriptSegment[]): string {
  return segments
    .map((seg, i) => `${i + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text.trim()}`)
    .join("\n\n");
}

export function buildVttFromSegments(segments: TranscriptSegment[]): string {
  const body = segments
    .map((seg) => `${formatVttTime(seg.start)} --> ${formatVttTime(seg.end)}\n${seg.text.trim()}`)
    .join("\n\n");
  return `WEBVTT\n\n${body}`;
}

export async function generateTranscriptForAsset(params: {
  assetId: string;
  language?: string;
  manualSegments?: TranscriptSegment[];
}) {
  const asset = await db.productionMediaAsset.findUnique({ where: { id: params.assetId } });
  if (!asset) throw new Error("Media asset not found");

  if (Array.isArray(params.manualSegments) && params.manualSegments.length > 0) {
    const clean = params.manualSegments.map((s) => ({
      start: Math.max(0, Number(s.start) || 0),
      end: Math.max(0.5, Number(s.end) || 1),
      text: String(s.text || "").trim(),
    })).filter((s) => s.text.length > 0);
    return db.videoTranscript.create({
      data: {
        assetId: asset.id,
        language: params.language || "bn",
        provider: "human_manual_transcript",
        status: "completed",
        fullText: clean.map((s) => s.text).join(" "),
        segmentsJson: JSON.stringify(clean),
        srtContent: buildSrtFromSegments(clean),
        vttContent: buildVttFromSegments(clean),
        reviewed: true,
      },
    });
  }

  const srcAbs = await resolvePrivateProductionPath(asset.originalFilePath);
  if (!srcAbs) throw new Error("Original media file missing");

  // Extract WAV audio via FFmpeg for Whisper/ASR compatibility
  const audioTmp = `${srcAbs}.asr.wav`;
  let audioBase64 = "";
  try {
    await execAsync(resolveFfmpegBinary(), ["-hide_banner", "-loglevel", "error", "-y", "-i", srcAbs, "-vn", "-ac", "1", "-ar", "16000", audioTmp], 60_000);
    const wavBuf = await fs.readFile(audioTmp);
    audioBase64 = wavBuf.toString("base64");
  } finally {
    await fs.rm(audioTmp, { force: true }).catch(() => {});
  }

  const asr = await transcribe({
    audioBase64,
    language: params.language || "bn-BD",
  });

  if (asr.simulated || !asr.text.trim()) {
    const record = await db.videoTranscript.create({
      data: {
        assetId: asset.id,
        language: params.language || "bn",
        provider: asr.provider,
        status: "failed",
        fullText: null,
        segmentsJson: "[]",
        reviewed: false,
      },
    });
    return record;
  }

  const segments: TranscriptSegment[] =
    Array.isArray(asr.segments) && asr.segments.length > 0
      ? asr.segments.map((s) => ({ start: s.start, end: s.end, text: s.text }))
      : [{ start: 0, end: Math.max(2, asr.durationSec || asset.durationSec || 5), text: asr.text }];

  return db.videoTranscript.create({
    data: {
      assetId: asset.id,
      language: params.language || "bn",
      provider: asr.provider,
      status: "completed",
      fullText: asr.text,
      segmentsJson: JSON.stringify(segments),
      srtContent: buildSrtFromSegments(segments),
      vttContent: buildVttFromSegments(segments),
      reviewed: false,
    },
  });
}

export interface SuggestedHighlightClip {
  title: string;
  rationale: string;
  startSec: number;
  endSec: number;
  captionText: string;
  platformTarget: "youtube_shorts" | "facebook_reels" | "tiktok";
}

/**
 * Suggests standalone educational highlights from transcript segments.
 * Never splits blindly on arbitrary fixed timers when meaningful segment
 * boundaries exist; returns start/end points for human preview & adjustment.
 */
export async function suggestMeaningfulClipsFromTranscript(params: {
  segments: TranscriptSegment[];
  projectTitle: string;
  maxClips?: number;
}): Promise<{ clips: SuggestedHighlightClip[]; aiGenerated: boolean }> {
  const maxClips = Math.min(5, Math.max(1, params.maxClips ?? 3));
  if (params.segments.length === 0) {
    return { clips: [], aiGenerated: false };
  }

  // Group contiguous segments into standalone 15-55s educational beats
  const deterministic: SuggestedHighlightClip[] = [];
  let bucket: TranscriptSegment[] = [];
  let bucketStart = params.segments[0].start;

  for (const seg of params.segments) {
    bucket.push(seg);
    const span = seg.end - bucketStart;
    const endsSentence = /[.!?।॥]$/.test(seg.text.trim());
    if ((span >= 18 && endsSentence) || span >= 45) {
      const joined = bucket.map((b) => b.text).join(" ").trim();
      deterministic.push({
        title: `${params.projectTitle.slice(0, 42)} — Highlight ${deterministic.length + 1}`,
        rationale: "Complete spoken explanation with natural sentence boundary.",
        startSec: Math.round(bucketStart * 10) / 10,
        endSec: Math.round(seg.end * 10) / 10,
        captionText: joined.slice(0, 220),
        platformTarget: deterministic.length % 3 === 0 ? "youtube_shorts" : deterministic.length % 3 === 1 ? "facebook_reels" : "tiktok",
      });
      bucket = [];
      bucketStart = seg.end;
      if (deterministic.length >= maxClips) break;
    }
  }
  if (deterministic.length === 0 && bucket.length > 0) {
    deterministic.push({
      title: `${params.projectTitle.slice(0, 42)} — Clip 1`,
      rationale: "Full coherent segment from transcript.",
      startSec: bucket[0].start,
      endSec: bucket[bucket.length - 1].end,
      captionText: bucket.map((b) => b.text).join(" ").trim().slice(0, 220),
      platformTarget: "youtube_shorts",
    });
  }

  const ai = await chainChat(
    [
      {
        role: "system",
        content:
          "Select standalone educational highlight clips from timestamped transcript segments. " +
          "Each clip MUST make complete sense on its own and last 15–55 seconds. Return JSON array of {title, rationale, startSec, endSec, captionText, platformTarget}.",
      },
      {
        role: "user",
        content: `Project: ${params.projectTitle}\nSegments:\n${JSON.stringify(params.segments.slice(0, 80))}`,
      },
    ],
    { maxTokens: 900, temperature: 0.3 },
    () => JSON.stringify(deterministic)
  );

  if (!ai.fallback) {
    try {
      const m = ai.text.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(m ? m[0] : ai.text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return {
          aiGenerated: true,
          clips: parsed.slice(0, maxClips).map((c: Record<string, unknown>, i: number) => ({
            title: String(c.title || `Highlight ${i + 1}`).slice(0, 120),
            rationale: String(c.rationale || "Standalone educational lesson"),
            startSec: Math.max(0, Number(c.startSec) || 0),
            endSec: Math.max(1, Number(c.endSec) || 30),
            captionText: String(c.captionText || ""),
            platformTarget:
              c.platformTarget === "facebook_reels" || c.platformTarget === "tiktok"
                ? c.platformTarget
                : "youtube_shorts",
          })),
        };
      }
    } catch {
      // fall through
    }
  }

  return { clips: deterministic, aiGenerated: false };
}

export async function renderShortClipDerivative(clipId: string) {
  const clip = await db.videoClip.findUnique({
    where: { id: clipId },
    include: { sourceAsset: true },
  });
  if (!clip) throw new Error("Clip not found");
  const srcAbs = await resolvePrivateProductionPath(clip.sourceAsset.originalFilePath);
  if (!srcAbs) throw new Error("Source media missing");

  const clipsDir = path.join(PRODUCTION_MEDIA_ROOT, clip.projectId, "clips");
  await fs.mkdir(clipsDir, { recursive: true, mode: 0o700 });
  const outAbs = path.join(clipsDir, `${clip.id}.mp4`);
  const duration = Math.max(1, clip.endSec - clip.startSec);

  const dims =
    clip.aspectRatio === "16:9"
      ? { w: 1920, h: 1080 }
      : clip.aspectRatio === "1:1"
      ? { w: 1080, h: 1080 }
      : { w: 1080, h: 1920 };

  await execAsync(
    resolveFfmpegBinary(),
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-ss", String(Math.max(0, clip.startSec)),
      "-t", String(duration),
      "-i", srcAbs,
      "-vf", `scale=${dims.w}:${dims.h}:force_original_aspect_ratio=decrease,pad=${dims.w}:${dims.h}:(ow-iw)/2:(oh-ih)/2:color=black`,
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      outAbs,
    ],
    180_000
  );

  return db.videoClip.update({
    where: { id: clip.id },
    data: {
      outputFilePath: path.relative(process.cwd(), outAbs),
      status: "rendered",
    },
  });
}
