/**
 * POST /api/production/kid-episode
 *
 * Builds a Bangla early-learning "rhyme" episode and, unless `dryRun` is set,
 * renders it with the existing local video factory.
 *
 * Body:
 *   { set: KidTeachingSet, dryRun?: boolean, aspect?: "9:16"|"16:9",
 *     targetDurationSec?: number, projectId?: string, render?: boolean }
 *
 * GET returns the available teaching sets and what this runtime can actually do,
 * so the UI never offers a Render button that cannot work.
 *
 * What this route deliberately does NOT do:
 *   - upload or schedule anything. It returns a per-platform plan with the
 *     blockers the operator must clear. Publishing goes through
 *     /api/v1/social/publish after a connection is verified.
 *   - claim the content is approved for children. It reports the made-for-kids
 *     decision that must be made at upload.
 */
import { NextResponse } from "next/server";
import { requireOwnerOrResponse } from "@/lib/auth";
import { localMediaBinaries } from "@/lib/local-audio";
import {
  KID_EPISODE_SPECS,
  KID_TEACHING_SETS,
  buildDeterministicKidScript,
  buildKidPlatformPlan,
  enhanceKidScriptWithAi,
  validateKidScript,
  type KidTeachingSet,
} from "@/lib/production/kid-episodes";
import { chainChat } from "@/lib/ai-chain";
import { renderLocalEducationalVideo, type VideoAspectKey } from "@/lib/production/video-factory";

export async function GET() {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const binaries = localMediaBinaries();
  return NextResponse.json({
    teachingSets: KID_TEACHING_SETS.map((id) => {
      const spec = KID_EPISODE_SPECS[id];
      return {
        id,
        titleBn: spec.titleBn,
        titleEn: spec.titleEn,
        learningObjective: spec.learningObjective,
        ageBand: spec.ageBand,
        itemCount: spec.items.length,
      };
    }),
    // Report the real runtime so the UI can disable rendering honestly.
    renderAvailable: Boolean(binaries.ffmpeg && binaries.ffprobe),
    binaries,
    note: "Rendering requires local FFmpeg/FFprobe. Without them an episode can still be scripted and planned, but no MP4 is produced.",
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.set !== "string") {
    return NextResponse.json(
      { error: "set is required", available: KID_TEACHING_SETS },
      { status: 400 },
    );
  }
  if (!KID_TEACHING_SETS.includes(body.set as KidTeachingSet)) {
    return NextResponse.json(
      { error: `unknown teaching set: ${body.set}`, available: KID_TEACHING_SETS },
      { status: 400 },
    );
  }
  const set = body.set as KidTeachingSet;

  // Script first. Deterministic by default; a caller may pass a candidate for
  // validation, but a rejected candidate falls back to the reviewed script
  // rather than blocking the episode.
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

  const plan = buildKidPlatformPlan(script);
  const binaries = localMediaBinaries();
  const renderAvailable = Boolean(binaries.ffmpeg && binaries.ffprobe);

  // A dry run is always safe and is the default when rendering is impossible.
  const wantsRender = body.render !== false && body.dryRun !== true;
  if (!wantsRender || !renderAvailable) {
    return NextResponse.json({
      set,
      script,
      plan,
      rendered: false,
      renderUnavailableReason: !renderAvailable
        ? "Local FFmpeg/FFprobe are not available in this runtime, so no MP4 was produced."
        : undefined,
      scriptWarnings,
      nextSteps: [
        "Proofread the Bangla script with a native speaker before publishing.",
        "Render the episode (requires FFmpeg/FFprobe).",
        "Upload with the made-for-kids audience set for YouTube.",
        "Publish only after the target platform connection is verified.",
      ],
    });
  }

  const projectId =
    typeof body.projectId === "string" && body.projectId.trim() ? body.projectId.trim() : `kid-${set}`;
  const aspect: VideoAspectKey = body.aspect === "9:16" ? "9:16" : "16:9";
  const targetDurationSec =
    typeof body.targetDurationSec === "number" && Number.isFinite(body.targetDurationSec)
      ? Math.max(15, Math.min(180, Math.round(body.targetDurationSec)))
      : script.estimatedDurationSec;

  try {
    const rendered = await renderLocalEducationalVideo({
      projectId,
      title: script.titleEn,
      // The renderer draws captions from this text; Bangla first keeps the
      // captions in the teaching language with the English as a companion.
      scriptText: script.narrationLines.join(" "),
      language: "bn",
      subtitleMode: "bilingual",
      bilingualCompanionScript: script.companionLines.join(" "),
      aspect,
      targetDurationSec,
    });
    return NextResponse.json({
      set,
      script,
      plan,
      rendered: true,
      render: rendered,
      scriptWarnings,
      madeForKids: {
        required: true,
        decision: "must_be_set_at_upload",
        note: "Set the YouTube audience to 'made for kids'. This route does not upload, so nothing was declared.",
      },
    });
  } catch (error) {
    // A render failure is reported as a failure — never as a partial success.
    return NextResponse.json(
      {
        set,
        script,
        plan,
        rendered: false,
        error: error instanceof Error ? error.message : "render failed",
        note: "No video file was produced. The script and plan are still usable.",
      },
      { status: 502 },
    );
  }
}
