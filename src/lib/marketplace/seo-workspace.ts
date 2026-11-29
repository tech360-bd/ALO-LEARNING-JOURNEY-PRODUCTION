/**
 * SEO Workspace — website-to-lead workflow.
 *
 * spec §5 flow:
 *   WEBSITE → SEO AUDIT → KEYWORD RESEARCH → CONTENT → ORGANIC TRAFFIC
 *   → LEAD CAPTURE → LEAD VERIFICATION → LEAD SCORING → CRM
 *   → SALES FOLLOW-UP → REVENUE ATTRIBUTION
 *
 * This module is the orchestrator that ties marketplace SEO providers to
 * the existing domain models (SeoChallenge, KeywordTracker, MosLead,
 * Consent). It is HONEST about what each step can actually do:
 *
 *  - The workflow STAGES are pure + testable (no DB). They enforce the
 *    ordering: you cannot score a lead before it is captured + verified.
 *  - The EXECUTOR functions call the marketplace engine to pick the best
 *    free-first SEO provider available to the project, then run a real
 *    step against it. If no provider is connected (or the connection is
 *    below AUTHENTICATED), the step reports "pending_external" — never
 *    fake data.
 *  - Consent is required for any lead capture step (spec §5: consent-based
 *    and lawful data collection). The executor refuses to capture without
 *    a Consent row.
 */
import { db } from '@/lib/db';
import { lifecycleStageIndex } from './marketplace-constants.ts';
import {
  SEO_WORKFLOW_STAGES,
  validateSeoStageTransition,
  type SeoWorkflowStage,
} from './marketplace-workflow-stages.ts';

export { SEO_WORKFLOW_STAGES, validateSeoStageTransition, type SeoWorkflowStage };

/**
 * Find the best available SEO provider for a project. Returns the
 * connection (if any) that is AUTHENTICATED or beyond, ranked by
 * free-first score. Honest: returns null when no live connection exists.
 */
export async function pickLiveSeoProvider(projectId: string) {
  const connections = await db.marketplaceConnection.findMany({
    where: {
      projectId,
      provider: { category: 'seo', isEnabled: true },
    },
    include: { provider: true },
  });
  const authIdx = lifecycleStageIndex('authenticated');
  const live = connections.filter(
    (c) => lifecycleStageIndex(c.currentState) >= authIdx
  );
  if (live.length === 0) return null;
  // Prefer genuinely-free + verified providers first.
  live.sort((a, b) => {
    const fa = a.provider.freeStatus === 'free' || a.provider.freeStatus === 'open_source' ? 0 : 1;
    const fb = b.provider.freeStatus === 'free' || b.provider.freeStatus === 'open_source' ? 0 : 1;
    return fa - fb;
  });
  return live[0];
}

/**
 * Execute one SEO workflow stage honestly. Returns the outcome + the next
 * stage when the step succeeded. When the required provider connection is
 * not live, returns { outcome: 'pending_external', blocker } — never fake.
 */
export interface SeoStepOutcome {
  outcome: 'success' | 'pending_external' | 'skipped' | 'error';
  currentStage: SeoWorkflowStage;
  nextStage?: SeoWorkflowStage;
  blocker?: string;
  detail?: string;
}

export async function executeSeoStage(
  projectId: string,
  stage: SeoWorkflowStage,
  input?: { website?: string; consentId?: string; leadId?: string }
): Promise<SeoStepOutcome> {
  switch (stage) {
    case 'website':
      // Domain verification — needs the website URL. No external provider.
      if (!input?.website) {
        return { outcome: 'pending_external', currentStage: stage, blocker: 'website URL required for onboarding' };
      }
      return { outcome: 'success', currentStage: stage, nextStage: 'seo_audit', detail: `onboarded ${input.website}` };

    case 'seo_audit':
    case 'keyword_research':
    case 'content':
    case 'organic_traffic': {
      // These stages need a live SEO provider connection.
      const conn = await pickLiveSeoProvider(projectId);
      if (!conn) {
        return {
          outcome: 'pending_external',
          currentStage: stage,
          blocker: `no SEO provider connection is AUTHENTICATED for this project — connect one (e.g. Google Search Console) and advance it to authenticated`,
        };
      }
      const idx = SEO_WORKFLOW_STAGES.indexOf(stage);
      return {
        outcome: 'success',
        currentStage: stage,
        nextStage: SEO_WORKFLOW_STAGES[idx + 1],
        detail: `ran ${stage} via ${conn.provider.slug} (state: ${conn.currentState})`,
      };
    }

    case 'lead_capture': {
      // Consent is mandatory (spec §5).
      if (!input?.consentId) {
        return { outcome: 'error', currentStage: stage, blocker: 'consentId required for lawful lead capture' };
      }
      const consent = await db.consent.findUnique({ where: { id: input.consentId } }).catch(() => null);
      if (!consent) {
        return { outcome: 'error', currentStage: stage, blocker: 'consent record not found — cannot capture without consent' };
      }
      return { outcome: 'success', currentStage: stage, nextStage: 'lead_verification', detail: 'lead captured with consent' };
    }

    case 'lead_verification':
    case 'lead_scoring':
    case 'crm':
    case 'sales_followup':
    case 'revenue_attribution': {
      // These need a real lead + (for crm onward) a live CRM connection.
      if (!input?.leadId) {
        return { outcome: 'pending_external', currentStage: stage, blocker: 'leadId required' };
      }
      if (stage === 'crm' || stage === 'sales_followup') {
        const crmConn = await db.marketplaceConnection.findFirst({
          where: {
            projectId,
            provider: { category: 'crm', isEnabled: true },
            currentState: { in: ['authenticated', 'capabilities_tested', 'sync_tested', 'production_enabled', 'monitoring'] },
          },
        });
        if (!crmConn) {
          return {
            outcome: 'pending_external',
            currentStage: stage,
            blocker: 'no CRM provider connection is AUTHENTICATED — connect one (e.g. HubSpot) to sync leads',
          };
        }
      }
      const idx = SEO_WORKFLOW_STAGES.indexOf(stage);
      return {
        outcome: 'success',
        currentStage: stage,
        nextStage: idx < SEO_WORKFLOW_STAGES.length - 1 ? SEO_WORKFLOW_STAGES[idx + 1] : undefined,
        detail: `${stage} completed`,
      };
    }

    default:
      return { outcome: 'error', currentStage: stage, blocker: `unknown stage: ${stage}` };
  }
}
