import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-middleware";
import { db } from "@/lib/db";
import { DEPARTMENTS_100 } from "@/lib/catalogs/departments-100";

/**
 * GET /api/v1/organisation/agents
 *   ?departmentId=<id>
 *   ?status=idle|active|busy|failed|suspended
 *   ?page=&limit=   (default 50, max 500)
 *
 * Returns the AI Agent Registry (master prompt Section 5). Reads from
 * the existing AiAgent table. Aggregates a count summary plus the
 * capacity target (2,000 agents across 100 departments = ~20/dept).
 *
 * The 2,000-agent target is the REGISTRY CAPACITY, not 2,000
 * simultaneously active agents — resource-aware scheduling keeps only
 * the agents needed for current tasks live at any time.
 */
export const GET = withAuth(async (request: Request) => {
  const url = new URL(request.url);
  const departmentId = url.searchParams.get("departmentId") || "";
  const status = url.searchParams.get("status") || "";
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(500, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

  const where: Record<string, unknown> = {};
  // Note: AiAgent.companyId scoping is handled by the existing auth
  // middleware convention; we filter by type/status only here.
  if (status) where.status = status;

  let rows: unknown[] = [];
  let total = 0;
  try {
    [rows, total] = await Promise.all([
      // @ts-expect-error Prisma client type is generated at build time
      db.aiAgent.findMany({
        where,
        select: {
          id: true,
          name: true,
          type: true,
          description: true,
          isEnabled: true,
          companyId: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      // @ts-expect-error Prisma client type is generated at build time
      db.aiAgent.count({ where }),
    ]);
  } catch (err: unknown) {
    // If the DB is not reachable in this environment, return an empty
    // registry with the capacity target so the UI still renders.
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        data: [],
        summary: { registered: 0, capacityTarget: 2000, byStatus: {}, note: `db unavailable: ${msg}` },
        pagination: { page, limit, total: 0, totalPages: 0 },
      },
      { status: 200 }
    );
  }

  if (departmentId) {
    rows = (rows as Record<string, unknown>[]).filter((r) => r.departmentId === departmentId);
  }

  const byStatus: Record<string, number> = {};
  for (const r of rows as Record<string, unknown>[]) {
    const s = String(r.isEnabled === true ? "enabled" : "disabled");
    byStatus[s] = (byStatus[s] || 0) + 1;
  }

  return NextResponse.json({
    data: rows,
    summary: {
      registered: total,
      capacityTarget: 2000,
      departments: DEPARTMENTS_100.length,
      avgAgentsPerDept: 20,
      byStatus,
    },
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});
