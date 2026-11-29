/**
 * Marketplace & Business Marketplace — canonical constants.
 *
 * Single source of truth for the 12 categories (A–L), the 8 free-first
 * classification buckets, the 9-stage integration lifecycle, and the ALO
 * Labs product codes for universal project reuse.
 *
 * Every value here is also referenced from prisma/schema.prisma comments,
 * the seed data (marketplace-seed.ts), the lifecycle state machine
 * (marketplace-lifecycle.ts) and the free-first ranker
 * (marketplace-free-first.ts). Keep them in sync.
 *
 * NOTHING here is invented: the category list and free-status buckets are
 * the exact ones from the marketplace specification.
 */

// ---- 12 categories (spec §1 A–L) -----------------------------------------

export const MARKETPLACE_CATEGORIES = [
  'seo',          // A. SEO, AEO, GEO and Website Growth
  'lead_gen',     // B. Lead Generation and Prospecting
  'video',        // C. Video Creation and Video Marketing
  'social',       // D. Social Media Management
  'content',      // E. Content and Creative Production
  'email',        // F. Email and Communication Marketing
  'crm',          // G. CRM and Sales
  'ads',          // H. Advertising and Performance Marketing
  'ecommerce',    // I. E-commerce and Marketplace
  'automation',   // J. Automation, Analytics and Business Intelligence
  'support',      // K. Customer Support and Conversational AI
  'business',     // L. Additional Business Tools
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<MarketplaceCategory, string> = {
  seo: 'SEO, AEO, GEO & Website Growth',
  lead_gen: 'Lead Generation & Prospecting',
  video: 'Video Creation & Marketing',
  social: 'Social Media Management',
  content: 'Content & Creative Production',
  email: 'Email & Communication Marketing',
  crm: 'CRM & Sales',
  ads: 'Advertising & Performance Marketing',
  ecommerce: 'E-commerce & Marketplace',
  automation: 'Automation, Analytics & BI',
  support: 'Customer Support & Conversational AI',
  business: 'Additional Business Tools',
};

// ---- 8 free-first classification buckets (spec §2) -----------------------
//
// "free_trial" is NEVER treated as a free plan — the ranker gives it the
// same weight as "paid". This is the explicit anti-marketing-claim rule.

export const MARKETPLACE_FREE_STATUS = [
  'free',          // 1. Completely free
  'open_source',   // 2. Open source / self-hosted
  'free_plan',     // 3. Free plan available
  'free_api',      // 4. Free API quota available
  'freemium',      // 5. Free limited features
  'free_trial',    // 6. Free trial only (NOT a free plan)
  'paid',          // 7. Paid only
  'unverified',    // 8. Pricing or free status unverified
] as const;

export type MarketplaceFreeStatus = (typeof MARKETPLACE_FREE_STATUS)[number];

export const FREE_STATUS_LABELS: Record<MarketplaceFreeStatus, string> = {
  free: 'Completely free',
  open_source: 'Open source / self-hosted',
  free_plan: 'Free plan available',
  free_api: 'Free API quota',
  freemium: 'Free limited features',
  free_trial: 'Free trial only',
  paid: 'Paid only',
  unverified: 'Unverified',
};

/** True when the bucket represents genuinely usable free access (not trial). */
export function isGenuinelyFree(status: string): boolean {
  return (
    status === 'free' ||
    status === 'open_source' ||
    status === 'free_plan' ||
    status === 'free_api' ||
    status === 'freemium'
  );
}

// ---- 9-stage integration lifecycle (spec §4) -----------------------------

export const MARKETPLACE_LIFECYCLE_STAGES = [
  'discovered',           // entry — catalog row exists, nothing configured
  'verified',             // official links + docs verified by an admin
  'configured',           // integration method chosen + params filled
  'credentials_connected',// credentials stored encrypted (vault) — not yet tested
  'authenticated',        // a real auth handshake (OAuth/API) succeeded
  'capabilities_tested',  // provider capabilities enumerated successfully
  'sync_tested',          // a real data sync round-trip succeeded
  'production_enabled',   // admin promoted the connection to production
  'monitoring',           // health checks running + alerts wired
] as const;

export type MarketplaceLifecycleStage =
  (typeof MARKETPLACE_LIFECYCLE_STAGES)[number];

export const LIFECYCLE_STAGE_LABELS: Record<MarketplaceLifecycleStage, string> = {
  discovered: 'Discovered',
  verified: 'Verified',
  configured: 'Configured',
  credentials_connected: 'Credentials connected',
  authenticated: 'Authenticated',
  capabilities_tested: 'Capabilities tested',
  sync_tested: 'Sync tested',
  production_enabled: 'Production enabled',
  monitoring: 'Monitoring',
};

/** Index of a stage in the lifecycle (0-based). -1 for invalid. */
export function lifecycleStageIndex(stage: string): number {
  return MARKETPLACE_LIFECYCLE_STAGES.indexOf(stage as MarketplaceLifecycleStage);
}

/** Whether a connection is "live" (a real handshake succeeded). */
export function isConnectionLive(stage: string): boolean {
  const idx = lifecycleStageIndex(stage);
  return idx >= lifecycleStageIndex('authenticated');
}

// ---- Integration methods (spec §4) ---------------------------------------

export const MARKETPLACE_INTEGRATION_METHODS = [
  'oauth',         // OAuth 2.0
  'api_key',       // API keys
  'webhook',       // inbound webhooks
  'sdk',           // official SDKs
  'adapter',       // API adapters
  'import_export', // import/export
  'csv',           // CSV integration
  'local',         // local execution (FFmpeg, OBS, Shotcut)
  'manual',        // manual handoff when APIs are unavailable
] as const;

export type MarketplaceIntegrationMethod =
  (typeof MARKETPLACE_INTEGRATION_METHODS)[number];

// ---- ALO Labs products (spec §8 — universal project reuse) ---------------

export const MARKETPLACE_PRODUCTS = [
  'marketingos',
  'friendconnect',
  'agentos',
  'aloapi',
  'education',
  'custom',
] as const;

export type MarketplaceProduct = (typeof MARKETPLACE_PRODUCTS)[number];

// ---- Audit actions --------------------------------------------------------

export const MARKETPLACE_AUDIT_ACTIONS = [
  'provider_add',
  'provider_edit',
  'provider_verify',
  'provider_delete',
  'access_grant',
  'access_revoke',
  'connection_advance',
  'connection_test',
  'connection_revoke',
  'credential_rotate',
  'import_catalog',
  'export_catalog',
  'project_create',
  'project_update',
] as const;

// ---- Validation helpers ---------------------------------------------------

export function isValidCategory(c: string): c is MarketplaceCategory {
  return (MARKETPLACE_CATEGORIES as readonly string[]).includes(c);
}

export function isValidFreeStatus(s: string): s is MarketplaceFreeStatus {
  return (MARKETPLACE_FREE_STATUS as readonly string[]).includes(s);
}

export function isValidLifecycleStage(s: string): s is MarketplaceLifecycleStage {
  return (MARKETPLACE_LIFECYCLE_STAGES as readonly string[]).includes(s);
}

export function isValidProduct(p: string): p is MarketplaceProduct {
  return (MARKETPLACE_PRODUCTS as readonly string[]).includes(p);
}

export function isValidIntegrationMethod(m: string): m is MarketplaceIntegrationMethod {
  return (MARKETPLACE_INTEGRATION_METHODS as readonly string[]).includes(m);
}
