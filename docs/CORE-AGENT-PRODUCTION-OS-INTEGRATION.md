# Core Agent ↔ Production OS Integration Status

Baseline audited: `27ee110de82c5bba67ce46f55e901888fafc8610` (PR #54).
Integration branch: `arena/alo-production-agent-integration`.

## What this change actually connects

The Production OS continues to use its existing `chainChat` provider chain and existing service functions. Their system prompts now resolve from the canonical `AGENTS` definitions through `src/lib/production/core-agent-bridge.ts`, rather than duplicating role prompts inside the Production OS services.

| Production workflow | Canonical Core Agent roles now included in the same model prompt | Integration level |
|---|---|---|
| Educational idea generation | `trend_research`, `topic_ideation`, `research`, `safety_guardian`, `fact_check` | Prompt-composed; one provider call, not five independent runs |
| Presenter script + scene direction | `content_writer`, `video_director`, `bn_brand_voice`, `safety_guardian`, `fact_check`, `quality_critic` | Prompt-composed; one provider call, not six independent runs |

The deterministic claim analyzer and child-safety gates remain authoritative. LLM role prompts do not approve guardian consent, verify sources, override safety flags, approve scripts, or publish content.

## 40-agent inventory and honest state

The 40 definitions remain the canonical roster. “Prompt-composed” means the role's existing system prompt is included in an existing Production OS model call; it does not mean a separate agent worker, durable per-agent run, tool call, or independent review exists.

| # | Agent ID | Current evidence-based state |
|---:|---|---|
| 1 | `master_orchestrator` | Configured only; no Production OS orchestration execution |
| 2 | `trend_research` | Prompt-composed in idea generation; live trend-source retrieval not proven |
| 3 | `topic_ideation` | Prompt-composed in idea generation |
| 4 | `rag_memory` | Configured only; no Production OS RAG call proven |
| 5 | `knowledge_indexer` | Configured only |
| 6 | `research` | Prompt-composed in idea generation; source verification remains a separate human/data gate |
| 7 | `content_writer` | Prompt-composed in script generation |
| 8 | `bn_brand_voice` | Prompt-composed in script generation |
| 9 | `safety_guardian` | Prompt-composed; deterministic safety service remains authoritative |
| 10 | `fact_check` | Prompt-composed; not an independent citation verifier |
| 11 | `hook_optimizer` | Legacy API wrapper only; not wired into Production OS |
| 12 | `seo` | Configured only; deterministic SEO service remains in use |
| 13 | `caption` | Configured only |
| 14 | `hashtag` | Configured only |
| 15 | `image_prompt` | Configured only |
| 16 | `image_generator` | Configured only; provider setup remains external |
| 17 | `family_identity` | Configured only |
| 18 | `face_consistency` | Configured only |
| 19 | `video_director` | Prompt-composed in script generation |
| 20 | `video_generator` | Configured only; existing FFmpeg pipeline is separate |
| 21 | `voice` | Configured only; no TTS agent execution proven |
| 22 | `subtitle` | Configured only; existing caption pipeline is separate |
| 23 | `thumbnail` | Configured only; existing thumbnail pipeline is separate |
| 24 | `platform_formatter` | Configured only |
| 25 | `quality_critic` | Prompt-composed in script generation; no independent scoring run |
| 26 | `approval_preparer` | Configured only |
| 27 | `publisher` | Configured only; publishing queue/adapters remain the execution path |
| 28 | `comment_moderation` | Configured only |
| 29 | `community_reply` | Configured only |
| 30 | `analytics` | Configured only; existing platform analytics service is separate |
| 31 | `weekly_learning` | Configured only; no closed-loop learning run proven |
| 32 | `telegram` | Configured only |
| 33 | `cost_router` | Configured only |
| 34 | `retry_recovery` | Configured only |
| 35 | `audit_security` | Configured only |
| 36 | `backup` | Configured only |
| 37 | `notification` | Configured only |
| 38 | `oauth_health` | Configured only |
| 39 | `token_refresh` | Configured only |
| 40 | `queue_supervisor` | Configured only |

## Remaining integration work

1. Add durable per-agent execution identity, input/output hashes, status, provider/model, duration, token/cost metrics, and error records. Do not reuse MarketingOS `TaskExecution` without verifying tenant and schema compatibility.
2. Implement typed Production OS tool adapters and map each role's declared tools to actual registered tools. Unknown tools must fail closed; do not silently drop them.
3. Add independent research retrieval/citation verification and independent SafetyGuardian/FactCheck review records. A composed prompt is not an independent review.
4. Connect SEO, captions, hashtags, media, publishing, analytics, and weekly learning roles to existing services with explicit stage contracts and approval boundaries.
5. Implement and verify the ProductionJob handler dispatcher, retries, dead-letter behavior, and recovery. Queue claim alone is not completion.
6. Keep all publishing actions approval-gated. Never bypass child/guardian consent or platform OAuth/audit requirements.
7. Add integration tests for real execution and failure paths; source-level assertions alone are not sufficient.

## Explicit non-claims

This change does not create 40 independent running workers, does not connect all 40 agents, does not create missing tool implementations, does not establish live trend research, does not independently verify claims, does not enable autonomous publishing, and does not deploy to the VPS.
