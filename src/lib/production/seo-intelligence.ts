import { db } from "@/lib/db";
import { fetchSafePublicUrl, isUrlSafe } from "@/lib/ssrf";

export interface TechnicalSeoAuditResult {
  url: string;
  checkedAt: string;
  reachable: boolean;
  httpStatus: number;
  finalUrl: string;
  title: string | null;
  titleLength: number;
  metaDescription: string | null;
  metaDescriptionLength: number;
  canonicalUrl: string | null;
  robotsMeta: string | null;
  h1Count: number;
  hasViewportMeta: boolean;
  hasHreflang: boolean;
  jsonLdTypes: string[];
  totalImages: number;
  imagesMissingAlt: number;
  robotsTxtReachable: boolean | null;
  sitemapReachable: boolean | null;
  videoSitemapPath: string;
  issues: string[];
  passedChecks: string[];
}

export async function auditPublicUrlTechnicalSeo(rawUrl: string): Promise<TechnicalSeoAuditResult> {
  const checkedAt = new Date().toISOString();
  const safe = await isUrlSafe(rawUrl);
  if (!safe) {
    return {
      url: rawUrl,
      checkedAt,
      reachable: false,
      httpStatus: 0,
      finalUrl: rawUrl,
      title: null,
      titleLength: 0,
      metaDescription: null,
      metaDescriptionLength: 0,
      canonicalUrl: null,
      robotsMeta: null,
      h1Count: 0,
      hasViewportMeta: false,
      hasHreflang: false,
      jsonLdTypes: [],
      totalImages: 0,
      imagesMissingAlt: 0,
      robotsTxtReachable: null,
      sitemapReachable: null,
      videoSitemapPath: "/video-sitemap.xml",
      issues: ["URL rejected by SSRF guard (must be a public HTTP/HTTPS address)."],
      passedChecks: [],
    };
  }

  try {
    const res = await fetchSafePublicUrl(rawUrl, { timeoutMs: 12_000 });
    const html = new TextDecoder().decode(res.body);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : null;
    const descMatch =
      html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
      html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i);
    const metaDescription = descMatch ? descMatch[1].trim() : null;
    const canonicalMatch =
      html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i) ||
      html.match(/<link[^>]*href=["']([^"']*)["'][^>]*rel=["']canonical["']/i);
    const canonicalUrl = canonicalMatch ? canonicalMatch[1].trim() : null;
    const robotsMatch = html.match(/<meta[^>]*name=["']robots["'][^>]*content=["']([^"']*)["']/i);
    const robotsMeta = robotsMatch ? robotsMatch[1].trim() : null;
    const h1Count = [...html.matchAll(/<h1\b/gi)].length;
    const hasViewportMeta = /<meta[^>]*name=["']viewport["']/i.test(html);
    const hasHreflang = /hreflang=["'][a-z-]+["']/i.test(html);

    const jsonLdTypes: string[] = [];
    for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]) as { "@type"?: string };
        if (typeof parsed["@type"] === "string") jsonLdTypes.push(parsed["@type"]);
      } catch {
        // Ignore malformed JSON-LD snippet
      }
    }

    const imgs = [...html.matchAll(/<img\b([^>]*)>/gi)];
    const imagesMissingAlt = imgs.filter((m) => !/\balt=["'][^"']+["']/i.test(m[1])).length;

    const parsedUrl = new URL(rawUrl);
    const robotsTxtReachable = await fetchSafePublicUrl(`${parsedUrl.origin}/robots.txt`, { timeoutMs: 5_000 })
      .then((r) => r.status >= 200 && r.status < 400)
      .catch(() => false);
    const sitemapReachable = await fetchSafePublicUrl(`${parsedUrl.origin}/sitemap.xml`, { timeoutMs: 5_000 })
      .then((r) => r.status >= 200 && r.status < 400)
      .catch(() => false);

    const issues: string[] = [];
    const passedChecks: string[] = [];

    if (res.status >= 200 && res.status < 300) passedChecks.push(`HTTP ${res.status} indexable response`);
    else issues.push(`Non-200 HTTP status: ${res.status}`);

    if (!title) issues.push("Missing <title> tag.");
    else if (title.length < 20 || title.length > 70) issues.push(`Title length ${title.length} chars (recommended 20–70).`);
    else passedChecks.push(`Title length optimal (${title.length} chars)`);

    if (!metaDescription) issues.push("Missing <meta name='description'>.");
    else if (metaDescription.length < 60 || metaDescription.length > 165) issues.push(`Meta description ${metaDescription.length} chars (recommended 60–165).`);
    else passedChecks.push(`Meta description optimal (${metaDescription.length} chars)`);

    if (!canonicalUrl) issues.push("Missing canonical link tag.");
    else passedChecks.push("Canonical URL present");

    if (h1Count !== 1) issues.push(`Expected 1 <h1> heading; found ${h1Count}.`);
    else passedChecks.push("Single <h1> heading verified");

    if (!hasViewportMeta) issues.push("Missing mobile viewport meta tag.");
    else passedChecks.push("Mobile viewport meta present");

    if (imagesMissingAlt > 0) issues.push(`${imagesMissingAlt} image(s) missing descriptive alt attributes.`);
    else if (imgs.length > 0) passedChecks.push("All images have alt attributes");

    if (robotsMeta && /noindex/i.test(robotsMeta)) issues.push(`Page carries noindex directive: ${robotsMeta}`);
    if (!robotsTxtReachable) issues.push("robots.txt unreachable or missing.");
    else passedChecks.push("robots.txt reachable");
    if (!sitemapReachable) issues.push("sitemap.xml unreachable or missing.");
    else passedChecks.push("sitemap.xml reachable");

    return {
      url: rawUrl,
      checkedAt,
      reachable: true,
      httpStatus: res.status,
      finalUrl: res.url || rawUrl,
      title,
      titleLength: title?.length ?? 0,
      metaDescription,
      metaDescriptionLength: metaDescription?.length ?? 0,
      canonicalUrl,
      robotsMeta,
      h1Count,
      hasViewportMeta,
      hasHreflang,
      jsonLdTypes,
      totalImages: imgs.length,
      imagesMissingAlt,
      robotsTxtReachable,
      sitemapReachable,
      videoSitemapPath: "/video-sitemap.xml",
      issues,
      passedChecks,
    };
  } catch (err) {
    return {
      url: rawUrl,
      checkedAt,
      reachable: false,
      httpStatus: 0,
      finalUrl: rawUrl,
      title: null,
      titleLength: 0,
      metaDescription: null,
      metaDescriptionLength: 0,
      canonicalUrl: null,
      robotsMeta: null,
      h1Count: 0,
      hasViewportMeta: false,
      hasHreflang: false,
      jsonLdTypes: [],
      totalImages: 0,
      imagesMissingAlt: 0,
      robotsTxtReachable: null,
      sitemapReachable: null,
      videoSitemapPath: "/video-sitemap.xml",
      issues: [err instanceof Error ? err.message : "Page fetch failed"],
      passedChecks: [],
    };
  }
}

export async function analyzeContentSeoIntelligence() {
  const [seoRecords, integrations] = await Promise.all([
    db.videoSeoRecord.findMany({
      include: { project: { select: { id: true, title: true, language: true, stage: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    db.integration.findMany({
      where: { provider: { in: ["google", "youtube"] }, status: "connected" },
      select: { provider: true, lastValidatedAt: true },
    }),
  ]);

  // Keyword cannibalization detection across stored VideoSeoRecord targets
  const kwGroups = new Map<string, Array<{ projectId: string; title: string; watchSlug: string | null }>>();
  for (const r of seoRecords) {
    const key = r.primaryKeyword.trim().toLowerCase();
    const list = kwGroups.get(key) ?? [];
    list.push({ projectId: r.projectId, title: r.project.title, watchSlug: r.watchSlug });
    kwGroups.set(key, list);
  }
  const cannibalizationWarnings = [...kwGroups.entries()]
    .filter(([, pages]) => pages.length > 1)
    .map(([keyword, pages]) => ({ keyword, duplicateCount: pages.length, pages }));

  const connectedProviders = new Set(integrations.map((i) => i.provider));

  return {
    checkedAt: new Date().toISOString(),
    totalVideoSeoPages: seoRecords.length,
    publicWatchPages: seoRecords.filter((r) => r.isPublic).length,
    avgSeoScore:
      seoRecords.length > 0
        ? Math.round(seoRecords.reduce((s, r) => s + r.totalScore, 0) / seoRecords.length)
        : 0,
    cannibalizationWarnings,
    integrationsStatus: [
      {
        provider: "Google Search Console",
        status: connectedProviders.has("google") ? "connected" : "not_connected",
        note: connectedProviders.has("google") ? "OAuth ready for query sync" : "Requires Google OAuth client connection",
      },
      {
        provider: "Google Analytics 4",
        status: connectedProviders.has("google") ? "connected" : "not_connected",
        note: connectedProviders.has("google") ? "OAuth ready" : "Requires Google OAuth client connection",
      },
      {
        provider: "YouTube Analytics",
        status: connectedProviders.has("youtube") || connectedProviders.has("google") ? "connected" : "not_connected",
        note: "10,000 quota units/day free when connected",
      },
      {
        provider: "Bing Webmaster / IndexNow",
        status: process.env.INDEXNOW_KEY ? "configured" : "not_configured",
        note: process.env.INDEXNOW_KEY ? "IndexNow key present" : "Set INDEXNOW_KEY to ping Bing/IndexNow on new public watch pages",
      },
    ],
    honestyNote: "SEO scores measure metadata, schema, and crawlability only; search rankings or first-page placement are never guaranteed.",
  };
}
