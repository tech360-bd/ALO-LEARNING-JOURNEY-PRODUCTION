import { NextResponse } from "next/server";
import { requireOwnerOrResponse } from "@/lib/auth";
import {
  DEFAULT_TREND_SOURCES,
  discoverAudienceIntelligence,
  getTrendCategories,
  listTrendOpportunities,
  promoteTrendToProductionProject,
  runRealTimeTrendResearch,
  updateTrendCategories,
} from "@/lib/production/trend-research";

export async function GET() {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const [categories, opportunities] = await Promise.all([
    getTrendCategories(),
    listTrendOpportunities(40),
  ]);

  return NextResponse.json({
    categories,
    sourcesConfigured: DEFAULT_TREND_SOURCES,
    opportunities,
  });
}

export async function POST(req: Request) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }

  if (body.action === "discover") {
    const result = await runRealTimeTrendResearch({
      region: typeof body.region === "string" ? body.region : "BD",
      customFeedUrls: Array.isArray(body.customFeedUrls)
        ? body.customFeedUrls.filter((u: unknown): u is string => typeof u === "string")
        : undefined,
      queryFilter: typeof body.queryFilter === "string" ? body.queryFilter : undefined,
    });
    return NextResponse.json(result);
  }

  if (body.action === "update_categories") {
    if (!Array.isArray(body.categories)) {
      return NextResponse.json({ error: "categories array is required." }, { status: 400 });
    }
    const categories = await updateTrendCategories(
      body.categories.filter((c: unknown): c is string => typeof c === "string")
    );
    return NextResponse.json({ categories });
  }

  if (body.action === "promote") {
    if (typeof body.opportunityId !== "string" || !body.opportunityId.trim()) {
      return NextResponse.json({ error: "opportunityId is required." }, { status: 400 });
    }
    const promoted = await promoteTrendToProductionProject({
      opportunityId: body.opportunityId.trim(),
      language: typeof body.language === "string" ? body.language : "bn",
      format: typeof body.format === "string" ? body.format : "short_15_30",
    });
    return NextResponse.json(promoted, { status: 201 });
  }

  if (body.action === "audience_intelligence") {
    const audience = await discoverAudienceIntelligence({
      segment: typeof body.segment === "string" ? body.segment : undefined,
      customFeedUrls: Array.isArray(body.customFeedUrls)
        ? body.customFeedUrls.filter((u: unknown): u is string => typeof u === "string")
        : undefined,
    });
    return NextResponse.json(audience);
  }

  return NextResponse.json({ error: `Unsupported action: ${body.action}` }, { status: 400 });
}
