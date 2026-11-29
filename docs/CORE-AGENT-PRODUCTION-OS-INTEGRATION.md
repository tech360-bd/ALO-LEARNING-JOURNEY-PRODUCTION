# Core Agent <-> Production OS Integration Status (Reconciled PR #54 + PR #55)

Reconciled on branch `arena/910dafda-alo-learning-journey-productio` without duplicating role prompts or overwriting existing deterministic safety gates.

## Canonical Bridge (`src/lib/production/core-agent-bridge.ts`)

`getCoreAgent()` and `composeCoreAgentPrompt()` resolve prompts directly from the canonical 40-agent roster (`AGENTS` in `src/lib/agents.ts`):

| Workflow | Canonical Roles Composed | Execution Mode |
| --- | --- | --- |
| `generateEducationalIdeas` (`ideas-research.ts`) | `trend_research`, `topic_ideation`, `research`, `safety_guardian`, `fact_check` | Prompt-composed via `chainChat` |
| `generatePresenterScript` (`script-storyboard.ts`) | `content_writer`, `video_director`, `bn_brand_voice`, `safety_guardian`, `fact_check`, `quality_critic` | Prompt-composed via `chainChat` |
| `generateMultiFormatBundle` (`content-factory.ts`) | `trend_research`, `content_writer`, `bn_brand_voice`, `seo`, `platform_formatter`, `safety_guardian` | Prompt-composed via `chainChat` + `scrubPii` |

Deterministic claim analysis, child-safety review, FFprobe quality checks, and publishing approval gates remain authoritative and cannot be bypassed by model prompts.
