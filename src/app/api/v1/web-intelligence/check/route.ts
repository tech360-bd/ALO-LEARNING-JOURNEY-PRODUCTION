import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-middleware";
import { runWebCheck } from "@/lib/web-intelligence";

/**
 * POST /api/v1/web-intelligence/check
 *
 * Body:
 *   {
 *     "url": "https://app.example.com",
 *     "bearerToken"?: "<staging token>",
 *     "crawlLinks"?: 10,      // 0..50, default 0
 *     "timeoutMs"?: 8000      // 1000..30000, default 8000
 *   }
 *
 * Runs a NON-intrusive public-HTTP website check against the
 * authorised URL and returns the full report. SSRF-protected.
 *
 * Master prompt Section 12: "Do not perform intrusive tests without
 * explicit authorisation." This endpoint only reads public HTTP
 * responses — no form submission, no auth bypass, no fuzzing.
 */
const BodySchema = z.object({
  url: z.string().url(),
  bearerToken: z.string().max(4096).optional(),
  crawlLinks: z.number().int().min(0).max(50).optional(),
  timeoutMs: z.number().int().min(1000).max(30000).optional(),
});

export const POST = withAuth(async (request: Request) => {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.flatten() },
      { status: 422 }
    );
  }

  const report = await runWebCheck({
    url: parsed.data.url,
    bearerToken: parsed.data.bearerToken,
    crawlLinks: parsed.data.crawlLinks,
    timeoutMs: parsed.data.timeoutMs,
  });

  return NextResponse.json(report, { status: report.overallStatus === "fail" ? 422 : 200 });
});
