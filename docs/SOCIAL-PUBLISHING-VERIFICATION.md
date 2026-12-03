# Social publishing verification

**Baseline:** `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65` + this change.
**Verdict: PARTIAL — IMPLEMENTED, LIVE PUBLISHING NOT VERIFIED.**

No post was published to any real provider during this work. Doing so requires
explicit approval, authorized test accounts, and (for several platforms) App
Review. The brief forbids publishing real content during testing without approval,
so none was attempted.

---

## 1. Files inspected

| File | Role |
|---|---|
| `src/app/api/v1/social/publish/route.ts` | manual + scheduled dispatch |
| `src/app/api/cron/social-publish/route.ts` | scheduled sweep (CRON_SECRET constant-time gate) |
| `src/lib/social-publish-claims.ts` | atomic content lease, duplicate suppression |
| `src/lib/postiz-adapter.ts` | provider fan-out (`isPostizConfigured`, `publishPost`) |
| `src/lib/social/facebook-adapter.ts` | Meta Page + Instagram Reels/media |
| `src/lib/social/youtube-adapter.ts` | resumable upload |
| `src/lib/social/tiktok-adapter.ts` | creator info + privacy gate |
| `docs/SOCIAL-PUBLISHING-RELIABILITY.md` | prior reliability contract |

## 2. The simulated-scheduling defect the brief asked about — current state

The brief described the route returning a simulated scheduling response when Postiz
is unconfigured. **That behaviour is already corrected at this commit.** The route
now returns, before any adapter is invoked:

```json
{
  "contentId": "...",
  "status": "scheduled_local",
  "providerStatus": "not_configured",
  "published": false,
  "warning": "Saved locally only. No external provider was contacted; configure Postiz before claiming publication."
}
```

- `published: false` — it never claims publication.
- `status: "scheduled_local"` — explicitly distinguishes a local row from a
  provider-confirmed schedule.
- The DB write sets `content.status = 'scheduled'` and `scheduledAt`; no
  `publishedAt`, no provider post id.

Asserted by `tests/social-oauth-contract.test.mjs` →
*"unconfigured publisher records local schedule without invoking simulated provider"*
and *"publishing never reports provider activity when Postiz is absent"*.

## 3. Status vocabulary actually implemented

| Status | Meaning | Where set |
|---|---|---|
| `draft` | never attempted | content creation |
| `scheduled_local` | stored locally, **no provider contacted** | publish route, Postiz absent |
| `scheduled` | provider accepted a future schedule (only with `postizPostId`) | publish route, `outcome === 'accepted'` and future `scheduledAt` |
| `publishing` | lease taken, request in flight (derived from lease) | `markClaimSending` |
| `published` | provider returned a post id **and** it was immediate | `outcome === 'accepted' && result.postizPostId` |
| `rejected` | provider refused; retryable | `outcome === 'rejected'` |
| `outcome_unknown` | provider did not confirm; **must be reconciled** | `publishingState: 'unknown'`, HTTP 202 |
| `failed` | local validation failed | route guards |

## 4. Duplicate-publish and ambiguous-outcome safeguards

- `claimContentForPublish` takes an atomic lease; a second concurrent request gets
  **409 `content_publish_busy`**, not a duplicate post.
- An ambiguous provider response returns **202 `publish_outcome_unknown`** with
  `retryAllowed: false`. The route does **not** resend — the brief's requirement
  ("do not automatically resend after an ambiguous response") is honoured.
- `finalizeClaim` returns false if the lease expired (`publish_lease_expired`,
  202/409), so a slow worker cannot overwrite a newer claim.
- Metadata is scrubbed of `retryCount` / `lastError` on success.

## 5. Provider adapter gating (confirmed in source)

| Adapter | Gate |
|---|---|
| TikTok | Refuses without an explicit `privacy_level`; refuses any non-`SELF_ONLY` level unless `TIKTOK_CLIENT_AUDITED === 'true'` |
| Meta / Instagram | Requires a **Page** access token; personal profiles cannot publish |
| YouTube | Resumable upload; unaudited apps land as private |
| LinkedIn / X / Pinterest / Threads | **No publish adapter exists** — so no publish button may claim success |

## 6. What is NOT verified

| Claim | Status | Why |
|---|---|---|
| A Facebook Page post reached Meta and returned a post id | **BLOCKED** | no creds, no approval to post |
| An Instagram Reel published and is visible | **BLOCKED** | same |
| A YouTube video uploaded and processed | **BLOCKED** | same |
| A TikTok video published publicly | **BLOCKED** | needs client audit |
| A Pinterest pin created | **BLOCKED** | needs standard access |
| A Threads post published | **BLOCKED** | no adapter + App Review |
| Postiz integration actually reaches a provider | **BLOCKED** | Postiz not configured here |
| Cron picks up a due post | **BLOCKED** | needs DB + running cron |

**No publishing feature is marked LIVE AND VERIFIED.** The correct status is
PARTIAL: the state machine is honest and duplicate-safe; the last mile to a
provider is unproven in this environment.

---

# Update 2026-12-03 — native per-platform transport wired

**What changed.** Before this, `src/app/api/v1/social/publish/route.ts` only ever
delegated to Postiz. The platform adapters (`facebook-adapter.ts`,
`youtube-adapter.ts`, `tiktok-adapter.ts`) existed but were reachable only from
`src/lib/production/jobs-and-growth.ts` — never from a publish button. So with
Postiz unconfigured, a fully verified connection still could not publish.

New module: **`src/lib/social/native-publisher.ts`** (`publishNatively`,
`hasNativeAdapter`, `NATIVE_PLATFORMS`, `PLATFORMS_WITHOUT_ADAPTER`).

## Transport selection (before the lease is taken)

```
Postiz configured?            → Postiz fan-out (unchanged)
else multi-platform request   → 400 fanout_requires_postiz (retryable, nothing sent)
else single platform with a
     native adapter           → native transport through the verified connection
else                          → scheduled_local, published:false (nothing sent)
```

The transport decision happens **before** `claimContentForPublish`, so a request
that cannot be sent never consumes the content's publish lease.

## Safety rules enforced by the dispatcher

| Rule | Consequence |
|---|---|
| Integration must exist **and** `status === 'connected'` | otherwise `unsupported` — nothing sent |
| Core scopes must be granted | otherwise `unsupported` with the missing scope names |
| A resource of the platform's type must be **selected** | otherwise `unsupported` |
| Token read from the encrypted vault | never a literal; a refresh is attempted first when `tokenExpiresAt` is near |
| Platform must have an adapter | `linkedin`, `x`, `pinterest`, `threads`, `telegram` → `adapter_not_implemented` |
| FB/YouTube/TikTok need a **local file** (they `fs.readFile`) | URL-only request → `media_file_required` |
| Instagram needs a public **HTTPS** URL | otherwise `public_media_url_required` |
| TikTok needs an explicit privacy level | otherwise `privacy_level_required`; `SELF_ONLY` if unaudited |
| YouTube never defaults to `public` | defaults `private` |

## Outcome classification

| Provider response | Outcome | Route behaviour |
|---|---|---|
| 2xx **with** a provider post id | `accepted` | may be recorded `published` |
| 2xx **without** an id | `unknown` | `outcome_unknown`, 202, **no auto-retry** |
| explicit 4xx | `rejected` | 502, retryable |
| 5xx / `httpStatus 0` (timeout) | `unknown` | 202, **no auto-retry** |
| no adapter / precondition unmet | `unsupported` → route maps to `rejected` 400 | nothing sent |

Evidence recorded on success now includes the transport-neutral `providerPostId`,
`providerName`, `publishedVia` (`postiz` | `native`) and `operatorNote` (e.g. the
YouTube Studio COPPA reminder, or TikTok's effective privacy level).

## Tests

`tests/native-publisher.test.mjs` — 11 tests, all passing. They assert the rules
above, including that `accepted` is never returned without a provider post id, that
a tenant with no verified connection publishes nothing, and that timeouts/5xx are
classified `unknown`.

## Status — still not "LIVE AND VERIFIED"

The native transport is **implemented and unit-tested**, but **no post has been
sent to any real provider**. It remains **PARTIAL**: the code path now exists and
fails safe, but provider confirmation requires credentials, App Review and an
approved test post.
