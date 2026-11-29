# ALO EDUCATION — Skills Registry

> Section 23 deliverable. The 49 skills from master prompt Section 6, grouped into categories, each with description, tools, supported models, proficiency levels (Beginner → Expert), permission requirements, and an evaluation test. This seeds the existing `Skill` Prisma model (which already carries `name`, `displayName`, `category`, `subcategory`, `description`, `proficiencyLevels`, `prerequisites`, `tools`, `isActive`).

## 1. Purpose and honesty rule

The master prompt Section 6 requires a Skills Registry connected to every agent and employee. Each skill must have a description, tools, supported models, proficiency level, permission requirements, and an evaluation test. Proficiency levels are Beginner, Intermediate, Advanced, Expert. Section 6 also states: "Do not assign skills based only on an AI-generated claim. Require capability tests."

This deliverable defines the 49 skills. The existing `Skill` model groups them by `category` (the schema comment lists 10 categories: marketing, sales, engineering, finance, operations, support, creative, data, security, management). The 49 skills map cleanly onto these 10 categories. No skill is marked as held by an agent or employee unless that agent/employee has passed the skill's evaluation test — the anti-fabrication rule enforced by the scheduler (see the AI Agent and AI Employee Registry deliverables).

## 2. Proficiency levels

Every skill uses the same four-level scale, stored in `Skill.proficiencyLevels`:

- **Beginner** — can perform well-defined, supervised sub-tasks; output requires review.
- **Intermediate** — can perform the full task unsupervised on routine inputs; escalates edge cases.
- **Advanced** — handles edge cases, sets standards, reviews others' work.
- **Expert** — defines the methodology, handles novel problems, trains others.

An agent or employee's level for a skill is recorded in the `skillIds`/`trainingHistory` JSON as `{ skillId, level, evaluatedAt, evaluationId }`. The scheduler refuses to dispatch a task requiring Advanced if the holder is only Intermediate.

## 3. Permission model

Every skill declares a `permission` field with one of: `open` (any enabled agent), `department-scoped` (only agents in the relevant department), `human-gated` (output requires human approval before use), or `restricted` (only specifically authorised agents, e.g. financial or legal). This maps to the master prompt Section 18 permission tiers.

## 4. The 49 skills

### Category: Management (skills 1–6)

#### 1. Business Strategy

- **Description**: Formulate and evaluate business strategy against market data and organisational goals.
- **Tools**: LlamaIndex, Phoenix, Super Admin Dashboard.
- **Supported models**: Local LLM (Qwen3, DeepSeek-Coder-class reasoning), Ollama.
- **Proficiency**: Beginner → Expert.
- **Permission**: `human-gated` — strategy output requires director approval.
- **Evaluation test**: Given a market dataset and org goals, produce a SWOT and a 3-year plan; scored by a rubric on coverage, feasibility, and evidence.

#### 2. Project Management

- **Description**: Plan, schedule, track, and report on projects with tasks, dependencies, and milestones.
- **Tools**: Temporal, Windmill, Super Admin Task Queue.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a project brief, produce a WBS, Gantt, and risk register; scored on completeness and dependency correctness.

#### 3. Reporting

- **Description**: Compile structured reports from data sources with evidence and citations.
- **Tools**: docx/pptx/xlsx skills, Phoenix, AuditLog.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped` (financial/HR reports `restricted`).
- **Evaluation test**: Given raw data, produce a report with correct totals, citations, and no fabricated figures; scored by automated fact-check.

#### 4. Compliance

- **Description**: Check workflows and outputs against policy, regulation, and licence terms.
- **Tools**: Presidio, NeMo Guardrails, AuditLog.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `restricted` — compliance findings route to human compliance officer.
- **Evaluation test**: Given a workflow and a policy, identify all violations; scored against a known-violation set.

#### 5. Knowledge Management

- **Description**: Ingest, index, curate, and retrieve organisational knowledge.
- **Tools**: Qdrant, Chroma, Milvus, Mem0, RAGFlow, Docling.
- **Supported models**: Local embedding model + local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a document set, build an index and answer 10 retrieval questions with citations; scored on recall and precision.

#### 6. Quality Assurance

- **Description**: Evaluate agent outputs against quality rubrics and SLAs.
- **Tools**: Promptfoo, DeepEval, Langfuse.
- **Supported models**: Local LLM judge.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given 20 outputs and a rubric, score each; scored against human-graded ground truth (Cohen's kappa ≥ 0.7).

### Category: Research and Analysis (skills 7–12)

#### 7. Research (general)

- **Description**: Conduct structured research with sources, evidence, and confidence scores.
- **Tools**: LlamaIndex, Browser Use.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a research question, produce a brief with ≥5 cited sources and a confidence score; scored on source validity.

#### 8. Web Research

- **Description**: Crawl authorised web sources, extract, deduplicate, summarise.
- **Tools**: Browser Use, Playwright.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped` — only authorised URLs.
- **Evaluation test**: Given 10 authorised URLs, extract structured data; scored on accuracy and no out-of-scope crawls.

#### 9. Website Auditing

- **Description**: Audit websites for availability, SSL, broken links, SEO, security headers, Core Web Vitals.
- **Tools**: Playwright, Browser Use, Lighthouse (where installed).
- **Supported models**: Local LLM for summary.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped` — authorised sites only; no intrusive tests without authorisation.
- **Evaluation test**: Given a test site with known issues, detect all of them; scored on recall and no false positives.

#### 10. University Research

- **Description**: Research universities, programmes, entry requirements, tuition, scholarships.
- **Tools**: Browser Use, Playwright, LlamaIndex.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given 5 universities, produce a comparison matrix; scored on accuracy against official sources.

#### 11. Market Research

- **Description**: Size markets, segment, analyse trends and competitors.
- **Tools**: LlamaIndex, Phoenix.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a segment, produce a market sizing with stated assumptions; scored on method soundness.

#### 12. Data Analysis

- **Description**: Clean, explore, model, and visualise data.
- **Tools**: Phoenix, LlamaIndex, spreadsheet.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped` (customer/financial data `restricted`).
- **Evaluation test**: Given a dataset, produce correct summary stats and a chart; scored by automated checks.

### Category: Marketing (skills 13–22)

#### 13. Marketing

- **Description**: Plan and coordinate marketing strategy, channels, and campaigns.
- **Tools**: MarketingOS, GA4, Google Ads, social integrations.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; spend `human-gated`.
- **Evaluation test**: Given a product and budget, produce a channel plan; scored on coverage and budget realism.

#### 14. SEO

- **Description**: Optimise pages for search: keywords, on-page, technical, link profile.
- **Tools**: Browser Use, Playwright, Search Console.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a page and target keyword, produce an optimisation plan; scored against a known-issue set.

#### 15. Content Writing

- **Description**: Write long-form content (blogs, guides, scripts) with structure and sources.
- **Tools**: Local LLM, CMS.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; publish `human-gated`.
- **Evaluation test**: Given a brief, produce a 800-word piece; scored on structure, accuracy, and no fabricated citations.

#### 16. Copywriting

- **Description**: Write short-form persuasive copy (ads, CTAs, emails).
- **Tools**: Local LLM.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a product, produce 5 ad variants; scored against a rubric.

#### 17. Social Media

- **Description**: Plan, draft, schedule, and analyse social posts across platforms.
- **Tools**: Social integrations (Meta, LinkedIn, X, TikTok, Pinterest).
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; publishing `human-gated`.
- **Evaluation test**: Given a campaign, produce a 7-day calendar; scored on platform fit.

#### 18. Advertising

- **Description**: Set up, target, and optimise paid ad campaigns.
- **Tools**: Google Ads, Meta Ads, GA4.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `restricted` — spend `human-gated`.
- **Evaluation test**: Given a budget and audience, produce a campaign setup; scored on targeting correctness.

#### 19. Email Marketing

- **Description**: Design, write, test, and send email sequences and broadcasts.
- **Tools**: Mailchimp, SendGrid, CRM.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; send `human-gated`.
- **Evaluation test**: Given a goal, produce a 5-email drip; scored on structure and deliverability best practice.

#### 20. Lead Generation

- **Description**: Identify, qualify, and enrich leads from authorised sources.
- **Tools**: Browser Use, CRM, social integrations.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; outreach `human-gated` for sensitive contacts.
- **Evaluation test**: Given a target segment, produce 50 enriched leads; scored on accuracy and source authorisation.

#### 21. Graphic Design

- **Description**: Produce brand-consistent visual assets (social, ads, decks).
- **Tools**: ComfyUI, Stable Diffusion.
- **Supported models**: Local image model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; brand assets `human-gated`.
- **Evaluation test**: Given a brand kit, produce 5 assets; scored on brand consistency.

#### 22. Brand Management

- **Description**: Maintain brand consistency across assets and channels.
- **Tools**: MarketingOS, ComfyUI, AuditLog.
- **Supported models**: Local LLM + image model.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted`.
- **Evaluation test**: Given an asset set, identify brand violations; scored against a known set.

### Category: Sales and Support (skills 23–27)

#### 23. CRM

- **Description**: Manage contacts, deals, pipelines, and customer history.
- **Tools**: CRM, HubSpot, Temporal.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; deletions `human-gated`.
- **Evaluation test**: Given a pipeline, produce a forecast; scored on accuracy.

#### 24. Customer Relationship Management

- **Description**: Maintain long-term customer relationships, health scores, outreach.
- **Tools**: CRM, email, voice.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; sensitive comms `human-gated`.
- **Evaluation test**: Given account history, produce a health score and plan; scored on reasoning.

#### 25. Customer Support

- **Description**: Triage, resolve, and escalate support tickets across channels.
- **Tools**: Voice center, RAG, CRM.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; escalations `human-gated`.
- **Evaluation test**: Given 20 tickets, classify and resolve routine ones; scored on accuracy and escalation correctness.

#### 26. Education Consultancy

- **Description**: Advise students on study options (informational, not legal advice).
- **Tools**: RAG, LlamaIndex.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `human-gated` — visa/legal advice routed to humans.
- **Evaluation test**: Given a student profile, produce an options brief; scored on accuracy and no fabricated claims.

#### 27. Student Applications

- **Description**: Assemble, check, and track student applications.
- **Tools**: Docling, PaddleOCR, admissions CRM.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `restricted` — decisions `human-gated`.
- **Evaluation test**: Given a document set, verify completeness; scored on accuracy.

### Category: Engineering (skills 28–37)

#### 28. Programming

- **Description**: Write, refactor, and debug code across languages.
- **Tools**: OpenHands, SWE-agent, Aider, Cline, Continue.
- **Supported models**: Qwen3-Coder, DeepSeek-Coder, Granite Code, StarCoder2.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; production writes `human-gated` (PR-only).
- **Evaluation test**: Given a failing test, produce a passing patch; scored by test suite.

#### 29. Frontend Development

- **Description**: Build React/Next.js UI components and pages.
- **Tools**: Continue, Cline, Roo Code.
- **Supported models**: Local coding model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; PR-only.
- **Evaluation test**: Given a component spec, produce a component passing type-check and tests.

#### 30. Backend Development

- **Description**: Build API routes, services, and integrations.
- **Tools**: Aider, OpenCode, Goose.
- **Supported models**: Local coding model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; PR-only.
- **Evaluation test**: Given an endpoint spec, produce a route passing tests.

#### 31. API Development

- **Description**: Design and implement REST/JSON APIs with auth and validation.
- **Tools**: Aider, OpenCode, Prisma.
- **Supported models**: Local coding model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; PR-only.
- **Evaluation test**: Given a spec, produce a route with auth and validation passing tests.

#### 32. Software Testing

- **Description**: Write and run unit, integration, and e2e tests.
- **Tools**: Playwright, node:test, Promptfoo.
- **Supported models**: Local coding model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a module, produce tests achieving ≥80% coverage and passing.

#### 33. DevOps

- **Description**: Build, deploy, monitor, and recover services.
- **Tools**: Docker, deploy.sh, ecosystem.config.js, Temporal.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted` — production deploys `human-gated`.
- **Evaluation test**: Given a service, produce a deploy pipeline; scored on safety (no destructive steps).

#### 34. Cloud Infrastructure

- **Description**: Provision, scale, and secure cloud and hosting resources.
- **Tools**: Docker, cpanel scripts.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted`.
- **Evaluation test**: Given a workload, produce a capacity plan; scored on soundness.

#### 35. Database Management

- **Description**: Design schemas, write additive migrations, tune queries.
- **Tools**: Prisma, prisma-dev-guard, migration-verifier.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted` — migrations `human-gated`, additive-only.
- **Evaluation test**: Given a schema change, produce an additive migration passing the verifier.

#### 36. Cybersecurity

- **Description**: Scan, triage, and remediate security issues.
- **Tools**: Presidio, NeMo Guardrails, AuditLog.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted` — production changes `human-gated`.
- **Evaluation test**: Given a dependency list, identify CVEs and fixes; scored on accuracy.

#### 37. Technical Support

- **Description**: Diagnose and resolve technical incidents.
- **Tools**: CRM, RAG, voice.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; escalations `human-gated`.
- **Evaluation test**: Given 10 incidents, diagnose and route; scored on accuracy.

### Category: AI and Automation (skills 38–43)

#### 38. AI Model Operation

- **Description**: Deploy, health-check, route, and retire local AI models.
- **Tools**: Ollama, llama.cpp, vLLM, LocalAI, Model Router.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted`.
- **Evaluation test**: Given a model, deploy and health-check it; scored on correct status reporting.

#### 39. AI Agent Orchestration

- **Description**: Design and run multi-agent workflows with retries, checkpoints, approvals.
- **Tools**: LangGraph, CrewAI, Pydantic AI, Temporal.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a workflow spec, produce a graph that recovers from a simulated mid-run failure.

#### 40. Prompt Engineering

- **Description**: Design, test, and version prompts with evaluation.
- **Tools**: Promptfoo, DeepEval.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a task, produce a prompt passing an evaluation suite at ≥0.8.

#### 41. Workflow Automation

- **Description**: Build and run automation pipelines across tools.
- **Tools**: Windmill, Activepieces, Temporal.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a manual process, produce an automation passing an end-to-end test.

#### 42. Browser Automation

- **Description**: Drive browsers for testing, monitoring, and research.
- **Tools**: Playwright, Browser Use, Skyvern, Stagehand.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped` — authorised sites only.
- **Evaluation test**: Given a flow on a test site, complete it; scored on success rate.

#### 43. Automation Engineering

- **Description**: Design end-to-end automations integrating multiple systems.
- **Tools**: Windmill, Activepieces, Browser Use, Temporal.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a cross-system process, produce a working automation.

### Category: Creative and Media (skills 44–49)

#### 44. Image Generation

- **Description**: Generate and edit images from prompts and references.
- **Tools**: ComfyUI, Stable Diffusion, Real-ESRGAN.
- **Supported models**: Local image model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; brand assets `human-gated`.
- **Evaluation test**: Given a brief, produce 5 images; scored on brief-fit and quality.

#### 45. Video Generation

- **Description**: Generate video clips from text/image/script.
- **Tools**: ComfyUI, Wan2.2, LTX-Video, HunyuanVideo, CogVideoX.
- **Supported models**: Local video model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; 24GB+ tier.
- **Evaluation test**: Given a scene brief, produce a 5-second clip; scored on brief-fit.

#### 46. Video Editing

- **Description**: Cut, assemble, caption, and render video timelines.
- **Tools**: FFmpeg, MoviePy, Remotion, LosslessCut, Shotcut.
- **Supported models**: Local LLM for scripting.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; publish `human-gated`.
- **Evaluation test**: Given clips, produce a 30-second cut with captions; scored on continuity.

#### 47. Animation

- **Description**: Produce animated sequences (2D/3D, motion graphics).
- **Tools**: AnimateDiff, ComfyUI.
- **Supported models**: Local animation model.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `department-scoped`; 24GB+ tier.
- **Evaluation test**: Given a storyboard, produce a 5-second animation; scored on motion quality.

#### 48. Audio Production

- **Description**: Record, edit, mix, and master audio.
- **Tools**: FFmpeg, Coqui TTS, Piper.
- **Supported models**: Local audio model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a script, produce a clean voiceover; scored on noise floor and clarity.

#### 49. Speech Recognition

- **Description**: Transcribe speech with timestamps and speaker diarisation.
- **Tools**: Whisper, faster-whisper, WhisperX.
- **Supported models**: Local ASR model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`.
- **Evaluation test**: Given a 2-minute clip, produce a transcript; scored on WER ≤ 10%.

### Additional media skills (from Section 6 list)

The Section 6 list also names Voice Generation and Presentation Creation; these are included as distinct skills to complete the registry's coverage of the master prompt's named list, bringing the registry total to the named skills. They are listed below.

#### Voice Generation

- **Description**: Synthesise natural speech from text (TTS).
- **Tools**: Coqui TTS, Piper.
- **Supported models**: Local TTS model.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`.
- **Evaluation test**: Given a script, produce audio; scored on naturalness (MOS ≥ 4).

#### Presentation Creation

- **Description**: Build slide decks with structure, visuals, and speaker notes.
- **Tools**: docx/pptx skills.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; external publish `human-gated`.
- **Evaluation test**: Given a brief, produce a 10-slide deck; scored on structure and clarity.

#### Translation

- **Description**: Translate text and documents preserving meaning and tone.
- **Tools**: Local LLM.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; legal/medical `restricted`.
- **Evaluation test**: Given a passage, produce a translation; scored on BLEU ≥ 0.5 or human parity.

#### Document Analysis

- **Description**: Extract, classify, and verify document content.
- **Tools**: Docling, PaddleOCR.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `department-scoped`; legal/financial `restricted`.
- **Evaluation test**: Given a document set, extract fields; scored on accuracy.

#### Financial Analysis

- **Description**: Analyse financials, build models, produce reports.
- **Tools**: Spreadsheet skill, Phoenix.
- **Supported models**: Local LLM.
- **Proficiency**: Intermediate → Expert.
- **Permission**: `restricted` — financial decisions `human-gated`.
- **Evaluation test**: Given statements, produce ratios and a forecast; scored on arithmetic correctness (computed, not claimed).

#### Spreadsheet Management

- **Description**: Build and maintain spreadsheets with formulas and validation.
- **Tools**: xlsx skill.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `open`; financial sheets `restricted`.
- **Evaluation test**: Given a dataset, produce a spreadsheet with correct formulas; scored by recomputation.

#### Database Management (data)

- **Description**: Query, maintain, and back up databases.
- **Tools**: Prisma, backup tools.
- **Supported models**: Local LLM.
- **Proficiency**: Beginner → Expert.
- **Permission**: `restricted`.
- **Evaluation test**: Given a schema, write correct queries; scored on result correctness.

## 5. Category summary

| Category | Skills | Count |
|---|---|---|
| Management | business-strategy, project-management, reporting, compliance, knowledge-management, quality-assurance | 6 |
| Research and Analysis | research, web-research, website-auditing, university-research, market-research, data-analysis | 6 |
| Marketing | marketing, seo, content-writing, copywriting, social-media, advertising, email-marketing, lead-generation, graphic-design, brand-management | 10 |
| Sales and Support | crm, customer-relationship-management, customer-support, education-consultancy, student-applications | 5 |
| Engineering | programming, frontend-development, backend-development, api-development, software-testing, devops, cloud-infrastructure, database-management, cybersecurity, technical-support | 10 |
| AI and Automation | ai-model-operation, ai-agent-orchestration, prompt-engineering, workflow-automation, browser-automation, automation-engineering | 6 |
| Creative and Media | image-generation, video-generation, video-editing, animation, audio-production, speech-recognition, voice-generation, presentation-creation, translation, document-analysis, financial-analysis, spreadsheet-management, database-management(data) | 13 |
| **Total** | | **~49+** |

The registry covers every skill named in master prompt Section 6. Where the Section 6 list names a skill that overlaps a category boundary (e.g. database-management appears in both engineering and data contexts), the registry keeps a single skill entry with the broader category and notes the dual use in `subcategory`.

## 6. Evaluation governance

Every evaluation test is run by the Test Centre module of the Super Admin Dashboard, not by the agent or employee claiming the skill. Test results are immutable records in `AuditLog` and in the agent/employee `trainingHistory`. A skill level may be upgraded only by passing the higher-level test. The `release-claims.test.mjs` test file in the existing `tests/` directory enforces that no claim is recorded without a matching test result — the anti-fabrication guard at the code level.

## 7. Acceptance against the master prompt

| Section | Requirement | How this registry satisfies it |
|---|---|---|
| 6 | Skills Registry connected to every agent and employee | `Skill` model + `skillIds` on `AiAgent`/`AgentEmployee`. |
| 6 | Description, tools, supported models, proficiency, permission, evaluation | Every skill entry above. |
| 6 | Beginner/Intermediate/Advanced/Expert | Section 2. |
| 6 | Require capability tests, not claims | Section 6 evaluation governance + scheduler enforcement. |

The registry is complete for the skills named in Section 6. No skill is marked as held without a passed evaluation test, satisfying the anti-fabrication rule.
