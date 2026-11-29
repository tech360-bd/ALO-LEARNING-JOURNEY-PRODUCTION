import { NextResponse } from "next/server";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  CONTENT_FORMATS_15,
  REELS_VARIATION_ANGLES,
  generateMultiFormatBundle,
  generateParentCommunityPack,
  optimizeVideoHookAndRetention,
  type ReelsVariationAngle,
} from "@/lib/production/content-factory";

export async function GET() {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  return NextResponse.json({
    formats: CONTENT_FORMATS_15,
    reelsAngles: REELS_VARIATION_ANGLES,
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Request body is required." }, { status: 400 });
  }

  try {
    if (body.action === "optimize_hooks") {
      if (typeof body.projectId !== "string" || !body.projectId.trim()) {
        return NextResponse.json({ error: "projectId is required." }, { status: 400 });
      }
      const optimization = await optimizeVideoHookAndRetention({
        projectId: body.projectId.trim(),
        language: body.language === "en" ? "en" : "bn",
      });
      return NextResponse.json({ optimization }, { status: 201 });
    }

    if (body.action === "parent_community") {
      const topic = typeof body.topic === "string" && body.topic.trim() ? body.topic.trim() : "Early Learning Routine";
      const communityPack = await generateParentCommunityPack({
        topic,
        projectId: typeof body.projectId === "string" ? body.projectId.trim() : undefined,
        language: body.language === "en" ? "en" : "bn",
      });
      return NextResponse.json({ communityPack }, { status: 201 });
    }

    if (typeof body.projectId !== "string" || !body.projectId.trim()) {
      return NextResponse.json({ error: "projectId is required." }, { status: 400 });
    }

    const bundle = await generateMultiFormatBundle({
      projectId: body.projectId.trim(),
      angles: Array.isArray(body.angles) ? (body.angles as ReelsVariationAngle[]) : undefined,
    });
    return NextResponse.json({ bundle }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate content bundle." },
      { status: 400 }
    );
  }
}
