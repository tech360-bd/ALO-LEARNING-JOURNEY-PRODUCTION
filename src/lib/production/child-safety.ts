import { db } from "@/lib/db";

export interface SensitiveExposureFlag {
  category:
    | "phone_number"
    | "email_address"
    | "home_address"
    | "school_or_uniform"
    | "personal_document"
    | "live_location_or_routine"
    | "sensitive_medical";
  severity: "medium" | "high";
  excerpt: string;
  guidance: string;
}

const SENSITIVE_PATTERNS: Array<{
  category: SensitiveExposureFlag["category"];
  severity: "medium" | "high";
  regex: RegExp;
  guidance: string;
}> = [
  {
    category: "phone_number",
    severity: "high",
    regex: /(?:\+?880|0)1[3-9]\d{8}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g,
    guidance: "Remove or blur phone numbers before publishing child/family content.",
  },
  {
    category: "email_address",
    severity: "medium",
    regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    guidance: "Remove personal email addresses from video overlays or public metadata.",
  },
  {
    category: "home_address",
    severity: "high",
    regex: /\b(?:house\s*#?\d+|road\s*#?\d+|flat\s*#?\d+|apartment\s*#?\d+|street\s+address|বাসা\s*নং|রোড\s*নং|বাড়ি\s*নং)\b/gi,
    guidance: "Do not disclose home address, building number, or street identifiers.",
  },
  {
    category: "school_or_uniform",
    severity: "high",
    regex: /\b(?:school\s+name|school\s+uniform|uniform\s+badge|kindergarten\s+name|স্কুলের\s+নাম|স্কুল\s+ড্রেস|ইউনিফর্ম|মাদ্রাসা)\b/gi,
    guidance: "Verify school names, uniforms, badges, or pickup details are not visible or mentioned.",
  },
  {
    category: "personal_document",
    severity: "high",
    regex: /\b(?:birth\s+certificate|passport|national\s+id|nid|student\s+id|জন্ম\s+নিবন্ধন|পাসপোর্ট|পরিচয়পত্র)\b/gi,
    guidance: "Never show or mention identity documents in footage or descriptions.",
  },
  {
    category: "live_location_or_routine",
    severity: "high",
    regex: /\b(?:right\s+now\s+at|live\s+from|every\s+morning\s+at\s+\d+(?:\s*(?:am|pm))?|pickup\s+time|school\s+bus\s+at|এখন\s+লাইভে|প্রতিদিন\s+সকাল)\b/gi,
    guidance: "Avoid publishing real-time location or predictable child daily schedules.",
  },
  {
    category: "sensitive_medical",
    severity: "medium",
    regex: /\b(?:diagnosis|medical\s+record|prescription|hospital\s+room|প্রেসক্রিপশন|মেডিকেল\s+রিপোর্ট)\b/gi,
    guidance: "Do not share private child medical/educational records publicly.",
  },
];

export function detectSensitiveExposure(texts: string[]): SensitiveExposureFlag[] {
  const combined = texts.filter(Boolean).join("\n");
  const flags: SensitiveExposureFlag[] = [];
  const seen = new Set<string>();

  for (const rule of SENSITIVE_PATTERNS) {
    const matches = combined.match(rule.regex);
    if (!matches) continue;
    for (const match of matches.slice(0, 3)) {
      const key = `${rule.category}:${match.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      flags.push({
        category: rule.category,
        severity: rule.severity,
        excerpt: match.slice(0, 80),
        guidance: rule.guidance,
      });
    }
  }
  return flags;
}

export interface PublishGateResult {
  allowed: boolean;
  reasons: string[];
  manualSteps: string[];
  guardianVerified: boolean;
  safetyStatus: string;
  madeForKidsDecision: string;
}

/**
 * Mandatory Child Safety, Guardian Consent & Educational Accuracy Gate.
 * Blocks any publication where child consent is missing/withdrawn/expired,
 * sensitive family details are unresolved, medical/safety claims remain
 * unverified, or YouTube Made-for-Kids audience classification is undecided.
 */
export async function evaluatePublishSafetyGate(params: {
  projectId: string;
  platform: "youtube" | "facebook" | "tiktok";
  madeForKidsConfirmed?: boolean;
}): Promise<PublishGateResult> {
  const reasons: string[] = [];
  const manualSteps: string[] = [];
  const now = new Date();

  const [safety, claims, consents] = await Promise.all([
    db.childSafetyReview.findFirst({
      where: { projectId: params.projectId },
      orderBy: { updatedAt: "desc" },
    }),
    db.educationalClaim.findMany({ where: { projectId: params.projectId } }),
    db.presenterConsent.findMany({ where: { companyId: "default" } }),
  ]);

  // 1. Educational & medical/safety claims gate
  const blockedClaims = claims.filter(
    (c) =>
      c.verificationStatus === "flagged_unsafe" ||
      (c.requiresQualifiedReview && c.verificationStatus !== "verified")
  );
  if (blockedClaims.length > 0) {
    reasons.push(
      `${blockedClaims.length} educational/medical/safety claim(s) are flagged or awaiting qualified human review.`
    );
  }

  // 2. Child Safety Review existence & approval gate
  if (!safety) {
    reasons.push("Child safety review record has not been created yet.");
    return {
      allowed: false,
      reasons,
      manualSteps,
      guardianVerified: false,
      safetyStatus: "missing",
      madeForKidsDecision: "undecided",
    };
  }

  if (safety.status !== "approved") {
    reasons.push(`Child safety review status is '${safety.status}' (must be 'approved').`);
  }

  // 3. Sensitive exposure clearance
  let exposureFlags: unknown[] = [];
  try {
    exposureFlags = JSON.parse(safety.sensitiveExposureFlagsJson || "[]");
  } catch {
    exposureFlags = [];
  }
  if (Array.isArray(exposureFlags) && exposureFlags.length > 0 && !safety.manualExposureCleared) {
    reasons.push(
      `${exposureFlags.length} sensitive personal/location/school exposure flag(s) have not been manually cleared.`
    );
  }

  // 4. Guardian consent verification per child participant & platform
  let guardianVerified = safety.guardianConsentVerified;
  if (safety.involvesChild) {
    let childIds: string[] = [];
    try {
      childIds = JSON.parse(safety.childParticipantIdsJson || "[]");
    } catch {
      childIds = [];
    }

    const activeChildConsents = consents.filter((c) => {
      if (!c.isChild) return false;
      if (childIds.length > 0 && !childIds.includes(c.id)) return false;
      if (c.consentStatus !== "approved" || c.withdrawnAt) return false;
      if (c.validUntil && c.validUntil.getTime() < now.getTime()) return false;
      try {
        const plats = JSON.parse(c.permittedPlatformsJson || "[]");
        return Array.isArray(plats) && plats.includes(params.platform);
      } catch {
        return false;
      }
    });

    if (activeChildConsents.length === 0 || !safety.guardianConsentVerified) {
      guardianVerified = false;
      reasons.push(
        `Active, non-withdrawn guardian consent for platform '${params.platform}' is required before publishing footage featuring a child.`
      );
    }
  }

  // 5. Audience classification & YouTube Made for Kids decision
  if (safety.madeForKidsDecision === "undecided") {
    reasons.push("Platform audience classification ('made_for_kids' vs 'not_made_for_kids') must be explicitly decided by an adult reviewer.");
  }

  if (params.platform === "youtube") {
    if (!params.madeForKidsConfirmed) {
      reasons.push("YouTube upload requires explicit human confirmation of the Made for Kids audience setting.");
    }
    manualSteps.push(
      "Verify final 'Made for Kids' COPPA audience declaration and disabled-feature status (comments/end-screens) inside YouTube Studio after upload."
    );
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    manualSteps,
    guardianVerified,
    safetyStatus: safety.status,
    madeForKidsDecision: safety.madeForKidsDecision,
  };
}
