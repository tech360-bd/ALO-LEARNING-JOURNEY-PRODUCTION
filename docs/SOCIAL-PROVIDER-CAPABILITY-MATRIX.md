# Social provider capability matrix

Reflects the code at `e4d3a4113d8240b66e27b98183b93fd15b8d04d5` + this branch. **No provider is `CONNECTED AND VERIFIED`.** `BLOCKED` means credentials, app review, an approved test account, or an unfinished adapter stands in the way — never a pass.

Vocabulary:

- **authorized** — an authorization code was exchanged and tokens are encrypted. *Not* a connection.
- **action_required** — the only status the callback can produce; provider identity/scopes are recorded, but no resource is selected.
- **connected** — set only by `POST …/validate` after the provider answers, all core scopes are granted, and a resource is selected.
- **CONNECTED AND VERIFIED** — additionally survives refresh, passes a test API call, refresh/revocation are proven, and tenant isolation is demonstrated. **None reach this.**

| Provider (slug) | Authorize | Token exchange | Granted-scope check | Identity | Resource discovery | Core scopes enforced | Publishing | Status |
|---|---|---|---|---|---|---|---|---|
| Facebook (Meta `meta`) | `facebook.com/v19.0/dialog/oauth` | form `client_id`/`client_secret` | **`/me/permissions`** (granted rows only) | `/me?fields=id,name` | `/me/accounts` + connected IG + ad accounts + pixels | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts` | No Page-token publish adapter wired | **BLOCKED** — App Review + Page tasks + live token |
| Instagram (`meta`) | shared Meta consent | as above | as above | as above | linked Professional accounts via `connected_instagram_account` | inherits Meta set; `instagram_content_publish` requested, not enforced separately | none | **BLOCKED** — a Facebook token is not evidence of an Instagram connection; link validation missing |
| YouTube (`youtube`) | `accounts.google.com/o/oauth2/v2/auth` | form, `access_type=offline` | **`tokeninfo`** + audience check | `sub`/`email` | `youtube/v3/channels?mine=true` | `youtube.readonly`, `youtube.upload` | no upload/resumable/thumbnail path wired here | **BLOCKED** — Google verification, quota, test channel |
| Google multi-service (`google`) | same | same | `tokeninfo` | yes | Search Console / GA4 / GTM / Ads / Business | `webmasters.readonly` | n/a | **BLOCKED** — per-API enablement and review |
| TikTok (`tiktok`) | `tiktok.com/v2/auth/authorize/` with `client_key` | **`client_key` + `client_secret`** | token-response `scope` only | `/v2/user/info/` | `/v2/user/info/` | `user.info.basic`, `video.publish` | no privacy-level gate, no status polling | **BLOCKED** — app audit; unaudited apps cannot publish publicly |
| LinkedIn (`linkedin`) | `linkedin.com/oauth/v2/authorization` | form | token-response `scope` (no introspection endpoint) | `/v2/userinfo` | **`organizationalEntityAcls?q=roleAssignee…`** (rewritten; the old query was invalid) | `w_organization_social`, `r_organization_social` | none | **BLOCKED** — Community Management API product approval |
| X (`x`) | `twitter.com/i/oauth2/authorize` + PKCE | **HTTP Basic** | token-response `scope` | `/2/users/me` | `/2/users/me` | `tweet.read`, `tweet.write`, `users.read` | none | **BLOCKED** — tier/scope access; `tweet.write` now requested |
| Pinterest (`pinterest`) | `pinterest.com/oauth/` + PKCE | **HTTP Basic** | token-response `scope` | `/v5/user_account` | `/v5/boards` | `boards:read`, `pins:write` | none | **BLOCKED** — API access approval + test board |
| Threads | — | — | — | — | — | — | — | **BLOCKED** — no provider entry; do not fabricate |
| Telegram | — | — | — | — | — | — | — | **BLOCKED** — bot token ≠ user OAuth; no reviewed implementation |
| Google Business Profile (`google`) | shared Google | shared | `tokeninfo` | yes | not implemented (scope requested only) | — | — | **BLOCKED** — eligibility + location discovery missing |

## Cross-cutting limitations

1. **Remote revocation is Google-only.** Other providers delete the local encrypted tokens and report `providerNotified: false`; the operator is told to revoke at the provider.
2. **Refresh is provider-aware** (`client_key` for TikTok, HTTP Basic for Pinterest/X) and **never promotes** an unverified connection to `connected`.
3. **Meta Page access tokens** returned by discovery are not persisted as a separate credential, so Page-level posting cannot key off them yet.
4. **No sandbox/test account** of any kind exists here, and no provider console was inspected.

## Verification distinction

| Claim | Evidence |
|---|---|
| Endpoint/parameter correctness | Source + contract tests (`tests/social-oauth-contract.test.mjs`) |
| Scope handling cannot invent grants | Unit tests over `verifyProviderGrant` / `missingCoreScopes` |
| Live account works | **None.** No provider was contacted. |
