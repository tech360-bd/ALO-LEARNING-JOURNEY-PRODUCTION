# Trend Research Sources & Scoring (`src/lib/production/trend-research.ts`)

- **Accessible Sources Checked at Runtime:**
  - Google Trends RSS (`BD`, `GB`) via `fetchAndParseFeed` (`src/lib/feed-parser.ts`) + SSRF guard (`isUrlSafe`).
  - Official institutional RSS/Atom feeds (GOV.UK Student Visa Atom, BBC Education RSS, plus admin-supplied public RSS/Atom URLs).
  - Internal ALO Website SEO (`VideoSeoRecord`) and **aggregated non-PII** Admissions CRM counts (`Lead.targetCountry`, `Lead.courseInterest` groupBy only — zero student/parent PII).
  - Connected Google Search Console, Google Analytics 4, YouTube Data API v3, and Meta Creator status checks (`not_connected` reported honestly when OAuth is absent).
- **16 Admin-Configurable Categories:** Study abroad, International student admissions, Student visa updates, Scholarships & funding, UK/Australia/Canada/Europe education, University admission deadlines, IELTS/English prep, AI in education, Career & employability, International student opportunities, Student success stories, Education policy changes, Seasonal & current affairs.
- **Transparent 9-Factor Score (`scoreTrendCandidate`):** `freshness`, `searchDemand`, `growth`, `audienceRelevance`, `platformOpportunity`, `competition`, `accuracy`, `contentOpportunity`, `expiry`, classified as `breaking_time_sensitive`, `rising`, `consistently_relevant`, `seasonal`, `declining`, or `unverified_needs_research`.
