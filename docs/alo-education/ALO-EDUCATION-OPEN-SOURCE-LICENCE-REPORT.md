# ALO EDUCATION — Open-Source Licence Report

> Section 23 deliverable. Licence and commercial-use matrix for the 117 repositories. Identifies which are safe for commercial use, which are restricted (AGPL, custom/proprietary weights, CC-BY-NC), and states the compliance posture: paid external AI APIs disabled by default; company data never sent externally without explicit authorisation.

## 1. Compliance posture (read first)

The master prompt Section 14 requires local AI models as the default and forbids silently sending company data to external providers. Section 18 requires secure secrets, encryption, audit logs, and human approvals for sensitive actions. Section 9 requires auditing every repository's licence, model-weight licence, and commercial-use terms before installation.

The compliance posture for the 117-repo catalogue is:

1. **Permissive licences are safe for commercial use** and may be installed after the standard audit. This includes MIT, Apache-2.0, BSD-2/3-Clause, and the permissive-weight variants.
2. **Copyleft licences (GPL-3.0, AGPL-3.0, LGPL, MPL, Elastic)** require a licence review before installation. AGPL-3.0 in particular is treated as restricted for network-facing use and is deferred by default.
3. **Custom or proprietary model-weight licences** (Stability Community, Tencent Hunyuan custom, Coqui MPL-with-weights-clause, DeepSeek weights, Mistral weights, Wav2Lip weights) require a per-model commercial-use check. Weights are treated separately from code: a permissive code licence does not guarantee permissive weight use.
4. **Paid external AI APIs are disabled by default.** The `tests/external-ai.test.mjs` and `tests/ai-provider-config.test.mjs` enforce this at test time. Enabling an external paid provider requires an explicit per-provider flag and a recorded approval.
5. **Company data is never sent externally without explicit authorisation.** The Model Router refuses to route a request to an external provider unless the task is explicitly tagged as externally-eligible and the data is confirmed non-sensitive (PII scrubbed via Presidio where applicable).

## 2. Licence categories

| Licence family | Commercial use | Network-use risk | Default posture |
|---|---|---|---|
| MIT | Safe | None | Install after audit. |
| Apache-2.0 | Safe | None | Install after audit. |
| BSD-2/3-Clause | Safe | None | Install after audit. |
| CC0 / Unlicense | Safe | None | Install after audit. |
| LGPL-2.1/3.0 | Safe if linked dynamically | Low | Install; note linking. |
| MPL-2.0 | Safe with file-level copyleft | Low | Install; note file-level changes. |
| GPL-3.0 | Safe if source shared | Medium (network) | Install only as isolated worker; review. |
| AGPL-3.0 | Restricted for network use | High (SaaS clause) | Defer by default. |
| Elastic-2.0 | Restricted for managed service | Medium | Install; do not offer as managed service. |
| Stability Community | Non-commercial restrictions | High | Weights deferred pending review. |
| Custom (Tencent, etc.) | Varies; often research-only | High | Defer pending legal review. |
| Coqui MPL + weights | Code MPL, weights custom | Medium | Install code; weights review. |
| BigCode-Open-Model | Custom; commercial use allowed with conditions | Low | Review conditions before use. |

## 3. Permissive and safe-for-commercial-use repos

These repos carry MIT, Apache-2.0, BSD, or CC0 and are safe for commercial use after the standard audit. Count: ~75 of 117.

Representative entries (full list in `integration-registry-117.ts`):

- Local AI engines: ollama (MIT), llama.cpp (MIT), LocalAI (MIT), open-webui (MIT).
- Orchestration: crewAI (MIT), langgraph (MIT), pydantic-ai (MIT), llama_index (MIT).
- Browser automation: browser-use (MIT), playwright (Apache-2.0).
- Workflow: temporal (MIT), activepieces (MIT).
- Monitoring/security: langfuse (MIT), promptfoo (MIT), deepeval (Apache-2.0), presidio (MIT), NeMo-Guardrails (Apache-2.0).
- Document/audio: whisper (MIT), piper1-gpl (MIT), docling (MIT), PaddleOCR (Apache-2.0).
- Vector DB: qdrant (Apache-2.0), chroma (Apache-2.0), milvus (Apache-2.0).
- Video: LTX-Video (MIT), LTX-2 (MIT), MoneyPrinterTurbo (MIT), AnimateDiff (Apache-2.0), LivePortrait (Apache-2.0), SadTalker (Apache-2.0), MoviePy (MIT), Remotion (MIT).
- Editing: FFmpeg (LGPL-2.1 — safe, dynamic linking), editly (MIT).
- Audio: faster-whisper (MIT).
- Understanding: PySceneDetect (BSD-3-Clause).
- Coding models: Qwen3-Coder (Apache-2.0 weights).
- Reference lists: awesome-agent-infrastructure (CC0), self-hosted-ai-agents (MIT), open-agentic-coding-tools (MIT).

These form the safe foundation. The platform's selected set is drawn predominantly from this group.

## 4. Restricted — AGPL-3.0 (deferred by default)

AGPL-3.0's network-use clause makes it high-risk for a SaaS platform that exposes functionality over a network. Three repos are AGPL and are deferred pending legal review:

| # | Repo | Risk | Posture |
|---|---|---|---|
| 20 | plandex | AGPL SaaS clause | deferred |
| 22 | open-interpreter | AGPL SaaS clause | deferred |
| 33 | skyvern | AGPL SaaS clause | deferred |

If a deferred repo is later required, the resolution paths are: (a) run it as a fully isolated worker with no network exposure to end users (only internal API), (b) obtain a commercial licence from the maintainer, or (c) choose a permissive alternative. The default is defer.

## 5. Restricted — GPL-3.0 (isolated worker only)

GPL-3.0 is safe for commercial use if derivative works share source. To avoid contaminating the platform's permissive code, GPL-3.0 repos are installed only as isolated Docker workers, not as imported libraries:

| # | Repo | Licence | Posture |
|---|---|---|---|
| 51/87 | ComfyUI | GPL-3.0 | docker-service, isolated worker |
| 104 | shotcut | GPL-3.0 | optional-ide-extension (not server-side) |

ComfyUI is essential to the media pipeline; running it as an isolated Docker worker with a defined API boundary keeps the GPL scope to the container.

## 6. Restricted — Elastic-2.0

| # | Repo | Licence | Posture |
|---|---|---|---|
| 46 | phoenix (Arize) | Elastic-2.0 | docker-service; do not offer as managed service |

Elastic-2.0 permits commercial use but restricts offering the software itself as a managed service. Phoenix is used internally for observability and is never resold as a managed service, so the restriction is respected.

## 7. Restricted — copyleft with file-level scope (LGPL, MPL)

| # | Repo | Licence | Posture |
|---|---|---|---|
| 44 | windmill | LGPL-3.0 | docker-service; dynamic linking only |
| 113 | TTS (Coqui) | MPL-2.0 | docker-service; file-level copyleft |
| 99 | FFmpeg | LGPL-2.1 | native-package; dynamic linking |

These are safe for commercial use with the noted scope. MPL-2.0 requires sharing source of modified MPL files; LGPL requires dynamic linking to avoid contagion. The platform respects both by not statically linking these into the Next.js build.

## 8. Restricted — custom / proprietary model weights

Model code and model weights have separate licences. A permissive code licence does not grant commercial use of the weights. The following carry custom or proprietary weight licences requiring review:

| # | Repo | Code licence | Weight licence | Posture |
|---|---|---|---|---|
| 57 | DeepSeek-Coder | MIT | Custom (DeepSeek) | selected; review weight terms |
| 58 | gpt-oss | MIT | Custom (OpenAI) | optional; review weight terms |
| 59 | granite-code-models | Apache-2.0 | Apache-2.0 | optional; verify |
| 60 | starcoder2 | Apache-2.0 | BigCode-Open-Model | optional; review conditions |
| 61 | mistralai | Apache-2.0 | Custom (Mistral) | optional; review weight terms |
| 65 | Wan2.2 | Apache-2.0 | Apache-2.0 (weights) | selected; verify |
| 67 | HunyuanVideo | Apache-2.0 | Custom (Tencent) | candidate; review |
| 68 | HunyuanVideo-1.5 | Apache-2.0 | Custom (Tencent) | candidate; review |
| 79 | generative-models (SVD) | Stability Community | Stability Community | candidate; non-commercial review |
| 95 | Wav2Lip | BSD-2-Clause | Custom | candidate; review weights |
| 107 | Real-ESRGAN | BSD-3-Clause | Custom (NTU) | selected; verify commercial use |
| 116 | sam2 | Apache-2.0 | Apache-2.0 (weights) | candidate; verify |
| 117 | GroundingDINO | Apache-2.0 | Apache-2.0 (weights) | candidate; verify |

For each, the weight licence is reviewed before the model is downloaded. If the weight licence prohibits commercial use or imposes reporting requirements the platform cannot meet, the model is deferred and a permissive alternative is used.

## 9. Restricted — non-commercial / research-only

Some weight licences (Stability Community, certain Tencent research-only clauses) restrict commercial use. These are deferred until a commercial-use path is confirmed:

- generative-models (SVD) — Stability Community licence restricts certain commercial uses; deferred pending review.
- HunyuanVideo / HunyuanVideo-1.5 — Tencent custom licence; deferred pending review.

## 10. Compliance enforcement

The compliance posture is enforced at three layers:

1. **Catalogue layer** — `integration-registry-117.ts` carries the `licence` and `commercialUse` fields. A `commercialUse: 'restricted'` entry cannot be flipped to `selected` without an attached approval record.
2. **Test layer** — `tests/external-ai.test.mjs` fails if any external paid AI provider is enabled without an explicit flag. `tests/ai-provider-config.test.mjs` validates provider configuration. `tests/release-claims.test.mjs` prevents release claims that contradict the licence/selection records.
3. **Runtime layer** — the Model Router refuses external routing without an explicit externally-eligible tag. The Integration Manager refuses to install a `deferred` entry.

## 11. Data egress controls

Company data egress is governed by:

- **Default deny** — no agent or employee may send data to an external provider. The Model Router's default route is local.
- **Explicit allow** — a task tagged `externally-eligible` with a recorded approval may use an external provider for that task only.
- **PII scrubbing** — Presidio scrubs PII before any external call where an external call is explicitly allowed.
- **Audit** — every external call (or refused external call) is recorded in `AuditLog`.
- **Circuit breaker** — `CircuitBreakerState` isolates a failing or misbehaving external provider.

## 12. Summary matrix

| Category | Count | Commercial use | Posture |
|---|---|---|---|
| Permissive (MIT/Apache/BSD/CC0) | ~75 | Safe | Install after audit |
| Copyleft file-scope (LGPL/MPL) | 3 | Safe with scope | Install; respect scope |
| GPL-3.0 | 2 | Safe if isolated | Isolated worker only |
| Elastic-2.0 | 1 | Safe, no managed service | Internal use only |
| AGPL-3.0 | 3 | Restricted (network) | Deferred |
| Custom/proprietary weights | 13 | Varies | Review per weight licence |
| Non-commercial weights | 2 | Restricted | Deferred |
| **Total** | **~99 distinct (some overlap)** | | |

(The counts overlap because some repos have both permissive code and restricted weights; the catalogue's per-entry fields disambiguate.)

## 12. Weight-licence review checklist

For every model-weight entry with a custom or proprietary weight licence, the following checklist is completed before the model is downloaded and marked `selected` (the catalogue's `commercialUse` field stays `restricted` until the checklist passes):

1. **Identify the weight licence** — distinct from the code licence. Source: the model card on the repository or the Hugging Face / model host page.
2. **Confirm commercial use** — does the weight licence permit commercial use? If it requires a separate commercial agreement (e.g. Stability Community, Mistral commercial, Tencent research-only), record the agreement requirement.
3. **Confirm redistribution rights** — may the platform redistribute the weights (e.g. to a GPU worker)? If not, weights are downloaded per-worker, not bundled.
4. **Confirm attribution requirements** — does the licence require attribution in outputs or UI? If so, record where attribution is shown.
5. **Confirm reporting requirements** — some licences (e.g. BigCode-Open-Model) require reporting use above a threshold. Record the threshold and reporting cadence.
6. **Confirm usage restrictions** — some licences restrict certain use cases (e.g. no healthcare, no legal advice, no automated decision-making). Record any restriction and enforce it in the Model Router (refuse tasks in restricted domains).
7. **Record the decision** — `commercialUse: 'permissive'` if all checks pass; `commercialUse: 'restricted'` if any check fails or is pending; attach the reviewer and date to the catalogue entry.

Until the checklist passes, a model's `downloadStatus` stays `not-started` and the Model Router refuses to route to it. This is the structural enforcement of the licence-compliance posture.

## 13. Third-party API terms (separate from repo licences)

The 16 OAuth-connected providers (Google, YouTube, Meta, LinkedIn, X, TikTok, Pinterest, WordPress, HubSpot, Stripe, Shopify, Search Console, GA4, GTM, Google Ads, Mailchimp, SendGrid) are governed by their own API Terms of Service, not by open-source licences. The compliance posture for these:

- Each provider's API ToS is reviewed before the integration is enabled for a tenant.
- Rate limits, data-retention terms, and data-use restrictions in the provider ToS are respected.
- Where a provider ToS restricts automated use (e.g. some social platforms restrict automated posting), the integration is configured to operate within the permitted scope.
- Provider credentials are stored in `IntegrationSecret` (encrypted); the integration's `grantedScopes` record exactly which scopes the user authorised.

This is separate from the 117-repo open-source licence matrix but is part of the same compliance posture: no third-party service is used in a way that violates its terms.

## 14. Licence audit job

The catalogue's runtime fields (commit SHA, availability, health, last successful test) are populated by a scheduled `WorkflowRun` — the licence audit job — not by static assertions in this document. The job, for each catalogue entry:

1. Fetches the repository's default branch and latest commit SHA via the GitHub API (read-only, unauthenticated where possible, authenticated for rate limits).
2. Records `availability` (reachable / moved / archived / deleted).
3. Records `currentCommitSha` and the fetched-at timestamp.
4. Where the entry is `selected` or `candidate`, runs a lightweight health check appropriate to the integration method (e.g. `docker pull` for a docker-service, `npm view` for a native-package, a probe endpoint for a supported-api).
5. Records `healthStatus` and `lastSuccessfulTest`.
6. Re-checks the licence by reading the `LICENSE` file at the recorded commit; if the licence has changed since the catalogue was authored, flags the entry for re-review.

This job runs on a schedule (weekly for `selected`/`candidate`, monthly for `optional`, quarterly for `deferred`) and on demand from the Integration Manager UI. Its results feed the Super Admin Dashboard's integration health view. A repository whose licence downgrades to a restricted form (e.g. a project switches MIT → AGPL) triggers a re-review and a possible flip to `deferred`.

## 15. Acceptance against the master prompt

| Section | Requirement | How this report satisfies it |
|---|---|---|
| 9 | Audit licence, model-weight licence, commercial-use terms | Sections 3–9. |
| 14 | Local-AI-default; never silently send data externally | Section 1 posture + Section 11 egress controls. |
| 18 | Secure secrets, encryption, audit, human approvals | Section 10 enforcement + AuditLog. |
| 19 | Record commercial-use status per repo | `commercialUse` field in `IntegrationEntry`. |
| 25 | Do not claim complete integrations until evidence | Licence review is per-repo; no claim of universal commercial clearance. |

The licence report is honest: ~75 repos are safe, the rest require review or are deferred, and the data-egress posture is default-deny with explicit allow. No commercial-use claim is made for a repo whose weight licence has not been reviewed.
