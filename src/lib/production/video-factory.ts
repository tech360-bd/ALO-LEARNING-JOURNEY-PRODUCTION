import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { execAsync } from "@/lib/video-exec";
import {
  localMediaBinaries,
  resolveFfmpegBinary,
  synthesizeLocalSpeech,
} from "@/lib/local-audio";
import {
  PRODUCTION_MEDIA_ROOT,
  probeMediaMetadata,
  type TranscriptSegment,
} from "@/lib/production/media-pipeline";
import { splitLongVideoScript } from "@/lib/long-video-plan";
import { isExternalAiAllowed } from "@/lib/agentos/payment-guard";

export const VIDEO_ASPECT_PRESETS = {
  "9:16": { label: "Vertical Reels / Shorts (9:16)", width: 1080, height: 1920 },
  "1:1": { label: "Square Feed (1:1)", width: 1080, height: 1080 },
  "4:5": { label: "Portrait Feed (4:5)", width: 1080, height: 1350 },
  "16:9": { label: "Landscape YouTube / Web (16:9)", width: 1920, height: 1080 },
} as const;

export type VideoAspectKey = keyof typeof VIDEO_ASPECT_PRESETS;

export const DURATION_PRESETS = {
  short_15_30: { label: "15–30 seconds", minSec: 15, maxSec: 30, targetSec: 20 },
  clip_30_60: { label: "30–60 seconds", minSec: 30, maxSec: 60, targetSec: 45 },
  reel_60_90: { label: "60–90 seconds", minSec: 60, maxSec: 90, targetSec: 75 },
  lesson_2_5m: { label: "2–5 minutes", minSec: 120, maxSec: 300, targetSec: 180 },
  educational_long: { label: "Long educational (5+ min)", minSec: 300, maxSec: 3600, targetSec: 360 },
} as const;

export type DurationPresetKey = keyof typeof DURATION_PRESETS;

export interface VideoQualityCheckReport {
  passed: boolean;
  fileExists: boolean;
  fileSizeBytes: number;
  ffprobeValid: boolean;
  width: number;
  height: number;
  expectedWidth: number;
  expectedHeight: number;
  aspectMatch: boolean;
  durationSec: number;
  hasAudioStream: boolean;
  srtExists: boolean;
  vttExists: boolean;
  thumbnailExists: boolean;
  assetHonestyLabel: "rendered_motion_graphic";
  issues: string[];
  checkedAt: string;
}

export interface LocalVideoRenderResult {
  assetId: string;
  versionId: string;
  thumbnailId: string;
  transcriptId: string;
  videoRelPath: string;
  audioRelPath: string;
  srtRelPath: string;
  vttRelPath: string;
  thumbnailRelPath: string;
  outputChecksum: string;
  subtitleMode: "bn" | "en" | "bilingual";
  ffmpegLog: string;
  voiceEngine: string;
  quality: VideoQualityCheckReport;
  commandSummary: string;
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
}

function formatSrtTime(sec: number): string {
  const s = Math.max(0, sec);
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  const ms = String(Math.round((s - Math.floor(s)) * 1000)).padStart(3, "0");
  return `${hh}:${mm}:${ss},${ms}`;
}

function formatVttTime(sec: number): string {
  return formatSrtTime(sec).replace(",", ".");
}

export function buildSubtitlesFromLines(
  lines: string[],
  totalDurationSec: number,
  options?: { mode?: "bn" | "en" | "bilingual"; bilingualCompanionLines?: string[] }
): {
  segments: TranscriptSegment[];
  srt: string;
  vtt: string;
} {
  const cleanLines = lines.map((l) => l.trim()).filter(Boolean);
  const safeLines = cleanLines.length > 0 ? cleanLines : ["ALO Learning Journey — Verified Guidance"];
  const sliceSec = Math.max(1.5, totalDurationSec / safeLines.length);

  const segments: TranscriptSegment[] = safeLines.map((text, idx) => {
    const companion =
      options?.mode === "bilingual" && options.bilingualCompanionLines?.[idx]?.trim()
        ? `\n${options.bilingualCompanionLines[idx].trim()}`
        : "";
    return {
      start: Number((idx * sliceSec).toFixed(2)),
      end: Number(Math.min(totalDurationSec, (idx + 1) * sliceSec).toFixed(2)),
      text: `${text}${companion}`,
    };
  });

  const srt = segments
    .map((seg, idx) => `${idx + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text}\n`)
    .join("\n");

  const vtt = `WEBVTT\n\n${segments
    .map((seg) => `${formatVttTime(seg.start)} --> ${formatVttTime(seg.end)}\n${seg.text}\n`)
    .join("\n")}`;

  return { segments, srt, vtt };
}

export function resolveBengaliFontPath(): string | null {
  const candidates = [
    path.join(process.cwd(), "public", "fonts", "HindSiliguri-Bold.ttf"),
    path.join(process.cwd(), "public", "fonts", "HindSiliguri-Regular.ttf"),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  ];
  for (const p of candidates) {
    if (fsSync.existsSync(/*turbopackIgnore: true*/ p)) return p;
  }
  return null;
}

export async function verifyRenderedVideoQuality(params: {
  videoPath: string;
  srtPath: string;
  vttPath: string;
  thumbnailPath: string;
  expectedWidth: number;
  expectedHeight: number;
  requireAudio?: boolean;
}): Promise<VideoQualityCheckReport> {
  const issues: string[] = [];
  const videoStat = await fs.stat(params.videoPath).catch(() => null);
  const fileExists = Boolean(videoStat?.isFile());
  const fileSizeBytes = videoStat?.size ?? 0;
  if (!fileExists || fileSizeBytes < 1024) {
    issues.push("Output video file missing or empty (<1KB).");
  }

  const probe = fileExists ? await probeMediaMetadata(params.videoPath) : { durationSec: 0, width: 0, height: 0, hasAudio: false };
  const ffprobeValid = probe.width > 0 && probe.height > 0 && probe.durationSec > 0;
  if (!ffprobeValid) issues.push("FFprobe failed to read valid video stream dimensions or duration.");

  const aspectMatch = probe.width === params.expectedWidth && probe.height === params.expectedHeight;
  if (ffprobeValid && !aspectMatch) {
    issues.push(`Dimensions ${probe.width}x${probe.height} do not match expected ${params.expectedWidth}x${params.expectedHeight}.`);
  }

  if (params.requireAudio !== false && !probe.hasAudio) {
    issues.push("Audio stream is missing from rendered video.");
  }

  const srtExists = await fs.stat(params.srtPath).then((s) => s.isFile() && s.size > 0).catch(() => false);
  const vttExists = await fs.stat(params.vttPath).then((s) => s.isFile() && s.size > 0).catch(() => false);
  const thumbnailExists = await fs.stat(params.thumbnailPath).then((s) => s.isFile() && s.size > 200).catch(() => false);

  if (!srtExists) issues.push("SRT subtitle file missing.");
  if (!vttExists) issues.push("VTT subtitle file missing.");
  if (!thumbnailExists) issues.push("Thumbnail image missing or corrupt.");

  return {
    passed: issues.length === 0,
    fileExists,
    fileSizeBytes,
    ffprobeValid,
    width: probe.width,
    height: probe.height,
    expectedWidth: params.expectedWidth,
    expectedHeight: params.expectedHeight,
    aspectMatch,
    durationSec: probe.durationSec,
    hasAudioStream: probe.hasAudio,
    srtExists,
    vttExists,
    thumbnailExists,
    assetHonestyLabel: "rendered_motion_graphic",
    issues,
    checkedAt: new Date().toISOString(),
  };
}

export function checkPaidVideoProviderPolicy(provider: string): { allowed: boolean; reason: string } {
  const paidVideoVendors = new Set(["sora", "veo", "runway", "kling", "heygen", "elevenlabs"]);
  if (paidVideoVendors.has(provider.toLowerCase()) && !isExternalAiAllowed()) {
    return {
      allowed: false,
      reason: `Paid provider "${provider}" is blocked by Free-First Budget Policy (ALO_PAID_AI_API_ALLOWED / ALO_OWNER_APPROVED_PAID_AI_API not enabled).`,
    };
  }
  return { allowed: true, reason: "Local free/open-source FFmpeg pipeline active." };
}

export async function renderLocalEducationalVideo(params: {
  projectId: string;
  title: string;
  scriptText: string;
  language?: "bn" | "en";
  subtitleMode?: "bn" | "en" | "bilingual";
  bilingualCompanionScript?: string;
  aspect?: VideoAspectKey;
  durationPreset?: DurationPresetKey;
  targetDurationSec?: number;
}): Promise<LocalVideoRenderResult> {
  const bins = localMediaBinaries();
  if (!bins.ffmpeg || !bins.ffprobe) {
    throw new Error("Local FFmpeg/FFprobe binaries are unavailable in this runtime environment.");
  }

  const aspect: VideoAspectKey = params.aspect && params.aspect in VIDEO_ASPECT_PRESETS ? params.aspect : "9:16";
  const spec = VIDEO_ASPECT_PRESETS[aspect];
  const lang = params.language === "en" ? "en" : "bn";
  const subtitleMode = params.subtitleMode === "bilingual" ? "bilingual" : lang;
  const workDir = path.join(PRODUCTION_MEDIA_ROOT, params.projectId, `render_${randomUUID().slice(0, 8)}`);
  await fs.mkdir(workDir, { recursive: true, mode: 0o700 });

  // 1. Generate local voiceover WAV via Piper/eSpeak/built-in formant
  const audioPath = path.join(workDir, "voiceover.wav");
  const cleanScript = params.scriptText.trim().slice(0, 4800) || params.title;
  const speech = await synthesizeLocalSpeech(cleanScript, audioPath, lang);

  const presetSpec = params.durationPreset ? DURATION_PRESETS[params.durationPreset] : null;
  const durationSec = Math.max(
    4,
    Math.min(
      180,
      Math.round(params.targetDurationSec ?? (presetSpec ? Math.max(speech.durationSeconds, Math.min(presetSpec.targetSec, 30)) : Math.max(8, speech.durationSeconds)))
    )
  );

  // 2. Generate timed SRT & VTT subtitles (BN, EN, or bilingual)
  const lines = splitLongVideoScript(cleanScript, 72).slice(0, 14);
  const companionLines = params.bilingualCompanionScript
    ? splitLongVideoScript(params.bilingualCompanionScript.trim(), 72).slice(0, 14)
    : undefined;
  const subs = buildSubtitlesFromLines(lines, durationSec, {
    mode: subtitleMode,
    bilingualCompanionLines: companionLines,
  });
  const srtPath = path.join(workDir, "subtitles.srt");
  const vttPath = path.join(workDir, "subtitles.vtt");
  await Promise.all([
    fs.writeFile(srtPath, subs.srt, "utf8"),
    fs.writeFile(vttPath, subs.vtt, "utf8"),
  ]);

  // 3. Render multi-beat educational motion-graphic MP4 with FFmpeg (reuses HindSiliguri font)
  const videoPath = path.join(workDir, `video_${aspect.replace(":", "x")}.mp4`);
  const thumbPath = path.join(workDir, "thumbnail.jpg");
  const ffmpeg = resolveFfmpegBinary();
  const fontPath = resolveBengaliFontPath();

  const headline = escapeDrawtext(params.title.slice(0, 56));
  const badgeText = escapeDrawtext("ALO Learning Journey | Verified Guide");
  const hookLine = escapeDrawtext((lines[0] || params.title).slice(0, 64));

  const filterParts: string[] = [
    `color=c=#0f172a:s=${spec.width}x${spec.height}:d=${durationSec}:r=25`,
    `drawbox=x=40:y=40:w=${spec.width - 80}:h=${spec.height - 80}:color=#f59e0b@0.22:t=4`,
    `drawbox=x=0:y=${Math.round(spec.height * 0.72)}:w=${spec.width}:h=${Math.round(spec.height * 0.28)}:color=#020617@0.75:t=fill`,
  ];

  if (fontPath) {
    const escapedFont = fontPath.replace(/:/g, "\\:").replace(/'/g, "\\'");
    filterParts.push(
      `drawtext=fontfile='${escapedFont}':text='${badgeText}':fontcolor=#fbbf24:fontsize=${Math.round(spec.width * 0.036)}:x=(w-text_w)/2:y=${Math.round(spec.height * 0.14)}`,
      `drawtext=fontfile='${escapedFont}':text='${headline}':fontcolor=white:fontsize=${Math.round(spec.width * 0.052)}:x=(w-text_w)/2:y=${Math.round(spec.height * 0.42)}`,
      `drawtext=fontfile='${escapedFont}':text='${hookLine}':fontcolor=#e2e8f0:fontsize=${Math.round(spec.width * 0.038)}:x=(w-text_w)/2:y=${Math.round(spec.height * 0.78)}`
    );
  }

  const vf = filterParts.join(",");
  const ffArgs = [
    "-y",
    "-f", "lavfi",
    "-i", vf,
    "-i", audioPath,
    "-t", String(durationSec),
    "-af", "apad,loudnorm=I=-16:TP=-1.5:LRA=11",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "128k",
    "-movflags", "+faststart",
    "-shortest",
    videoPath,
  ];
  const ffStdout = await execAsync(ffmpeg, ffArgs, 120_000);
  const ffmpegLog = String(ffStdout || `ffmpeg rendered ${spec.width}x${spec.height} @ ${durationSec}s`).trim().slice(-2000);

  // 4. Extract verified JPEG thumbnail from frame at 1s
  await execAsync(
    ffmpeg,
    ["-y", "-ss", "0.5", "-i", videoPath, "-frames:v", "1", "-q:v", "2", thumbPath],
    20_000
  );

  // 5. Run mandatory FFprobe + subtitle + thumbnail quality checks
  const quality = await verifyRenderedVideoQuality({
    videoPath,
    srtPath,
    vttPath,
    thumbnailPath: thumbPath,
    expectedWidth: spec.width,
    expectedHeight: spec.height,
    requireAudio: true,
  });
  if (!quality.passed) {
    throw new Error(`Video quality check failed: ${quality.issues.join(" ")}`);
  }

  const videoBuf = await fs.readFile(videoPath);
  const checksum = createHash("sha256").update(videoBuf).digest("hex");
  const videoRelPath = path.relative(process.cwd(), videoPath);
  const audioRelPath = path.relative(process.cwd(), audioPath);
  const srtRelPath = path.relative(process.cwd(), srtPath);
  const vttRelPath = path.relative(process.cwd(), vttPath);
  const thumbnailRelPath = path.relative(process.cwd(), thumbPath);

  // 6. Persist asset, version, transcript, and thumbnail in existing Prisma models
  const asset = await db.productionMediaAsset.create({
    data: {
      projectId: params.projectId,
      title: `${params.title.slice(0, 140)} (${aspect} Motion Graphic)`,
      assetRole: "edited_master",
      originalFilePath: videoRelPath,
      originalFileName: path.basename(videoPath),
      originalChecksum: checksum,
      mimeType: "video/mp4",
      fileSize: videoBuf.byteLength,
      durationSec: quality.durationSec,
      width: quality.width,
      height: quality.height,
      processingStatus: "ready",
      accessScope: "private",
      thumbnailPath: thumbnailRelPath,
      metadataJson: JSON.stringify({
        assetHonestyLabel: "rendered_motion_graphic",
        voiceEngine: speech.engine,
        subtitleMode,
        outputChecksum: checksum,
        audioRelPath,
        srtRelPath,
        vttRelPath,
        quality,
      }),
    },
  });

  const version = await db.mediaAssetVersion.create({
    data: {
      assetId: asset.id,
      versionNumber: 1,
      filePath: videoRelPath,
      preset: aspect === "9:16" ? "facebook_reels" : "youtube_landscape",
      operationsJson: JSON.stringify({
        operations: ["local_voiceover", "hind_siliguri_motion_graphic", "loudnorm", "srt_vtt", "ffprobe_quality_check"],
        subtitleMode,
        outputChecksum: checksum,
        ffmpegLog,
      }),
      ffmpegCommandSummary: `ffmpeg -f lavfi -i color/drawtext -i voiceover.wav (${spec.width}x${spec.height}, ${durationSec}s)`,
      durationSec: quality.durationSec,
      width: quality.width,
      height: quality.height,
      fileSize: videoBuf.byteLength,
    },
  });

  const transcript = await db.videoTranscript.create({
    data: {
      assetId: asset.id,
      language: lang,
      provider: `script-sync+${speech.engine}`,
      status: "completed",
      fullText: cleanScript,
      segmentsJson: JSON.stringify(subs.segments),
      srtContent: subs.srt,
      vttContent: subs.vtt,
      reviewed: false,
    },
  });

  const thumb = await db.thumbnailAsset.create({
    data: {
      projectId: params.projectId,
      platform: aspect === "9:16" ? "facebook" : "youtube",
      imagePath: thumbnailRelPath,
      width: quality.width,
      height: quality.height,
      titleOverlay: params.title.slice(0, 80),
      sourceFrameSec: 0.5,
      abTestNotes: "motion_graphic_frame",
      approved: true,
    },
  });

  await db.productionProject.update({
    where: { id: params.projectId },
    data: { stage: "editing" },
  });

  return {
    assetId: asset.id,
    versionId: version.id,
    thumbnailId: thumb.id,
    transcriptId: transcript.id,
    videoRelPath,
    audioRelPath,
    srtRelPath,
    vttRelPath,
    thumbnailRelPath,
    outputChecksum: checksum,
    subtitleMode,
    ffmpegLog,
    voiceEngine: speech.engine,
    quality,
    commandSummary: version.ffmpegCommandSummary ?? "ffmpeg local render",
  };
}

export async function repurposeVideoMultiPlatform(params: {
  projectId: string;
  title: string;
  scriptText: string;
  language?: "bn" | "en";
  subtitleMode?: "bn" | "en" | "bilingual";
  bilingualCompanionScript?: string;
}): Promise<{
  vertical9x16: LocalVideoRenderResult;
  youtube16x9: LocalVideoRenderResult;
}> {
  const vertical9x16 = await renderLocalEducationalVideo({
    projectId: params.projectId,
    title: params.title,
    scriptText: params.scriptText,
    language: params.language,
    subtitleMode: params.subtitleMode,
    bilingualCompanionScript: params.bilingualCompanionScript,
    aspect: "9:16",
    durationPreset: "clip_30_60",
  });

  const youtube16x9 = await renderLocalEducationalVideo({
    projectId: params.projectId,
    title: params.title,
    scriptText: params.scriptText,
    language: params.language,
    subtitleMode: params.subtitleMode,
    bilingualCompanionScript: params.bilingualCompanionScript,
    aspect: "16:9",
    durationPreset: "lesson_2_5m",
  });

  return { vertical9x16, youtube16x9 };
}
