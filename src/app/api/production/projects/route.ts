import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const stage = searchParams.get("stage");

  const projects = await db.productionProject.findMany({
    where: stage ? { stage } : undefined,
    orderBy: { updatedAt: "desc" },
    include: {
      _count: {
        select: {
          researchSources: true,
          educationalClaims: true,
          scripts: true,
          storyboards: true,
          mediaAssets: true,
          clips: true,
          thumbnails: true,
          publishingItems: true,
        },
      },
      safetyReviews: { orderBy: { updatedAt: "desc" }, take: 1 },
      seoRecords: { orderBy: { updatedAt: "desc" }, take: 1 },
    },
  });

  return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.title !== "string" || !body.title.trim()) {
    return NextResponse.json({ error: "Project title is required." }, { status: 400 });
  }

  const title = body.title.trim();
  const project = await db.productionProject.create({
    data: {
      title,
      description: typeof body.description === "string" ? body.description.trim() : null,
      category: typeof body.category === "string" ? body.category.trim() : "early-childhood",
      ageSuitability: typeof body.ageSuitability === "string" ? body.ageSuitability.trim() : "2-5y",
      targetAudience: typeof body.targetAudience === "string" ? body.targetAudience.trim() : "Parents & young children",
      learningObjective: typeof body.learningObjective === "string" ? body.learningObjective.trim() : null,
      language: typeof body.language === "string" ? body.language.trim() : "bn",
      format: typeof body.format === "string" ? body.format.trim() : "video_5_10m",
      assignedPresenter: typeof body.assignedPresenter === "string" ? body.assignedPresenter.trim() : "Parent Host",
      stage: "idea",
      safetyReviews: {
        create: {
          involvesChild: Boolean(body.involvesChild),
          guardianConsentVerified: false,
          madeForKidsDecision: "undecided",
          manualExposureCleared: false,
          status: "pending",
        },
      },
    },
    include: {
      safetyReviews: true,
      seoRecords: true,
    },
  });

  return NextResponse.json({ project }, { status: 201 });
}
