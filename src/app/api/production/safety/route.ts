import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import { detectSensitiveExposure, evaluatePublishSafetyGate } from "@/lib/production/child-safety";

export async function GET(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get("projectId");

  const presenters = await db.presenterConsent.findMany({
    where: { companyId: "default" },
    orderBy: { createdAt: "desc" },
  });

  if (!projectId) {
    return NextResponse.json({ presenters });
  }

  const [review, youtubeGate, facebookGate, tiktokGate] = await Promise.all([
    db.childSafetyReview.findFirst({ where: { projectId }, orderBy: { updatedAt: "desc" } }),
    evaluatePublishSafetyGate({ projectId, platform: "youtube", madeForKidsConfirmed: true }),
    evaluatePublishSafetyGate({ projectId, platform: "facebook" }),
    evaluatePublishSafetyGate({ projectId, platform: "tiktok" }),
  ]);

  return NextResponse.json({
    presenters,
    review,
    gates: { youtube: youtubeGate, facebook: facebookGate, tiktok: tiktokGate },
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  if (body.action === "upsert_presenter") {
    const {
      id,
      presenterName,
      characterName,
      role,
      isChild,
      guardianName,
      permittedPlatforms,
      consentStatus,
      validUntil,
      syntheticLikenessAllowed,
      withdrawnReason,
    } = body;

    if (!presenterName || typeof presenterName !== "string") {
      return NextResponse.json({ error: "presenterName is required." }, { status: 400 });
    }

    const platforms = Array.isArray(permittedPlatforms) ? permittedPlatforms : ["youtube", "facebook"];
    const status = String(consentStatus || "pending");
    const isWithdrawn = status === "withdrawn";

    if (id) {
      const updated = await db.presenterConsent.update({
        where: { id: String(id) },
        data: {
          presenterName: presenterName.trim(),
          characterName: characterName ? String(characterName).trim() : null,
          role: String(role || "presenter"),
          isChild: Boolean(isChild),
          guardianName: guardianName ? String(guardianName).trim() : null,
          permittedPlatformsJson: JSON.stringify(platforms),
          syntheticLikenessAllowed: Boolean(syntheticLikenessAllowed),
          consentStatus: status,
          validUntil: validUntil ? new Date(validUntil) : null,
          approvedBy: status === "approved" ? "admin" : undefined,
          approvedAt: status === "approved" ? new Date() : undefined,
          withdrawnAt: isWithdrawn ? new Date() : null,
          withdrawnReason: isWithdrawn ? String(withdrawnReason || "Consent withdrawn by guardian/presenter") : null,
        },
      });
      return NextResponse.json({ presenter: updated });
    }

    const created = await db.presenterConsent.create({
      data: {
        companyId: "default",
        presenterName: presenterName.trim(),
        characterName: characterName ? String(characterName).trim() : null,
        role: String(role || "presenter"),
        isChild: Boolean(isChild),
        guardianName: guardianName ? String(guardianName).trim() : null,
        permittedPlatformsJson: JSON.stringify(platforms),
        syntheticLikenessAllowed: Boolean(syntheticLikenessAllowed),
        consentStatus: status,
        validUntil: validUntil ? new Date(validUntil) : null,
        approvedBy: status === "approved" ? "admin" : null,
        approvedAt: status === "approved" ? new Date() : null,
      },
    });
    return NextResponse.json({ presenter: created }, { status: 201 });
  }

  if (body.action === "scan_and_review") {
    const {
      projectId,
      involvesChild,
      childParticipantIds,
      guardianConsentVerified,
      manualExposureCleared,
      intendedAudience,
      madeForKidsDecision,
      decisionReason,
      status,
      textsToScan,
    } = body;

    if (!projectId) return NextResponse.json({ error: "projectId is required." }, { status: 400 });

    const [scripts, seo] = await Promise.all([
      db.productionScript.findMany({ where: { projectId } }),
      db.videoSeoRecord.findFirst({ where: { projectId } }),
    ]);

    const scanPool = [
      ...(Array.isArray(textsToScan) ? textsToScan.map(String) : []),
      ...scripts.flatMap((s) => [s.openingHook ?? "", s.presenterDialogue ?? "", s.narration ?? ""]),
      seo?.primaryKeyword ?? "",
    ];
    const flags = detectSensitiveExposure(scanPool);

    const existing = await db.childSafetyReview.findFirst({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
    });

    const payload = {
      involvesChild: Boolean(involvesChild),
      childParticipantIdsJson: JSON.stringify(Array.isArray(childParticipantIds) ? childParticipantIds : []),
      guardianConsentVerified: Boolean(guardianConsentVerified),
      sensitiveExposureFlagsJson: JSON.stringify(flags),
      manualExposureCleared: Boolean(manualExposureCleared),
      intendedAudience: String(intendedAudience || "family"),
      madeForKidsDecision: String(madeForKidsDecision || "undecided"),
      decisionReason: decisionReason ? String(decisionReason) : null,
      status: String(status || (flags.length > 0 && !manualExposureCleared ? "changes_requested" : "pending")),
      reviewerName: "admin",
      reviewedAt: new Date(),
    };

    const review = existing
      ? await db.childSafetyReview.update({ where: { id: existing.id }, data: payload })
      : await db.childSafetyReview.create({ data: { projectId, ...payload } });

    return NextResponse.json({ review, exposureFlags: flags });
  }

  return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
}
