# Social Capability Matrix (`src/lib/social/capability-matrix.ts`)

Extended `EXTENDED_SOCIAL_MATRIX` & `getFullSocialCapabilityReport()` inspect live DB `Integration` and `SocialAccount` rows and honestly report status across all 9 prioritized platforms:

1. **Facebook Pages & Reels** — Meta Graph API v25/v26 (`publishFacebookPageVideo`, `fetchFacebookVideoInsights`) — requires Meta App Review & `CREATE_CONTENT` Page task.
2. **Instagram Professional & Reels** — Meta Graph API v26 (`publishInstagramReel`) — requires Business/Creator account linked to Page & public HTTPS media URL.
3. **YouTube Shorts & Long-Form** — Data API v3 & Analytics API (`uploadYouTubeVideo`, `fetchYouTubeAnalytics`) — 10,000 units/day free quota; audit required for public visibility.
4. **LinkedIn Pages & Profiles** — `oauth_not_implemented` (org discovery only; Community Management API review required).
5. **Pinterest** — `oauth_not_implemented` (boards discovery only).
6. **X (Twitter)** — `restricted` (Free tier write-only, no read analytics).
7. **TikTok** — `provider_review_required` (unaudited clients capped at `SELF_ONLY` & 5 users/24h).
8. **Threads** — `catalog_only`.
9. **Telegram Bot & Channels** — `oauth_not_implemented` (uses `TELEGRAM_BOT_TOKEN` when configured).
