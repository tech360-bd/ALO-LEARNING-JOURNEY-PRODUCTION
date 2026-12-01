# Social publishing verification

**Baseline:** `e4d3a4113d8240b66e27b98183b93fd15b8d04d5` + branch changes. **No real post was created, scheduled or sent.** No provider or Postiz credential exists in this environment.

## 1. Status vocabulary actually implemented

| State | Where it comes from | Meaning |
|---|---|---|
| `scheduled_local` | `POST /api/v1/social/publish` when Postiz is not configured | Row updated to `scheduled`; **no provider contacted** |
| `published` / `scheduled` (with `postizPostId`) | publish route, Postiz accepted | Dispatcher accepted the post; see §3 caveat about platform-level confirmation |
| `retryable` | publish route, provider rejected | `retryCount` incremented, last error stored (200-char cap) |
| `unknown` | publish route or cron, ambiguous outcome | Durable; **never automatically re-sent** |
| `failed` | cron, retry budget exhausted | Terminal |
| `busy`/`409` | claim lost | Another worker owns the row |

Duplicate-publish protection and the ambiguous-outcome rules in `src/lib/social-publish-claims.ts` were **not modified**.

## 2. What changed in this pass

1. `POST /api/v1/social/publish` without Postiz: writes the local schedule and returns `status: 'scheduled_local'`, `providerStatus: 'not_configured'`, `published: false`, plus an explicit warning. It does **not** call the adapter.
2. `GET /api/cron/social-publish` without Postiz: previously returned `{ok: true, simulated: true}` — which reads like "a simulated post was made". It now returns `processed: 0`, `published: 0`, `publishedExternally: false`, `providerStatus: 'not_configured'`, and a message stating no provider was contacted.
3. `GET /api/v1/admin/social-providers`: `publishingStatus` was `'live' : 'simulation'` derived purely from configuration. It is now `'configured_unverified'` / `'not_configured'`. Configuration is not evidence that a publish works.

## 3. What "published" does and does not prove

When Postiz is configured, the route records provider acceptance only if the adapter returns an accepted outcome **and** a `postizPostId`; platform ids come from `result.platformPostIds`. Postiz is a dispatch layer: a Postiz acceptance is **not** per-platform confirmation, and no code here polls Instagram/YouTube/TikTok for final processing status. Therefore:

- A successful Postiz hand-off may be described as **dispatched/accepted**.
- It may **not** be described as `LIVE AND VERIFIED` per platform until a platform-level post id/status is observed for an explicitly approved test post.

## 4. Evidence

| Item | Result |
|---|---|
| Real post published | **None.** Explicit approval was not given and no credentials exist. |
| Provider post id observed | **None.** |
| Postiz configured | **No** (no `POSTIZ_BASE_URL`/`POSTIZ_API_KEY`/`POSTIZ_WORKSPACE_ID` present). |
| Route behaviour without Postiz | Verified live: the branch returns `scheduled_local`/`published: false` (contract test asserts the branch text; live 401 unauthenticated confirms auth gating). |
| Duplicate/ambiguous safeguards | Unchanged; covered by `tests/social-publish-claims.test.mjs` (part of the 546-test suite). |
| CI (run 46665940687) | secret scan, validate, Docker smoke and Browser E2E all **PASS** — no CI job publishes to a real provider. |

## 5. Final status

`BLOCKED — EXTERNAL CREDENTIALS, APPROVAL OR INFRASTRUCTURE REQUIRED`.

No publisher may be marked `LIVE AND VERIFIED` without an authorised test post and a provider-confirmed post id/status.
