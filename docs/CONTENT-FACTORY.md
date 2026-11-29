# Topic-to-Content Factory (`src/lib/production/content-factory.ts`)

- **Lineage & PII Safety:** Reads `ProductionProject`, `ResearchSource`, and `EducationalClaim` directly, runs `scrubPii()` (`src/lib/pii-filter.ts`) before any model call, and aligns read-only with canonical `AGENTS` (`src/lib/agents.ts`) without conflicting with PR #55 (`core-agent-bridge.ts`).
- **AI Router & Cost Policy:** Executes via `chainChat()` (`src/lib/ai-chain.ts`) — local Ollama first, free-tier second, deterministic fallback third; paid external AI remains blocked by `isExternalAiAllowed()`.
- **15 Platform-Specific Adaptations:** `research_article`, `seo_blog`, `fb_post`, `fb_reel_script`, `ig_reel_script`, `yt_shorts_script`, `yt_long_script`, `linkedin_post`, `ig_carousel`, `infographic_brief`, `newsletter`, `website_faq`, `short_caption`, `bn_version`, `en_version`.
- **10 Controlled Facebook Reels Angles:** `question_led`, `surprising_fact`, `myth_vs_fact`, `step_by_step`, `mistakes_to_avoid`, `case_study`, `deadline_reminder`, `student_faq`, `expert_explanation`, `story_based`.
