import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-middleware";
import { DEPARTMENTS_100 } from "@/lib/catalogs/departments-100";

/**
 * GET /api/v1/organisation/departments
 *   ?group=<group name>  filter by the 10 official groups
 *   ?q=<text>             case-insensitive name/description search
 *   ?page=&limit=         pagination (default limit 50, max 200)
 *
 * Returns the authoritative 100-department catalogue defined in
 * Section 4 of the ALO EDUCATION master prompt. Read-only — the
 * catalogue is the source of truth, not the database, so it is
 * always consistent across environments.
 */
export const GET = withAuth(
  async (request: Request) => {
    const url = new URL(request.url);
    const group = url.searchParams.get("group") || "";
    const q = url.searchParams.get("q") || "";
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

    let items = DEPARTMENTS_100;
    if (group) {
      items = items.filter((d) => d.group === group);
    }
    if (q) {
      const needle = q.toLowerCase();
      items = items.filter(
        (d) =>
          d.name.toLowerCase().includes(needle) ||
          d.description.toLowerCase().includes(needle) ||
          d.keySkills.some((s) => s.toLowerCase().includes(needle))
      );
    }

    const total = items.length;
    const start = (page - 1) * limit;
    const data = items.slice(start, start + limit);

    return NextResponse.json({
      data,
      groups: Array.from(new Set(DEPARTMENTS_100.map((d) => d.group))),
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
