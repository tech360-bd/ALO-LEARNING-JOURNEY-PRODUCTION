import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-middleware";
import { INTEGRATION_REGISTRY_ALL } from "@/lib/catalogs/shared-integration-registry";

/**
 * GET /api/v1/integrations/registry
 *   ?category=<category>     one of the 17 repo categories
 *   ?status=<status>          candidate | audited | selected | installed | optional | deferred
 *   ?commercialUse=allowed     filter by commercial-use posture
 *   ?source=master|shared|all filter by registry source (default all)
 *   ?q=<text>                  name/description search
 *   ?page=&limit=               pagination (default 100, max 500)
 *
 * Returns the GitHub Integration Manager catalogue: the master-prompt
 * 117 repos (Sections 9 + 10) PLUS the 14 user-shared, GitHub-verified
 * repos = 131 total. Read-only; this is the candidate integration matrix
 * that operators audit before installation.
 */
export const GET = withAuth(
  async (request: Request) => {
    const url = new URL(request.url);
    const category = url.searchParams.get("category") || "";
    const status = url.searchParams.get("status") || "";
    const commercialUse = url.searchParams.get("commercialUse") || "";
    const source = url.searchParams.get("source") || "all";
    const q = url.searchParams.get("q") || "";
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(500, Math.max(1, parseInt(url.searchParams.get("limit") || "100", 10)));

    let items = INTEGRATION_REGISTRY_ALL;
    // source filter: master = ids 1..117, shared = ids 118..131
    if (source === "master") items = items.filter((r) => r.id <= 117);
    if (source === "shared") items = items.filter((r) => r.id >= 118);
    if (category) items = items.filter((r) => r.category === category);
    if (status) items = items.filter((r) => r.integrationStatus === status);
    if (commercialUse) items = items.filter((r) => r.commercialUse === commercialUse);
    if (q) {
      const needle = q.toLowerCase();
      items = items.filter(
        (r) =>
          r.name.toLowerCase().includes(needle) ||
          r.description.toLowerCase().includes(needle) ||
          r.repo.toLowerCase().includes(needle)
      );
    }

    const total = items.length;
    const start = (page - 1) * limit;
    const data = items.slice(start, start + limit);

    // Summary aggregates for the Integration Manager dashboard tile
    const summary = {
      total: INTEGRATION_REGISTRY_ALL.length,
      masterCount: INTEGRATION_REGISTRY_ALL.filter((r) => r.id <= 117).length,
      sharedCount: INTEGRATION_REGISTRY_ALL.filter((r) => r.id >= 118).length,
      byStatus: groupCounts(INTEGRATION_REGISTRY_ALL, (r) => r.integrationStatus),
      byCategory: groupCounts(INTEGRATION_REGISTRY_ALL, (r) => r.category),
      commercialUseAllowed: INTEGRATION_REGISTRY_ALL.filter((r) => r.commercialUse === "allowed").length,
      commercialUseRestricted: INTEGRATION_REGISTRY_ALL.filter((r) => r.commercialUse === "restricted").length,
      commercialUseUnknown: INTEGRATION_REGISTRY_ALL.filter((r) => r.commercialUse === "unknown").length,
    };

    return NextResponse.json({
      data,
      summary,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  },
  { allowPublic: true }
);

function groupCounts<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = key(item);
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}
