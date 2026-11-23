import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-middleware";
import { db } from "@/lib/db";
import { DEPARTMENTS_100 } from "@/lib/catalogs/departments-100";

/**
 * GET /api/v1/organisation/employees
 *   ?status=idle|active|busy|failed|suspended
 *   ?page=&limit=   (default 50, max 500)
 *
 * Returns the AI Employee Registry (master prompt Section 5). Reads
 * from the existing AgentEmployee table. The 6 job levels (Junior AI
 * Employee → AI Director) and span-of-control come from the workforce
 * engine.
 *
 * The 2,000-employee target is the REGISTRY CAPACITY, not 2,000
 * simultaneously active employees.
 */
export const GET = withAuth(async (request: Request) => {
  const url = new URL(request.url);
  const status = url.searchParams.get("status") || "";
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(500, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

  const where: Record<string, unknown> = {};
  if (status) where.status = status;

  let rows: unknown[] = [];
  let total = 0;
  try {
    [rows, total] = await Promise.all([
      // @ts-expect-error Prisma client type is generated at build time
      db.agentEmployee.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      // @ts-expect-error Prisma client type is generated at build time
      db.agentEmployee.count({ where }),
    ]);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        data: [],
        summary: { registered: 0, capacityTarget: 2000, note: `db unavailable: ${msg}` },
        pagination: { page, limit, total: 0, totalPages: 0 },
      },
      { status: 200 }
    );
  }

  const byStatus: Record<string, number> = {};
  for (const r of rows as Record<string, unknown>[]) {
    const s = String(r.status || "idle");
    byStatus[s] = (byStatus[s] || 0) + 1;
  }

  return NextResponse.json({
    data: rows,
    summary: {
      registered: total,
      capacityTarget: 2000,
      departments: DEPARTMENTS_100.length,
      jobLevels: [
        "Junior AI Employee",
        "AI Specialist",
        "Senior AI Specialist",
        "AI Team Leader",
        "AI Department Manager",
        "AI Director",
      ],
      byStatus,
    },
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});
