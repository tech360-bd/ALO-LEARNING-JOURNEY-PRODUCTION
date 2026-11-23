import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-middleware";
import { SKILLS_REGISTRY } from "@/lib/catalogs/skills-registry";

/**
 * GET /api/v1/organisation/skills
 *   ?category=<category>  filter by one of the 8 skill categories
 *   ?q=<text>              case-insensitive search
 *   ?page=&limit=          pagination
 *
 * Read-only catalogue of the 50 skills in the ALO EDUCATION Central
 * Skills System (master prompt Section 6). Each skill carries its
 * description, tools, supported models, proficiency levels, the
 * permission required to assign it, and the capability test that
 * must pass before an agent/employee may claim it.
 */
export const GET = withAuth(
  async (request: Request) => {
    const url = new URL(request.url);
    const category = url.searchParams.get("category") || "";
    const q = url.searchParams.get("q") || "";
    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

    let items = SKILLS_REGISTRY;
    if (category) {
      items = items.filter((s) => s.category === category);
    }
    if (q) {
      const needle = q.toLowerCase();
      items = items.filter(
        (s) =>
          s.name.toLowerCase().includes(needle) ||
          s.description.toLowerCase().includes(needle) ||
          s.tools.some((t) => t.toLowerCase().includes(needle))
      );
    }

    const total = items.length;
    const start = (page - 1) * limit;
    const data = items.slice(start, start + limit);

    return NextResponse.json({
      data,
      categories: Array.from(new Set(SKILLS_REGISTRY.map((s) => s.category))),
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
