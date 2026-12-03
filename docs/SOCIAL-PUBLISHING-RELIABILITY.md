# Social publishing reliability

The cron publisher at `/api/cron/social-publish` and the manual `/api/v1/social/publish` route use a conditional MySQL update to claim content before contacting Postiz. Claims have a random token and a 60-second lease. Final writes require the same token and an unexpired lease, so another worker cannot finalize an attempt after replacing its lease.

The application records attempt count and a stable local attempt key in the existing `Content.engagement` JSON. The key is for correlation only: the repository's Postiz adapter uses `POST /api/posts`, but this checkout does not establish that Postiz honors an idempotency header or supports reliable lookup by caller-supplied key. The application does not send an assumed idempotency header.

Responses with a valid provider post ID can be recorded as published. An explicit 4xx rejection remains retryable up to the configured limit. A timeout, connection loss, redirect, 5xx response, malformed success body, missing provider ID, or expired lease after request start is persisted as `publishingState: "unknown"` and is not automatically sent again. This is deliberately at-most-one automatic attempt after an ambiguous outcome, not exactly-once delivery. Operators must reconcile such rows against the provider before any manual retry; the adapter currently has no verified per-attempt lookup endpoint.

An expired claim that never reached the request-start state can be reclaimed. An expired request-started claim is converted to unknown. No external social accounts or live provider behavior are exercised by the CI tests.

---

## Verification status (2026-12-03)

Audited at `e9b49a155f8e9b807c362b7cf7ffd14a604e6b65`. The guarantees described
above hold in source and are covered by `tests/social-publish-claims.test.mjs` and
`tests/social-oauth-contract.test.mjs`.

When Postiz is **not** configured, `/api/v1/social/publish` returns
`status: "scheduled_local"`, `published: false`, `providerStatus: "not_configured"`
and a warning that no external provider was contacted. It does not report a
publication, which is the behaviour this document requires.

No real post has been published to any provider from this checkout. See
`SOCIAL-PUBLISHING-VERIFICATION.md` for the per-platform status (all
**BLOCKED** pending credentials and approval) and the exact list of statuses the
route can emit.
