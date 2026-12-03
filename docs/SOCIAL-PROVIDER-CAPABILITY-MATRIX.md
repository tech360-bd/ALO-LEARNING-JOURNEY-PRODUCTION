# Social provider capability matrix

Code baseline: `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65` + this change.
This matrix describes **what the code can do**, not what a deployment has proven.
No row here is a live verification — see `SOCIAL-OAUTH-IMPLEMENTATION-REPORT.md` §6.

## Legend

- **OAuth** — the Connect button can start a real provider consent flow.
- **Discovery** — the backend calls the provider and lists selectable resources.
- **Publish adapter** — a code path exists that sends content to the provider.
- **Status** — `PASS` only where a provider confirmed it live (never in this
  environment); otherwise `PARTIAL` or `BLOCKED`.

## Matrix

| Provider | Slug | OAuth | PKCE | Client auth | Scope separator | Discovery | Publish adapter | Status |
|---|---|---|---|---|---|---|---|---|
| Facebook Pages | `meta` | ✅ | n/a (Meta has no PKCE) | form `client_id`/`client_secret` | space | ✅ Pages + Page tokens | ✅ `facebook-adapter.ts`, **wired to `/api/v1/social/publish`** (video) | **PARTIAL** — route wired + unit-tested; live send BLOCKED (App Review + creds) |
| Instagram | `meta` (IG accounts discovered per Page) | ✅ | n/a | form | space | ✅ `connected_instagram_account` per Page | ✅ Reels/media, **wired to `/api/v1/social/publish`** | **PARTIAL** — route wired; live send BLOCKED |
| YouTube | `youtube` / `google` | ✅ | S256 | form | space | ✅ channel list | ✅ resumable, **wired to `/api/v1/social/publish`** | **PARTIAL** — route wired; live send BLOCKED |
| Google Business | `google` | ✅ | S256 | form | space | ✅ `business.manage` | ❌ | **PARTIAL** |
| TikTok | `tiktok` | ✅ | S256 | form `client_key` | **comma** | ✅ creator info | ✅ privacy-gated, **wired to `/api/v1/social/publish`** | **PARTIAL** — route wired; public posting BLOCKED pending audit |
| LinkedIn | `linkedin` | ✅ | S256 | form | space | ✅ `organizationalEntityAcls` | ❌ publishing not wired | **BLOCKED** — Community Management API approval required |
| X | `x` | ✅ | **required** S256 | **HTTP Basic** | space | ✅ `/2/users/me` | ❌ no adapter (`adapter_not_implemented`) | **PARTIAL** — read/discovery only |
| Pinterest | `pinterest` | ✅ | S256 | **HTTP Basic** | **comma** | ✅ boards | ❌ no adapter | **PARTIAL** |
| Threads | `threads` | ✅ | n/a (Meta has no PKCE) | form | **comma** | ✅ `graph.threads.net /me` | ❌ no adapter | **PARTIAL** — OAuth + identity work; `threads_*` needs App Review |
| Telegram | `telegram` | ❌ **no OAuth exists** | n/a | Bot token (manual) | n/a | ✅ `getMe` + `getChat` | ❌ not wired | **PARTIAL** — connection provable; no publish adapter |
| WhatsApp Business | `meta` | ✅ | n/a | form | space | ✅ `meta_whatsapp` discoverer | ❌ | **PARTIAL** |
| HubSpot | `hubspot` | ✅ | S256 | form | space | ✅ | ❌ | **PARTIAL** |
| Shopify | `shopify` | ✅ | n/a | form | space | ✅ (shop domain validated) | ❌ | **PARTIAL** |
| Stripe | `stripe` | ✅ | n/a | form | space | ✅ | ❌ | **PARTIAL** |
| WordPress / Mailchimp / SendGrid / APILayer / Infobip / LiveKit | various | ❌ manual | n/a | API key (encrypted) | n/a | ✅ | n/a | **PARTIAL** |

## Truthfulness rules enforced in code

1. **A stored `SocialAccount` row is not a connection.** The capability matrix no
   longer counts `status === 'active'` as connected — that was removed in this
   change because seeded demo rows made platforms look live.
2. **An env var is not a connection.** `TELEGRAM_BOT_TOKEN` being set no longer
   marks Telegram connected; only a verified `Integration` row does.
3. **Requested scopes are never granted scopes.** `parseGrantedScopes` returns
   `null` when the provider omits the field, and `hasAllScopes(null, req)` is
   `false`.
4. **A Facebook connection does not prove an Instagram connection.** Instagram
   resources are enumerated individually per Page via `connected_instagram_account`
   and must be selected and verified separately.
5. **TikTok public posting is never claimed while unaudited.**
   `isTikTokClientAudited()` gates any privacy level other than `SELF_ONLY`.
6. **Threads is not Meta.** Separate provider, separate credentials, separate
   token lifecycle.

## Deliberately absent functionality

| Capability | Why it is absent rather than faked |
|---|---|
| X publishing | The adapter is not written. A read-only connection is reported as such. |
| LinkedIn page publishing | Requires Community Management API approval; the UI must not imply posting works. |
| Pinterest pin creation | Same — no adapter, so no publish button claims success. |
| Threads publishing | Adapter absent; `threads_content_publish` also needs App Review. |
| Telegram publishing | No adapter. The connection (bot token + chat) is provable; posting is not claimed. |

## Publishing transport (added 2026-12-03)

`facebook`, `instagram`, `youtube` and `tiktok` are now reachable from
`POST /api/v1/social/publish` through `src/lib/social/native-publisher.ts`, so a
verified connection can publish **without** Postiz. Multi-platform fan-out still
requires Postiz.

`linkedin`, `x`, `pinterest`, `threads` and `telegram` deliberately return
`adapter_not_implemented` — they never report a publication.
