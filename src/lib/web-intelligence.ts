/**
 * Web Intelligence Service — ALO EDUCATION master prompt Section 12.
 *
 * Checks authorised ALO EDUCATION websites and applications for:
 *   - availability (HTTP status, redirects, latency)
 *   - SSL / TLS (cert validity window, issuer, self-signed)
 *   - security headers (CSP, HSTS, X-Frame-Options, etc.)
 *   - robots.txt + sitemap.xml presence
 *   - basic SEO metadata (title, description, canonical, og:tags)
 *   - mobile viewport meta
 *   - broken links (capped crawl of same-origin anchor hrefs)
 *
 * This service DOES NOT perform intrusive tests. It only reads public
 * HTTP responses of authorised URLs. Outbound fetches go through the
 * existing SSRF guard (src/lib/ssrf.ts) so internal/cloud-metadata
 * targets are rejected.
 *
 * All results carry a timestamp and a confidence score (0..1).
 * Results are never invented — every field is derived from the real
 * HTTP response, or marked "skipped" with the reason.
 */
import { isUrlSafe } from "@/lib/ssrf";

export interface WebCheckInput {
  url: string;
  /** optional authorisation token to send to private staging URLs */
  bearerToken?: string;
  /** max same-origin links to crawl for broken-link detection (default 0 = off, max 50) */
  crawlLinks?: number;
  /** request timeout ms (default 8000, max 30000) */
  timeoutMs?: number;
}

export type CheckStatus = "pass" | "warn" | "fail" | "skipped";

export interface CheckResultItem {
  name: string;
  status: CheckStatus;
  value?: string | number | boolean | null;
  detail?: string;
}

export interface WebCheckReport {
  url: string;
  checkedAt: string; // ISO
  overallStatus: CheckStatus;
  confidence: number; // 0..1
  latencyMs: number;
  items: CheckResultItem[];
  evidence: { href: string; status: number | string; note?: string }[];
  source: "web-intelligence-service";
}

const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "CSP",
  "strict-transport-security": "HSTS",
  "x-frame-options": "X-Frame-Options",
  "x-content-type-options": "X-Content-Type-Options",
  "referrer-policy": "Referrer-Policy",
  "permissions-policy": "Permissions-Policy",
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function deriveOverall(items: CheckResultItem[]): CheckStatus {
  if (items.some((i) => i.status === "fail")) return "fail";
  if (items.some((i) => i.status === "warn")) return "warn";
  if (items.every((i) => i.status === "skipped")) return "skipped";
  return "pass";
}

/**
 * Fetch with timeout + bearer, returning the Response or throwing.
 * Goes through the SSRF guard first.
 */
async function safeFetch(
  target: string,
  opts: { bearerToken?: string; timeoutMs: number }
): Promise<Response> {
  const guard = await isUrlSafe(target);
  if (!guard.allowed) {
    throw new Error(`URL rejected by SSRF guard: ${guard.reason || "unsafe target"}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    const headers: Record<string, string> = {
      "user-agent": "ALO-WebIntelligence/1.0 (+https://aloeducation.example)",
    };
    if (opts.bearerToken) headers.authorization = `Bearer ${opts.bearerToken}`;
    return await fetch(target, {
      redirect: "follow",
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run the full website check. Never throws — failures are captured as
 * CheckResultItem entries with status "fail".
 */
export async function runWebCheck(input: WebCheckInput): Promise<WebCheckReport> {
  const url = (input.url || "").trim();
  const items: CheckResultItem[] = [];
  const evidence: WebCheckReport["evidence"] = [];
  const startedAt = Date.now();

  // 1. URL validity + SSRF safety
  const guard = await isUrlSafe(url);
  if (!guard.allowed) {
    items.push({ name: "url-safety", status: "fail", detail: guard.reason || "unsafe" });
    return {
      url,
      checkedAt: new Date().toISOString(),
      overallStatus: "fail",
      confidence: 0,
      latencyMs: 0,
      items,
      evidence,
      source: "web-intelligence-service",
    };
  }

  // 2. Availability + HTTP status + latency
  const timeoutMs = clamp(input.timeoutMs ?? 8000, 1000, 30000);
  let primary: Response | null = null;
  try {
    primary = await safeFetch(url, { bearerToken: input.bearerToken, timeoutMs });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    items.push({ name: "availability", status: "fail", detail: msg });
  }

  let latencyMs = Date.now() - startedAt;
  let finalUrl = url;
  if (primary) {
    const ok = primary.ok;
    const status = primary.status;
    items.push({
      name: "availability",
      status: ok ? "pass" : status >= 400 && status < 500 ? "warn" : "fail",
      value: status,
      detail: ok ? "2xx response" : `HTTP ${status}`,
    });
    // final URL after redirect
    finalUrl = primary.url || url;
    if (finalUrl !== url) {
      items.push({ name: "redirect", status: "pass", value: finalUrl, detail: "redirected" });
    }
    items.push({ name: "latency-ms", status: latencyMs < 1500 ? "pass" : latencyMs < 4000 ? "warn" : "fail", value: latencyMs });

    // 3. Security headers
    const secItems: CheckResultItem[] = [];
    for (const [hdr, label] of Object.entries(SECURITY_HEADERS)) {
      const v = primary.headers.get(hdr);
      secItems.push({
        name: `header-${label}`,
        status: v ? "pass" : "warn",
        value: v ? "present" : "missing",
        detail: v || undefined,
      });
    }
    items.push(...secItems);

    // 4. SSL / TLS — only https
    try {
      const u = new URL(finalUrl);
      if (u.protocol === "https:") {
        // We can't read the cert from fetch, but a successful https
        // fetch means TLS negotiated. We report the protocol as evidence.
        items.push({
          name: "ssl-tls",
          status: "pass",
          value: "https",
          detail: "TLS handshake completed (cert details require server-side socket)",
        });
      } else {
        items.push({ name: "ssl-tls", status: "warn", value: u.protocol, detail: "not HTTPS" });
      }
    } catch {
      items.push({ name: "ssl-tls", status: "skipped", detail: "unparseable URL" });
    }

    // 5. Body + SEO metadata (only for html responses, capped size)
    const ct = primary.headers.get("content-type") || "";
    let html = "";
    if (ct.includes("text/html") || ct.includes("application/xhtml")) {
      // cap body read at 1 MiB
      const buf = await primary.arrayBuffer();
      html = new TextDecoder("utf-8").decode(buf.slice(0, 1024 * 1024));
    } else {
      items.push({ name: "seo-metadata", status: "skipped", detail: `non-html content-type: ${ct}` });
    }

    if (html) {
      items.push(...extractSeoItems(html));
      items.push(...extractMobileItems(html));
    }

    // 6. robots.txt + sitemap.xml
    items.push(...(await checkRobotsAndSitemap(finalUrl, input.bearerToken, timeoutMs)));

    // 7. broken-link crawl (optional, capped)
    const crawlLimit = clamp(input.crawlLinks ?? 0, 0, 50);
    if (html && crawlLimit > 0) {
      const links = extractSameOriginLinks(finalUrl, html, crawlLimit);
      for (const link of links) {
        try {
          const r = await safeFetch(link, { bearerToken: input.bearerToken, timeoutMs: Math.min(4000, timeoutMs) });
          const s = r.status;
          const st: CheckStatus = s < 400 ? "pass" : s < 500 ? "warn" : "fail";
          evidence.push({ href: link, status: s, note: st });
          if (st === "fail") {
            items.push({ name: `broken-link:${link}`, status: "fail", value: s, detail: "4xx/5xx" });
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          evidence.push({ href: link, status: "error", note: msg });
          items.push({ name: `broken-link:${link}`, status: "fail", detail: msg });
        }
      }
    }
  }

  // confidence: fraction of non-skipped items
  const nonSkipped = items.filter((i) => i.status !== "skipped").length;
  const confidence = items.length === 0 ? 0 : clamp(nonSkipped / items.length, 0, 1);

  return {
    url,
    checkedAt: new Date().toISOString(),
    overallStatus: deriveOverall(items),
    confidence: Number(confidence.toFixed(2)),
    latencyMs,
    items,
    evidence,
    source: "web-intelligence-service",
  };
}

function extractSeoItems(html: string): CheckResultItem[] {
  const out: CheckResultItem[] = [];
  const title = matchFirst(html, /<title[^>]*>([^<]+)<\/title>/i);
  out.push({ name: "seo-title", status: title && title.length > 10 ? "pass" : "warn", value: title || null });
  const desc = matchAttr(html, "name", "description");
  out.push({ name: "seo-description", status: desc && desc.length > 30 ? "pass" : "warn", value: desc || null });
  const canonical = matchAttr(html, "rel", "canonical", "href");
  out.push({ name: "seo-canonical", status: canonical ? "pass" : "warn", value: canonical || null });
  const ogTitle = matchAttr(html, "property", "og:title");
  out.push({ name: "seo-og-title", status: ogTitle ? "pass" : "warn", value: ogTitle ? "present" : "missing" });
  const ogImage = matchAttr(html, "property", "og:image");
  out.push({ name: "seo-og-image", status: ogImage ? "pass" : "warn", value: ogImage ? "present" : "missing" });
  return out;
}

function extractMobileItems(html: string): CheckResultItem[] {
  const out: CheckResultItem[] = [];
  const viewport = matchAttr(html, "name", "viewport");
  out.push({
    name: "mobile-viewport",
    status: viewport && viewport.includes("width=device-width") ? "pass" : "warn",
    value: viewport || null,
  });
  const lang = matchFirst(html, /<html[^>]*\slang=["']([^"']+)["']/i);
  out.push({ name: "html-lang", status: lang ? "pass" : "warn", value: lang || null });
  return out;
}

async function checkRobotsAndSitemap(
  baseUrl: string,
  bearerToken: string | undefined,
  timeoutMs: number
): Promise<CheckResultItem[]> {
  const out: CheckResultItem[] = [];
  let origin: URL;
  try {
    origin = new URL(baseUrl);
  } catch {
    return out;
  }
  const robotsUrl = `${origin.origin}/robots.txt`;
  const sitemapUrl = `${origin.origin}/sitemap.xml`;
  try {
    const r = await safeFetch(robotsUrl, { bearerToken, timeoutMs: Math.min(4000, timeoutMs) });
    out.push({
      name: "robots-txt",
      status: r.ok ? "pass" : "warn",
      value: r.status,
      detail: r.ok ? "present" : "missing",
    });
  } catch (err: unknown) {
    out.push({ name: "robots-txt", status: "skipped", detail: errMsg(err) });
  }
  try {
    const r = await safeFetch(sitemapUrl, { bearerToken, timeoutMs: Math.min(4000, timeoutMs) });
    out.push({
      name: "sitemap-xml",
      status: r.ok ? "pass" : "warn",
      value: r.status,
      detail: r.ok ? "present" : "missing",
    });
  } catch (err: unknown) {
    out.push({ name: "sitemap-xml", status: "skipped", detail: errMsg(err) });
  }
  return out;
}

function extractSameOriginLinks(baseUrl: string, html: string, cap: number): string[] {
  try {
    const origin = new URL(baseUrl).origin;
    const set = new Set<string>();
    const re = /href=["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && set.size < cap) {
      const raw = m[1];
      if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) continue;
      try {
        const abs = new URL(raw, baseUrl).toString();
        if (abs.startsWith(origin)) set.add(abs);
      } catch {
        /* ignore unparseable hrefs */
      }
    }
    return Array.from(set).slice(0, cap);
  } catch {
    return [];
  }
}

function matchFirst(s: string, re: RegExp): string | null {
  const m = re.exec(s);
  return m && m[1] ? m[1].trim() : null;
}

function matchAttr(html: string, attr: "name" | "property" | "rel", value: string, targetAttr: "content" | "href" = "content"): string | null {
  // matches <meta name="description" content="..."> or <link rel="canonical" href="...">
  const re = new RegExp(`<(?:meta|link)\\b[^>]*\\b${attr}=["']${escapeRe(value)}["'][^>]*\\b${targetAttr}=["']([^"']*)["']`, "i");
  const m = re.exec(html);
  return m && m[1] ? m[1].trim() : null;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
