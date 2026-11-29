import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  createStoryboardFromScript,
  generatePresenterScript,
  renderPrintableShootingPlanHtml,
  saveScriptWithVersion,
  type GeneratedScriptPayload,
} from "@/lib/production/script-storyboard";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const storyboardId = searchParams.get("storyboardId");
  const print = searchParams.get("print");

  if (storyboardId && print === "1") {
    const sb = await db.productionStoryboard.findUnique({
      where: { id: storyboardId },
      include: { scenes: { orderBy: { sceneNumber: "asc" } } },
    });
    if (!sb) return NextResponse.json({ error: "Storyboard not found." }, { status: 404 });
    return new NextResponse(renderPrintableShootingPlanHtml(sb), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const projectId = searchParams.get("projectId");
  if (!projectId) return NextResponse.json({ error: "projectId or storyboardId required." }, { status: 400 });

  const [scripts, storyboards] = await Promise.all([
    db.productionScript.findMany({
      where: { projectId },
      include: { versions: { orderBy: { versionNumber: "desc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.productionStoryboard.findMany({
      where: { projectId },
      include: { scenes: { orderBy: { sceneNumber: "asc" } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return NextResponse.json({ scripts, storyboards });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  if (body.action === "generate") {
    const { projectId } = body;
    if (!projectId) return NextResponse.json({ error: "projectId is required." }, { status: 400 });

    const project = await db.productionProject.findUnique({ where: { id: projectId } });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

    const generated = await generatePresenterScript({
      projectId: project.id,
      title: String(body.title || project.title),
      learningObjective: String(body.learningObjective || project.learningObjective || project.title),
      ageSuitability: String(body.ageSuitability || project.ageSuitability),
      format: String(body.format || project.format),
      language: String(body.language || project.language),
      presenterName: String(body.presenterName || project.assignedPresenter || "Parent Host"),
    });

    const script = await saveScriptWithVersion({
      projectId: project.id,
      format: String(body.format || project.format),
      language: String(body.language || project.language),
      payload: generated.payload,
      aiGenerated: generated.aiGenerated,
      provider: generated.provider,
      changeSummary: `Initial draft (${generated.provider})`,
    });

    const storyboard = await createStoryboardFromScript({
      projectId: project.id,
      scriptId: script.id,
      title: `${project.title} — Shooting Plan`,
      scenes: generated.payload.scenes,
    });

    await db.productionProject.update({
      where: { id: project.id },
      data: { stage: "storyboard" },
    });

    return NextResponse.json(
      { script, storyboard, aiGenerated: generated.aiGenerated, provider: generated.provider },
      { status: 201 }
    );
  }

  if (body.action === "save_revision") {
    const { scriptId, projectId, format, language, payload, changeSummary } = body;
    if (!scriptId || !projectId || !payload) {
      return NextResponse.json({ error: "scriptId, projectId, and payload are required." }, { status: 400 });
    }

    const script = await saveScriptWithVersion({
      scriptId,
      projectId,
      format: String(format || "video_5_10m"),
      language: String(language || "bn"),
      payload: payload as GeneratedScriptPayload,
      aiGenerated: false,
      provider: "human-edited",
      changeSummary: String(changeSummary || "Human revision"),
    });
    return NextResponse.json({ script });
  }

  if (body.action === "approve") {
    const { scriptId } = body;
    if (!scriptId) return NextResponse.json({ error: "scriptId is required." }, { status: 400 });

    const script = await db.productionScript.update({
      where: { id: scriptId },
      data: { status: "approved", approvedBy: "admin", approvedAt: new Date() },
    });
    return NextResponse.json({ script });
  }

  if (body.action === "update_scene") {
    const { sceneId, shotChecked, recordingStatus, retakeCount } = body;
    if (!sceneId) return NextResponse.json({ error: "sceneId is required." }, { status: 400 });

    const scene = await db.storyboardScene.update({
      where: { id: sceneId },
      data: {
        ...(typeof shotChecked === "boolean" ? { shotChecked } : {}),
        ...(typeof recordingStatus === "string" ? { recordingStatus } : {}),
        ...(typeof retakeCount === "number" ? { retakeCount } : {}),
      },
    });
    return NextResponse.json({ scene });
  }

  return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
}
