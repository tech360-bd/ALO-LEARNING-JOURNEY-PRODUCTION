# Social provider setup guide

This is an operator checklist, not evidence that provider credentials or app approval exist. Do not paste secrets into chat, browser storage, source control, logs or issue comments. Configure secrets only in the approved deployment secret store and never use production credentials in local tests.

## Common application requirements

1. Set `NEXT_PUBLIC_SITE_URL=https://learn.alolabs.net` only after confirming that hostname is the intended environment. For staging use the staging origin. Production OAuth start rejects a non-HTTPS callback origin.
2. Register the exact callback URI with the provider: `https://<application-origin>/api/v1/integrations/<provider-slug>/callback` (examples below). Scheme, host, port and path must match exactly.
3. Configure `VAULT_MASTER_KEY` (32-byte base64; hex or a passphrase are also accepted and SHA-256 derived) as documented in `src/lib/vault.ts`. In production the vault **fails closed** without it, so every OAuth callback would 500 on the encryption step. Never print its value. Verify AES-256-GCM encrypt/decrypt in an isolated test. Rotation requires re-encrypting existing secrets; the schema records a `keyVersion` per ciphertext.
4. Ensure production proxy preserves HTTPS and forwarded host correctly; the application uses its configured public origin, not a client-provided callback URL.
5. Use an isolated provider test app and authorized test accounts. Complete app review/verification and provider terms before enabling public users.
6. The dashboard derives its badge from `GET /api/v1/integrations/connections`. A provider shows **"Not configured"** until both its client id and secret env vars exist, and a connection shows **"Action required"** until the provider confirms identity + core scopes + a selected resource via `POST …/connections/{id}/validate`. Do not add a manual override.

| Platform | Provider slug | Callback | Secret environment names | Required console tasks / approval |
|---|---|---|---|---|
| Facebook + Instagram | `meta` | `/api/v1/integrations/meta/callback` | `META_APP_ID`, `META_APP_SECRET` | Facebook Login product; exact redirect allowlist; request only needed Page and Instagram permissions; Meta App Review/Business verification as applicable; verify Page tasks and linked Professional account |
| YouTube | `youtube` | `/api/v1/integrations/youtube/callback` | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Google Cloud OAuth consent; YouTube Data API v3; production redirect; verification/quota; upload scope requires appropriate consent/testing |
| Google multi-service | `google` | `/api/v1/integrations/google/callback` | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Enable and review each API/scope individually; avoid requesting unrelated broad scopes |
| TikTok | `tiktok` | `/api/v1/integrations/tiktok/callback` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | TikTok Login Kit/web redirect; approved scopes; creator authorization; public-post audit and publishing restrictions |
| LinkedIn | `linkedin` | `/api/v1/integrations/linkedin/callback` | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | OAuth redirect allowlist; **Community Management API** product access (the registry now requests `openid profile email w_organization_social r_organization_social rw_organization_admin`); the requesting member must hold an ADMINISTRATOR ACL on the organization, which is exactly what discovery reads |
| X | `x` | `/api/v1/integrations/x/callback` | `X_CLIENT_ID`, `X_CLIENT_SECRET` | OAuth 2.0 web app settings and callback; subscription/tier access; write/read scope approval and rate limits |
| Pinterest | `pinterest` | `/api/v1/integrations/pinterest/callback` | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` | App redirect URI, API access approval, board and pin permissions |
| Threads | unavailable | None registered | None registered | No implementation in current registry; do not configure a fabricated callback |
| Telegram | unavailable as user OAuth | None registered | Bot workflows require separate design; no secret names asserted | BotFather bot setup is not OAuth login; configure webhook verification and channel permissions only after a separate reviewed implementation |

## Safe configuration checks

- Confirm variable presence without printing values (`test -n "$NAME"`). Never `env`, `printenv`, debug-dump request bodies or include token endpoint response bodies in logs.
- Check callback registration against the exact HTTPS origin and slug above.
- Use separate provider apps and vault keys for local/staging/production.
- Validate app review state and API scopes in the provider console; an OAuth response without a `scope` field is not evidence of grants.
- The callback stores tokens encrypted and keeps `action_required`; only `validate` can move a connection to `connected`, and only with core scopes granted plus a selected resource. Provider setup alone does not change this.
- Refresh uses the same per-provider client authentication as the callback (TikTok `client_key`, Pinterest/X HTTP Basic). Remote revoke is implemented for Google only; every other provider requires revoking the app at the provider after disconnecting here.
- Postiz is a separate publishing integration. Without `POSTIZ_BASE_URL`, `POSTIZ_API_KEY`, and `POSTIZ_WORKSPACE_ID`, dashboard publish requests only store a local schedule and explicitly do not report external publication.
