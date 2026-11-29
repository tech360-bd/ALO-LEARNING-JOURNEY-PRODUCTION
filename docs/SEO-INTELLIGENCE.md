# SEO Intelligence Engine (`src/lib/production/seo-intelligence.ts` + `seo-studio.ts`)

- **Technical SEO Crawler (`auditPublicUrlTechnicalSeo`):** SSRF-guarded (`isUrlSafe` + `fetchSafePublicUrl`) audit inspecting HTTP status, title/meta description lengths, canonical URL, `robots` meta, `robots.txt`, `sitemap.xml`, `<h1>` count, mobile viewport, image `alt` coverage, `hreflang`, and JSON-LD types (`VideoObject`, `Article`), linking to `/video-sitemap.xml`.
- **Content & Video SEO (`analyzeContentSeoIntelligence`):** Keyword cannibalization detection across `VideoSeoRecord`, explainable 0–100 metadata completeness scoring, private-until-approved `/watch/[slug]` pages, and honest status reporting for Google Search Console, GA4, YouTube Analytics, and IndexNow.
- **No Rank Guarantees:** Scores reflect metadata, schema, and crawlability only.
