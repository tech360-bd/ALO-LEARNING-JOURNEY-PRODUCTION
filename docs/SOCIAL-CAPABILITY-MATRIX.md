# Social Capability Matrix & OAuth Lifecycle

Extended `EXTENDED_SOCIAL_MATRIX` & `getFullSocialCapabilityReport()` inspect live DB `Integration` and `SocialAccount` rows and honestly report status across all 9 prioritized platforms:

1. **Facebook Pages & Reels** — Meta Graph API v25/v26 (`publishFacebookPageVideo`, `publishFacebookInsights` / `fetchFacebookVideoInsights`) — requires Meta App Review & `CREATE_CONTENT` Page task.
2. **Instagram Professional & Reels** — Meta Graph API v26 (`publishInstagramReel`) — requires Business/Creator account linked to Page & public HTTPS media URL.
3. **YouTube Shorts & Long-Form** — Data API v3 & Analytics API (`uploadYouTubeVideo`, `fetchYouTubeAnalytics`) — 10,000 units/day free quota; audit required for public visibility.
4. **LinkedIn Pages & Profiles** — `oauth_not_implemented` (org discovery only; Community Management API review required).
5. **Pinterest** — `oauth_not_implemented` (boards discovery only).
6. **X (Twitter)** — `restricted` (Free tier write-only, no read analytics).
7. **TikTok** — `provider_review_required` (unaudited clients capped at `SELF_ONLY` & 5 users/24h).
8. **Threads** — `catalog_only`.
9. **Telegram Bot & Channels** — `oauth_not_implemented` (uses `TELEGRAM_BOT_TOKEN` when configured).

## Google & Integration OAuth Lifecycle (`src/lib/oauth-lifecycle.ts`)

- **Authorization (`POST /api/v1/integrations/[provider]/authorize`):** PKCE S256 + 256-bit single-use `OAuthState` (10-min TTL). Google/YouTube requests include `access_type=offline`, `prompt=consent`, and `include_granted_scopes=true` so refresh tokens are issued.
- **Callback (`GET /api/v1/integrations/[provider]/callback`):** Atomically claims `OAuthState`, exchanges authorization code, and encrypts `access_token` + `refresh_token` in `IntegrationSecret` via AES-256-GCM (`src/lib/vault.ts`).
- **Refresh (`POST /api/v1/integrations/[provider]/connections/[connectionId]/refresh`):** Tenant-isolated refresh token exchange (`grant_type=refresh_token`), rotating encrypted secrets and updating `tokenExpiresAt`. Also triggered automatically by `resolvePlatformCredential()` near expiry.
- **Revoke (`POST /api/v1/integrations/[provider]/connections/[connectionId]/revoke`):** Notifies Google revocation endpoint (`https://oauth2.googleapis.com/revoke`), purges `IntegrationSecret` rows, and marks the connection `revoked`.
