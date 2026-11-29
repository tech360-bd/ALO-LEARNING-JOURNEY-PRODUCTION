/**
 * Free-first ranking + catalog search/filter.
 *
 * Pure functions over the MarketplaceProvider shape — fully unit-testable
 * without MySQL. The ranker scores providers by ACTUAL usable free
 * features, never marketing claims (spec §2):
 *
 *   - completely free / open-source  → highest weight
 *   - free plan / free API / freemium → mid weight (usable, but limited)
 *   - free trial                      → treated like paid (NOT a free plan)
 *   - paid                            → low weight
 *   - unverified                      → low weight, flagged honestly
 *
 * Verification posture and priority also feed the score so a verified
 * open-source tool ranks above an unverified "free plan" claim.
 */
import {
  isGenuinelyFree,
  type MarketplaceCategory,
  type MarketplaceFreeStatus,
} from './marketplace-constants.ts';

export interface ProviderSeedRow {
  slug: string;
  name: string;
  summary?: string;
  website: string;
  docsUrl?: string;
  apiUrl?: string;
  category: string;
  categories?: string[];
  subcategories?: string[];
  b2b?: boolean;
  b2c?: boolean;
  freeStatus: string;
  freeFeatures?: string;
  freeApi?: boolean | null;
  oauthSupported?: boolean;
  webhookSupported?: boolean;
  apiKeySupported?: boolean;
  sdkSupported?: boolean;
  integrationMethod?: string;
  pricingSource?: string;
  lastVerifiedAt?: string;
  verificationStatus?: string;
  isLocalTool?: boolean;
  priority?: number;
  isEnabled?: boolean;
}

export interface RankedProvider extends ProviderSeedRow {
  /** Higher = better free-first match. */
  freeFirstScore: number;
  /** Convenience flag for UI badges. */
  genuinelyFree: boolean;
}

const FREE_STATUS_WEIGHT: Record<string, number> = {
  free: 100,
  open_source: 95,
  free_plan: 70,
  free_api: 65,
  freemium: 55,
  free_trial: 20, // NOT a free plan — ranked near paid
  paid: 10,
  unverified: 5,
};

const VERIFICATION_WEIGHT: Record<string, number> = {
  verified: 15,
  partially_verified: 8,
  unverified: 0,
};

/**
 * Compute the free-first score for a provider. Pure. Deterministic.
 */
export function freeFirstScore(p: ProviderSeedRow): number {
  const base = FREE_STATUS_WEIGHT[p.freeStatus] ?? 0;
  const verify = VERIFICATION_WEIGHT[p.verificationStatus || 'unverified'] ?? 0;
  // Lower priority number = higher rank (matches AiModelProvider.priority).
  const priorityBoost = Math.max(0, 50 - (p.priority ?? 100));
  // A small bonus when free features are actually described (evidence over claim).
  const evidenceBonus = p.freeFeatures && p.freeFeatures.length > 0 ? 5 : 0;
  return base + verify + priorityBoost + evidenceBonus;
}

/**
 * Rank a list of providers by free-first score (best first). Stable on
 * slug for ties.
 */
export function rankFreeFirst(providers: ProviderSeedRow[]): RankedProvider[] {
  const ranked = providers.map((p) => ({
    ...p,
    freeFirstScore: freeFirstScore(p),
    genuinelyFree: isGenuinelyFree(p.freeStatus),
  }));
  ranked.sort((a, b) => {
    if (b.freeFirstScore !== a.freeFirstScore) return b.freeFirstScore - a.freeFirstScore;
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });
  return ranked;
}

export interface CatalogSearchFilters {
  q?: string;
  category?: string;
  categories?: string[];
  freeStatus?: string;
  freeStatuses?: string[];
  /** When true, return only genuinely-free providers (not trial). */
  freeOnly?: boolean;
  b2b?: boolean;
  b2c?: boolean;
  oauthOnly?: boolean;
  webhookOnly?: boolean;
  apiKeyOnly?: boolean;
  localOnly?: boolean;
  product?: string;
  /** Limit results (default 100, max 500). */
  limit?: number;
  /** Offset for pagination. */
  offset?: number;
}

export interface CatalogSearchResult<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * Filter + search the provider catalog. Pure. Used by both the in-memory
 * seed catalog (for the public directory) and the DB-backed admin catalog.
 */
export function searchCatalog<T extends ProviderSeedRow>(
  providers: T[],
  filters: CatalogSearchFilters = {}
): CatalogSearchResult<T> {
  const limit = Math.min(500, Math.max(1, filters.limit ?? 100));
  const offset = Math.max(0, filters.offset ?? 0);

  let items = providers.slice();

  // Free-first filter (the spec's headline filter)
  if (filters.freeOnly) {
    items = items.filter((p) => isGenuinelyFree(p.freeStatus));
  }

  if (filters.freeStatus) {
    items = items.filter((p) => p.freeStatus === filters.freeStatus);
  }
  if (filters.freeStatuses && filters.freeStatuses.length > 0) {
    const set = new Set(filters.freeStatuses);
    items = items.filter((p) => set.has(p.freeStatus));
  }

  if (filters.category) {
    items = items.filter(
      (p) =>
        p.category === filters.category ||
        (p.categories || []).includes(filters.category!)
    );
  }
  if (filters.categories && filters.categories.length > 0) {
    const set = new Set(filters.categories);
    items = items.filter(
      (p) => set.has(p.category) || (p.categories || []).some((c) => set.has(c))
    );
  }

  if (filters.b2b === true) items = items.filter((p) => p.b2b === true);
  if (filters.b2c === true) items = items.filter((p) => p.b2c === true);
  if (filters.oauthOnly === true) items = items.filter((p) => p.oauthSupported === true);
  if (filters.webhookOnly === true) items = items.filter((p) => p.webhookSupported === true);
  if (filters.apiKeyOnly === true) items = items.filter((p) => p.apiKeySupported === true);
  if (filters.localOnly === true) items = items.filter((p) => p.isLocalTool === true);

  if (filters.q && filters.q.trim().length > 0) {
    const needle = filters.q.trim().toLowerCase();
    items = items.filter((p) => {
      const haystack = [
        p.name,
        p.slug,
        p.summary || '',
        p.category,
        ...(p.categories || []),
        ...(p.subcategories || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }

  const total = items.length;
  const data = items.slice(offset, offset + limit);
  return { data, total, limit, offset };
}

/**
 * Build the summary aggregates the dashboard tiles consume. Pure.
 */
export function catalogSummary(providers: ProviderSeedRow[]) {
  const byCategory: Record<string, number> = {};
  const byFreeStatus: Record<string, number> = {};
  let genuinelyFreeCount = 0;
  for (const p of providers) {
    byCategory[p.category] = (byCategory[p.category] || 0) + 1;
    byFreeStatus[p.freeStatus] = (byFreeStatus[p.freeStatus] || 0) + 1;
    if (isGenuinelyFree(p.freeStatus)) genuinelyFreeCount++;
  }
  return {
    total: providers.length,
    genuinelyFree: genuinelyFreeCount,
    byCategory,
    byFreeStatus,
  };
}
