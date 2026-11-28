import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { id } = await params;
  const project = await db.productionProject.findUnique({
    where: { id },
    include: {
      researchSources: { orderBy: { createdAt: "desc" } },
      educationalClaims: { orderBy: { createdAt: "desc" } },
      scripts: { include: { versions: { orderBy: { versionNumber: "desc" } } }, orderBy: { updatedAt: "desc" } },
      storyboards: { include: { scenes: { orderBy: { sceneNumber: "asc" } } }, orderBy: { createdAt: "desc" } },
      mediaAssets: {
        include: { versions: { orderBy: { versionNumber: "asc" } }, transcripts: true },
        orderBy: { createdAt: "desc" },
      },
      clips: { orderBy: { createdAt: "desc" } },
      thumbnails: { orderBy: { createdAt: "desc" } },
      seoRecords: { orderBy: { updatedAt: "desc" } },
      safetyReviews: { orderBy: { updatedAt: "desc" } },
      publishingItems: { orderBy: { createdAt: "desc" } },
      jobs: { orderBy: { createdAt: "desc" }, take: 20 },
      experiments: { orderBy: { createdAt: "desc" } },
      analyticsRecords: { orderBy: { syncedAt: "desc" }, take: 20 },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Production project not found." }, { status: 404 });
  }

  return NextResponse.json({ project }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });

  const updated = await db.productionProject.update({
    where: { id },
    data: {
      ...(typeof body.title === "string" && body.title.trim() ? { title: body.title.trim() } : {}),
      ...(typeof body.description === "string" ? { description: body.description.trim() } : {}),
      ...(typeof body.stage === "string" ? { stage: body.stage.trim() } : {}),
      ...(typeof body.reviewStatus === "string" ? { reviewStatus: body.reviewStatus.trim() } : {}),
      ...(typeof body.category === "string" ? { category: body.category.trim() } : {}),
      ...(typeof body.ageSuitability === "string" ? { ageSuitability: body.ageSuitability.trim() } : {}),
      ...(typeof body.language === "string" ? { language: body.language.trim() } : {}),
      ...(typeof body.format === "string" ? { format: body.format.trim() } : {}),
      ...(typeof body.learningObjective === "string" ? { learningObjective: body.learningObjective.trim() } : {}),
      ...(typeof body.assignedPresenter === "string" ? { assignedPresenter: body.assignedPresenter.trim() } : {}),
    },
  });

  return NextResponse.json({ project: updated });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { id } = await params;
  await db.productionProject.delete({ where: { id } });
  return NextResponse.json({ deleted: true, id });
}
