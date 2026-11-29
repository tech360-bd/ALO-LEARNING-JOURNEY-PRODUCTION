/**
 * Pure workflow stage definitions + validators for the three unified
 * workspaces (SEO, lead-generation, video).
 *
 * These are PURE (no DB, no I/O) so they are fully unit-testable under
 * Node's --experimental-strip-types without the @/ path alias. The
 * workspace EXECUTORS (seo-workspace.ts, lead-workspace.ts,
 * video-workspace.ts) import these stage definitions and add the DB +
 * provider-execution layer on top.
 *
 * Separating pure logic from DB-touching executors is the same pattern as
 * marketplace-lifecycle.ts (pure) vs marketplace-engine.ts (DB).
 */

// ---- SEO workspace (spec §5) ---------------------------------------------

export const SEO_WORKFLOW_STAGES = [
  'website',            // 0. domain verified + onboarding
  'seo_audit',          // 1. technical + on-page audit
  'keyword_research',   // 2. target keywords identified
  'content',            // 3. content briefs + optimization
  'organic_traffic',    // 4. traffic + ranking measured
  'lead_capture',       // 5. visitors captured as leads (consent)
  'lead_verification',  // 6. email/contact verified
  'lead_scoring',       // 7. lead scored + routed
  'crm',                // 8. lead synced to CRM
  'sales_followup',     // 9. sales sequence triggered
  'revenue_attribution',// 10. revenue attributed back to SEO
] as const;

export type SeoWorkflowStage = (typeof SEO_WORKFLOW_STAGES)[number];

export function validateSeoStageTransition(
  from: string,
  to: string
): { ok: boolean; reason?: string } {
  const fi = SEO_WORKFLOW_STAGES.indexOf(from as SeoWorkflowStage);
  const ti = SEO_WORKFLOW_STAGES.indexOf(to as SeoWorkflowStage);
  if (fi < 0) return { ok: false, reason: `invalid from stage: ${from}` };
  if (ti < 0) return { ok: false, reason: `invalid to stage: ${to}` };
  if (ti < fi) return { ok: false, reason: `cannot go backwards: ${from} → ${to}` };
  if (ti > fi + 1) return { ok: false, reason: `cannot skip stages: ${from} → ${to}` };
  return { ok: true };
}

// ---- Lead-generation workspace (spec §5 + §7) ----------------------------

export const LEAD_WORKFLOW_STAGES = [
  'capture',
  'verify',
  'score',
  'crm',
] as const;

export type LeadWorkflowStage = (typeof LEAD_WORKFLOW_STAGES)[number];

export function validateLeadStageTransition(
  from: string,
  to: string
): { ok: boolean; reason?: string } {
  const fi = LEAD_WORKFLOW_STAGES.indexOf(from as LeadWorkflowStage);
  const ti = LEAD_WORKFLOW_STAGES.indexOf(to as LeadWorkflowStage);
  if (fi < 0) return { ok: false, reason: `invalid from stage: ${from}` };
  if (ti < 0) return { ok: false, reason: `invalid to stage: ${to}` };
  if (ti < fi) return { ok: false, reason: `cannot go backwards: ${from} → ${to}` };
  if (ti > fi + 1) return { ok: false, reason: `cannot skip stages: ${from} → ${to}` };
  return { ok: true };
}

/**
 * Rule-based lead score (0-100). Deterministic + testable. Combines
 * email-domain maturity, source, and consent posture. NOT a fake
 * "intent score" — it's an honest heuristic with documented inputs.
 * No consent → score 0 (lawful basis enforced in the score itself).
 */
export function computeLeadScore(input: {
  email: string;
  source?: string;
  hasConsent: boolean;
  companyDomainMatch?: boolean;
}): number {
  if (!input.hasConsent) return 0;
  let score = 30;
  const domain = input.email.split('@')[1]?.toLowerCase() || '';
  const freeDomains = ['gmail.com', 'outlook.com', 'yahoo.com', 'hotmail.com'];
  if (!freeDomains.includes(domain)) score += 25;
  if (input.companyDomainMatch) score += 20;
  if (input.source === 'organic') score += 15;
  if (input.source === 'referral') score += 10;
  return Math.min(100, Math.max(0, score));
}

// ---- Video workspace (spec §6) -------------------------------------------

export const VIDEO_PROJECT_STAGES = [
  'brief',        // script + storyboard + content brief ready
  'provider_selected', // a provider chosen (local or remote)
  'generating',   // a generation job is in flight
  'generated',    // a real job succeeded — output artifact exists
  'published',    // published to a hosting provider
] as const;

export type VideoProjectStage = (typeof VIDEO_PROJECT_STAGES)[number];

export function validateVideoStageTransition(
  from: string,
  to: string
): { ok: boolean; reason?: string } {
  const fi = VIDEO_PROJECT_STAGES.indexOf(from as VideoProjectStage);
  const ti = VIDEO_PROJECT_STAGES.indexOf(to as VideoProjectStage);
  if (fi < 0) return { ok: false, reason: `invalid from stage: ${from}` };
  if (ti < 0) return { ok: false, reason: `invalid to stage: ${to}` };
  if (ti < fi) return { ok: false, reason: `cannot go backwards: ${from} → ${to}` };
  if (ti > fi + 1) return { ok: false, reason: `cannot skip stages: ${from} → ${to}` };
  return { ok: true };
}
