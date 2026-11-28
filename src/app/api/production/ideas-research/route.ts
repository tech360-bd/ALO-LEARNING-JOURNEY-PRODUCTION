import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  analyzeEducationalClaimText,
  generateEducationalIdeas,
  validateProjectResearchReadiness,
} from "@/lib/production/ideas-research";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");
  if (!projectId) {
    const sources = await db.researchSource.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
    return NextResponse.json({ sources });
  }

  const [sources, claims, readiness] = await Promise.all([
    db.researchSource.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    db.educationalClaim.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } }),
    validateProjectResearchReadiness(projectId),
  ]);

  return NextResponse.json({ sources, claims, readiness }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  if (body.action === "generate_ideas") {
    const pack = await generateEducationalIdeas({
      seedTopic: String(body.seedTopic || "Early Childhood Sorting & Colors"),
      category: typeof body.category === "string" ? body.category : "early-childhood",
      ageSuitability: typeof body.ageSuitability === "string" ? body.ageSuitability : "2-5y",
      language: typeof body.language === "string" ? body.language : "bn",
      format: typeof body.format === "string" ? body.format : "video_5_10m",
      count: Number(body.count || 3),
    });
    return NextResponse.json(pack);
  }

  if (body.action === "add_source") {
    const { projectId, title, url, publisher, trustTier, summary } = body;
    if (!projectId || !title) {
      return NextResponse.json({ error: "projectId and title are required." }, { status: 400 });
    }
    const cleanUrl = typeof url === "string" && /^https?:\/\//i.test(url.trim()) ? url.trim() : null;
    const source = await db.researchSource.create({
      data: {
        projectId,
        title: String(title).trim(),
        url: cleanUrl,
        publisher: publisher ? String(publisher).trim() : null,
        trustTier: String(trustTier || "human_curated"),
        summary: summary ? String(summary).trim() : null,
      },
    });
    return NextResponse.json({ source }, { status: 201 });
  }

  if (body.action === "screen_claim") {
    const { projectId, claimText, sourceId, ageAppropriatenessNote } = body;
    if (!projectId || typeof claimText !== "string" || !claimText.trim()) {
      return NextResponse.json({ error: "projectId and claimText are required." }, { status: 400 });
    }
    const analysis = analyzeEducationalClaimText(claimText);
    const claim = await db.educationalClaim.create({
      data: {
        projectId,
        sourceId: sourceId ? String(sourceId) : null,
        claimText: analysis.claimText,
        claimType: analysis.claimType,
        requiresQualifiedReview: analysis.requiresQualifiedReview,
        verificationStatus: analysis.safetyFlag
          ? "flagged_unsafe"
          : analysis.requiresQualifiedReview
            ? "requires_qualified_review"
            : "unverified",
        ageAppropriatenessNote: ageAppropriatenessNote ? String(ageAppropriatenessNote) : null,
        reviewNotes: analysis.reason,
      },
    });
    return NextResponse.json({ claim, analysis }, { status: 201 });
  }

  if (body.action === "verify_claim") {
    const { claimId, verificationStatus, reviewNotes, reviewerName, sourceId } = body;
    if (!claimId || !verificationStatus) {
      return NextResponse.json({ error: "claimId and verificationStatus are required." }, { status: 400 });
    }
    const updated = await db.educationalClaim.update({
      where: { id: claimId },
      data: {
        verificationStatus: String(verificationStatus),
        reviewNotes: reviewNotes ? String(reviewNotes) : undefined,
        reviewerName: reviewerName ? String(reviewerName) : "admin",
        reviewedAt: new Date(),
        sourceId: sourceId ? String(sourceId) : undefined,
      },
    });
    return NextResponse.json({ claim: updated });
  }

  return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
}
