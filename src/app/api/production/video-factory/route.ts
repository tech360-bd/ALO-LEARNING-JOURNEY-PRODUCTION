import { NextResponse } from "next/server";
import { requireOwnerOrResponse } from "@/lib/auth";
import { localMediaBinaries } from "@/lib/local-audio";
import {
  DURATION_PRESETS,
  VIDEO_ASPECT_PRESETS,
  checkPaidVideoProviderPolicy,
  renderLocalEducationalVideo,
  repurposeVideoMultiPlatform,
  type DurationPresetKey,
  type VideoAspectKey,
} from "@/lib/production/video-factory";

export async function GET() {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  return NextResponse.json({
    binaries: localMediaBinaries(),
    aspects: VIDEO_ASPECT_PRESETS,
    durations: DURATION_PRESETS,
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.projectId !== "string" || typeof body.scriptText !== "string") {
    return NextResponse.json({ error: "projectId and scriptText are required." }, { status: 400 });
  }

  if (typeof body.provider === "string" && body.provider.trim()) {
    const policy = checkPaidVideoProviderPolicy(body.provider.trim());
    if (!policy.allowed) {
      return NextResponse.json({ error: policy.reason, code: "blocked_by_budget_policy" }, { status: 403 });
    }
  }

  const subtitleMode =
    body.subtitleMode === "bilingual" ? "bilingual" : body.subtitleMode === "en" ? "en" : "bn";

  try {
    if (body.action === "repurpose_multi_platform") {
      const renders = await repurposeVideoMultiPlatform({
        projectId: body.projectId.trim(),
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : "ALO Educational Lesson",
        scriptText: body.scriptText,
        language: body.language === "en" ? "en" : "bn",
        subtitleMode,
        bilingualCompanionScript:
          typeof body.bilingualCompanionScript === "string" ? body.bilingualCompanionScript : undefined,
      });
      return NextResponse.json({ renders }, { status: 201 });
    }

    const result = await renderLocalEducationalVideo({
      projectId: body.projectId.trim(),
      title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : "ALO Educational Short",
      scriptText: body.scriptText,
      language: body.language === "en" ? "en" : "bn",
      subtitleMode,
      bilingualCompanionScript:
        typeof body.bilingualCompanionScript === "string" ? body.bilingualCompanionScript : undefined,
      aspect: typeof body.aspect === "string" ? (body.aspect as VideoAspectKey) : "9:16",
      durationPreset: typeof body.durationPreset === "string" ? (body.durationPreset as DurationPresetKey) : "short_15_30",
      targetDurationSec: typeof body.targetDurationSec === "number" ? body.targetDurationSec : undefined,
    });
    return NextResponse.json({ render: result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Local video render failed." },
      { status: 500 }
    );
  }
}
