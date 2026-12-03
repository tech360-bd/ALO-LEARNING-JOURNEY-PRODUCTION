# Social provider setup — developer console configuration

**Never commit secret values.** Every variable below is read server-side from the
environment; only the *names* appear in `.env.example`, which is enforced by
`tests/social-oauth-env-sync.test.mjs`.

The callback path is always:

```
{NEXT_PUBLIC_SITE_URL}/api/v1/integrations/{provider}/callback
```

`NEXT_PUBLIC_SITE_URL` must be the externally reachable HTTPS origin. The
authorize route refuses to start in production if the callback URL is not HTTPS,
and the callback only posts `postMessage` to that configured origin.

---

## Common requirements

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Canonical public origin; drives the redirect URI |
| `NEXTAUTH_SECRET` | Session signing; required before admin auth is considered configured |
| `VAULT_ENCRYPTION_KEY` | AES-256-GCM master key for stored tokens (32 bytes) |

`NEXTAUTH_URL` should also be set to the same origin. Without it NextAuth runs
without a base URL: it still issues a `Secure`-prefixed cookie, which is
unauthenticatable over plain HTTP — set it explicitly in any non-TLS environment.

---

## Meta (Facebook + Instagram)

- Product: **Facebook Login for Business**.
- Console: <https://developers.facebook.com/apps> → your app → Facebook Login →
  Settings → **Valid OAuth Redirect URIs**.
- Register: `https://<origin>/api/v1/integrations/meta/callback`
- Env: `META_APP_ID`, `META_APP_SECRET`
- Scopes requested: `pages_show_list`, `pages_read_engagement`,
  `pages_manage_posts`, `read_insights`, `instagram_basic`,
  `instagram_manage_insights`, `instagram_content_publish`, `business_management`,
  `ads_management`, `ads_read`, `whatsapp_business_messaging`
- **Every scope beyond `public_profile`/`email` requires App Review** before an
  account outside your app's roles can grant it.
- Page tasks: the member needs the `CREATE_CONTENT` task on the Page.
- Instagram: the IG account must be **Professional** and linked to a Facebook
  Page. Discovery enumerates `connected_instagram_account` per Page.
- Meta does **not** implement PKCE; the registry sets `supportsPkce: false`.
- Tokens: short-lived user token → exchange for long-lived (60 days). Page tokens
  derived from it are what publishing must use.

## YouTube / Google

- Console: <https://console.cloud.google.com> → APIs & Services → Credentials →
  OAuth 2.0 Client (Web application).
- Enable **YouTube Data API v3** and **YouTube Analytics API**.
- Redirect URI: `https://<origin>/api/v1/integrations/youtube/callback`
  (and `.../google/callback` if the Google provider is used)
- Env: `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`
- Authorization additionally sends `access_type=offline`, `prompt=consent`,
  `include_granted_scopes=true` so a refresh token is actually issued.
- Verified via `oauth2.googleapis.com/tokeninfo` with an audience check.
- Unaudited apps upload **privately**; public upload needs API audit.

## TikTok

- Console: <https://developers.tiktok.com> → Manage apps → **Login Kit**.
- Redirect URI must be **HTTPS, absolute, static** (no query/fragment), <512 chars.
  Register `https://<origin>/api/v1/integrations/tiktok/callback`
- Env: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`
- **The client parameter is `client_key`, not `client_id`.**
- **Scope list is comma-separated**, not space-separated.
- Content Posting API is a **separate product** from Login Kit; enable both.
- Set `TIKTOK_CLIENT_AUDITED=true` only after TikTok approves the client. Until
  then the adapter permits `SELF_ONLY` only, and the UI must not claim public
  posting.

## LinkedIn

- Console: <https://developer.linkedin.com> → your app → Products.
- Request **Community Management API** (and/or **Advertising API**). The product
  must be the only product on the application.
- Redirect: `https://<origin>/api/v1/integrations/linkedin/callback`
- Env: `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`
- Scopes: `openid profile email w_member_social w_organization_social
  r_organization_social rw_organization_admin`
- A self-serve app without Community Management API access **cannot** request the
  `*_organization_*` scopes — LinkedIn rejects the whole consent screen.
- Discovery uses `organizationalEntityAcls?q=roleAssignee` which requires
  `rw_organization_admin` and an `ADMINISTRATOR` role on the Page.

## X

- Console: <https://developer.x.com> → Project → App → **User authentication
  settings** → OAuth 2.0, type **Web App** (confidential client).
- Callback: `https://<origin>/api/v1/integrations/x/callback`
- Env: `X_CLIENT_ID`, `X_CLIENT_SECRET`
- Scopes: `tweet.read tweet.write users.read offline.access`
- **PKCE is mandatory**; `offline.access` is what makes a refresh token possible.
- Confidential clients authenticate the token endpoint with
  `Authorization: Basic base64(client_id:client_secret)`.
- Read endpoints and analytics availability depend on the API tier; do not promise
  analytics the tier does not include.

## Pinterest

- Console: <https://developers.pinterest.com> → My apps.
- Callback: `https://<origin>/api/v1/integrations/pinterest/callback`
- Env: `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`
- Scopes: `user_accounts:read boards:read pins:read pins:write`
  (comma-separated). Create Pin requires `boards:read` to resolve `board_id`.
- Token endpoint uses **HTTP Basic** `client_id:client_secret`.
- **Trial access pins are sandbox-only** until the app is upgraded to standard
  access (requires a screen recording of the OAuth flow).

## Threads

- Console: <https://developers.facebook.com/apps> → create an app with the
  **Threads use case**. The dashboard issues **two** app id/secret pairs — use the
  **Threads** pair, not the Facebook pair.
- Redirect: `https://<origin>/api/v1/integrations/threads/callback`
  (register in the Threads product's redirect URI list)
- Env: `THREADS_APP_ID`, `THREADS_APP_SECRET`
- Scopes: `threads_basic,threads_content_publish,threads_manage_insights`
- Flow: authorize at `threads.net/oauth/authorize` → exchange at
  `graph.threads.net/oauth/access_token` (1-hour token) → **upgrade** with
  `GET graph.threads.net/access_token?grant_type=th_exchange_token` (60-day token).
- Refresh: `GET graph.threads.net/refresh_access_token?grant_type=th_refresh_token`.
  The token must be ≥24h old and <60 days old. **A long-lived token that goes 60
  days unrefreshed expires permanently and cannot be renewed.**
- Every `threads_*` permission requires **Meta App Review** and a published app
  before non-tester accounts can grant it. Add test accounts as **Threads
  Testers** and accept the invitation in the Threads app
  (Settings → Website permissions).

## Telegram

- **There is no OAuth for Telegram.** Do not add a Connect/OAuth button.
- Create a bot with **@BotFather** (`/newbot`) and copy the HTTP API token.
- Add the bot as an **administrator** of the target channel (or a member of the
  group) — a bot can resolve a chat it cannot post to.
- Enter the bot token and chat id through the manual-credential path
  (`/api/v1/integrations/telegram/credentials`); both are stored encrypted.
- Discovery proves the pair server-side with `getMe` + `getChat`.

## Postiz (publishing fan-out)

Publishing is delegated to Postiz when configured. Without it,
`POST /api/v1/social/publish` returns `status: "scheduled_local"`,
`published: false`, `providerStatus: "not_configured"` — it records a local
schedule and explicitly states that no provider was contacted.

- Env: Postiz base URL + API key as read by `src/lib/postiz-adapter.ts`.
- `isPostizConfigured()` must be true before any publish result is reported as
  provider-confirmed.

---

## Production checklist (do not skip)

1. `NEXT_PUBLIC_SITE_URL` and `NEXTAUTH_URL` set to the HTTPS origin.
2. `NEXTAUTH_SECRET` and `VAULT_ENCRYPTION_KEY` present (auth reports 503
   `authentication_not_configured` otherwise — by design).
3. Each provider's redirect URI registered **exactly** in its console.
4. Each provider's client id/secret pair present; the dashboard shows
   "Credentials missing" for any pair that is absent.
5. App Review completed per scope before promising a connection to a real user.
6. `TIKTOK_CLIENT_AUDITED=true` only after TikTok approval.
7. Database reachable — the authorize route refuses to issue a URL when state
   cannot be persisted (503 `datastore_unavailable`).
