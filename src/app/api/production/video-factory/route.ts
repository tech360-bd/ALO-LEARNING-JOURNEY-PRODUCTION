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
import {
  KID_TEACHING_SETS,
  buildDeterministicKidScript,
  buildKidPlatformPlan,
  enhanceKidScriptWithAi,
  validateKidScript,
  type KidTeachingSet,
} from "@/lib/production/kid-episodes";
import { chainChat } from "@/lib/ai-chain";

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
  const isKidEpisode = body?.action === "kid_episode";
  if (!body || (!isKidEpisode && (typeof body.projectId !== "string" || typeof body.scriptText !== "string"))) {
    return NextResponse.json(
      {
        error: isKidEpisode
          ? "kid_episode requires a teaching set."
          : "projectId and scriptText are required.",
      },
      { status: 400 },
    );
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
    if (isKidEpisode) {
      if (!KID_TEACHING_SETS.includes(body.set as KidTeachingSet)) {
        return NextResponse.json(
          { error: `unknown teaching set: ${String(body.set)}`, available: KID_TEACHING_SETS },
          { status: 400 },
        );
      }
      const set = body.set as KidTeachingSet;

      // Deterministic script unless the caller supplies a candidate, which must
      // pass curriculum validation before it can be rendered.
      let script = buildDeterministicKidScript(set);
      let scriptWarnings: string[] = [];

      // AI rewriting is opt-in per request: it costs a model call, and the
      // deterministic script is already publishable.
      if (body.useAi === true) {
        const enhanced = await enhanceKidScriptWithAi(set, async (messages) => {
          const result = await chainChat(messages, { temperature: 0.7 });
          return result.text;
        });
        if (enhanced) {
          script = enhanced.script;
          scriptWarnings.push(...enhanced.notes);
        } else {
          scriptWarnings.push("AI rewrite unavailable; using the reviewed script.");
        }
      }

      if (body.candidateScript) {
        const validated = validateKidScript(body.candidateScript, set);
        if (validated.ok) script = validated.script;
        else scriptWarnings = validated.errors;
      }

      const binaries = localMediaBinaries();
      if (!binaries.ffmpeg || !binaries.ffprobe) {
        // Never fake a render. Return the usable script and plan, with the real
        // reason no MP4 exists.
        return NextResponse.json(
          {
            set,
            script,
            plan: buildKidPlatformPlan(script),
            rendered: false,
            renderUnavailableReason:
              "Local FFmpeg/FFprobe binaries are unavailable in this runtime environment.",
            scriptWarnings,
          },
          { status: 503 },
        );
      }

      const render = await renderLocalEducationalVideo({
        projectId: `kid-${set}`,
        title: script.titleEn,
        scriptText: script.narrationLines.join(" "),
        language: "bn",
        subtitleMode: "bilingual",
        bilingualCompanionScript: script.companionLines.join(" "),
        aspect: body.aspect === "9:16" ? "9:16" : "16:9",
        targetDurationSec: script.estimatedDurationSec,
      });
      return NextResponse.json(
        {
          set,
          script,
          plan: buildKidPlatformPlan(script),
          rendered: true,
          render,
          scriptWarnings,
        },
        { status: 201 },
      );
    }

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
