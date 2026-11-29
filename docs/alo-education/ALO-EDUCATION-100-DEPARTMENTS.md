# ALO EDUCATION — 100 Departments

> Section 23 deliverable. Catalogue of the 100 departments from master prompt Section 4, grouped by the 10 organisational groups. Each department entry records the director role, AI manager role, key skills (mapped to the 49-skill registry), primary tools (mapped to the 117-repo integration registry), and an example workflow. This is a registry/catalogue; it does not imply 100 live operational departments until evidence supports it (see implementation-status deliverable).

## 1. Purpose and structure

The master prompt Section 4 names 100 departments grouped into 10 organisational groups. Section 3 requires every department to have a director, AI manager, assigned AI employees, specialist agents, skills, tasks, workflows, permissions, and performance records. Section 4 forbids empty department pages.

This document is the catalogue that seeds the `Department` Prisma model and the Super Admin Dashboard's Department Management module. Each department is described with:

- **Director role** — the senior human or AI-director-level role accountable for the department.
- **AI manager role** — the AI Department Manager (job level 5, see the AI Employee Registry) that runs day-to-day operations.
- **Key skills** — a short list drawn from the 49-skill registry (see the Skills Registry deliverable).
- **Primary tools** — tools drawn from the 117-repo integration registry (see the GitHub Integration Report).
- **Example workflow** — one concrete end-to-end workflow showing how the department uses agents, skills, tools, and approvals.

The 100 departments are presented in their master-prompt order and grouping.

## 2. Group A — Executive and Management (departments 1–10)

### 1. Executive Management

- **Director role**: Chief Executive (AI Director, level 6).
- **AI manager role**: AI Department Manager — Executive Office.
- **Key skills**: business-strategy, project-management, reporting, compliance.
- **Primary tools**: Super Admin Dashboard, AI Command Centre, Langfuse (monitoring).
- **Example workflow**: Quarterly strategy review — the AI manager compiles department performance reports, the director approves priorities, the Command Centre dispatches goal-setting tasks to each department.

### 2. Strategic Planning

- **Director role**: Director of Strategy.
- **AI manager role**: AI Department Manager — Strategy.
- **Key skills**: business-strategy, business-forecasting, market-research, reporting.
- **Primary tools**: LlamaIndex (research), Langfuse, Phoenix (analytics).
- **Example workflow**: Annual plan — agents gather market research and competitor data, the AI manager drafts a three-year plan, the director approves, tasks are dispatched to departments.

### 3. Business Operations

- **Director role**: Director of Operations.
- **AI manager role**: AI Department Manager — Operations.
- **Key skills**: project-management, workflow-automation, reporting, quality-assurance.
- **Primary tools**: Temporal (workflow), Windmill (automation), Langfuse.
- **Example workflow**: Daily operations review — agents check workflow health, flag failures, the AI manager triages, approvals route to the director for irreversible actions.

### 4. Corporate Governance

- **Director role**: Governance Director.
- **AI manager role**: AI Department Manager — Governance.
- **Key skills**: compliance, reporting, knowledge-management.
- **Primary tools**: AuditLog viewer, Presidio (PII), Langfuse.
- **Example workflow**: Policy compliance audit — agents scan workflows against policy, the AI manager produces a gap report, the director approves remediation tasks.

### 5. AI Operations Management

- **Director role**: Director of AI Operations.
- **AI manager role**: AI Department Manager — AI Operations.
- **Key skills**: ai-agent-orchestration, ai-model-operation, workflow-automation, devops.
- **Primary tools**: Model Router, CircuitBreakerState dashboard, Ollama/vLLM worker.
- **Example workflow**: Model health check — agents probe each local model, the AI manager triages failures, the director approves model retirement or replacement.

### 6. Project Management

- **Director role**: Director of Programmes.
- **AI manager role**: AI Department Manager — PMO.
- **Key skills**: project-management, reporting, workflow-automation.
- **Primary tools**: Temporal, Windmill, Super Admin Task Queue.
- **Example workflow**: Project kickoff — agents create task breakdowns, the AI manager assigns agents, the director approves budget and timeline.

### 7. Programme Management

- **Director role**: Programme Director.
- **AI manager role**: AI Department Manager — Programmes.
- **Key skills**: project-management, business-strategy, reporting.
- **Primary tools**: Temporal, Langfuse.
- **Example workflow**: Programme status rollup — agents aggregate project statuses, the AI manager produces a programme dashboard, the director reviews.

### 8. Business Intelligence

- **Director role**: BI Director.
- **AI manager role**: AI Department Manager — BI.
- **Key skills**: data-analysis, reporting, business-forecasting, data-engineering.
- **Primary tools**: Phoenix, Langfuse, LlamaIndex.
- **Example workflow**: Weekly KPI report — agents query data sources, the AI manager builds dashboards, the director publishes to leadership.

### 9. Risk Management

- **Director role**: Risk Director.
- **AI manager role**: AI Department Manager — Risk.
- **Key skills**: compliance, quality-assurance, reporting, cybersecurity.
- **Primary tools**: AuditLog viewer, Presidio, Langfuse.
- **Example workflow**: Risk register update — agents scan audit logs and incident reports, the AI manager scores risks, the director approves mitigation plans.

### 10. Quality Management

- **Director role**: Quality Director.
- **AI manager role**: AI Department Manager — Quality.
- **Key skills**: quality-assurance, compliance, reporting.
- **Primary tools**: Promptfoo, DeepEval, Langfuse.
- **Example workflow**: Quality audit — agents run evaluation suites against agent outputs, the AI manager produces a quality scorecard, the director approves improvements.

## 3. Group B — Education and Student Services (departments 11–20)

### 11. Student Counselling

- **Director role**: Director of Counselling.
- **AI manager role**: AI Department Manager — Counselling.
- **Key skills**: education-consultancy, customer-support, knowledge-management.
- **Primary tools**: RAG knowledge base, Langfuse, CRM.
- **Example workflow**: Counselling session — agent retrieves student profile and university options, the AI manager schedules follow-ups, the counsellor (human) approves the recommendation.

### 12. Study Abroad Guidance

- **Director role**: Director of Study Abroad.
- **AI manager role**: AI Department Manager — Study Abroad.
- **Key skills**: education-consultancy, university-research, document-analysis, translation.
- **Primary tools**: RAG, LlamaIndex, university-research agents.
- **Example workflow**: Country comparison — agent compares destination options, the AI manager produces a comparison matrix, the human counsellor approves.

### 13. University Research

- **Director role**: Director of University Research.
- **AI manager role**: AI Department Manager — University Research.
- **Key skills**: university-research, web-research, data-analysis, reporting.
- **Primary tools**: Browser Use, Playwright, LlamaIndex.
- **Example workflow**: Partnership scoping — agents scrape authorised university pages for programme data, the AI manager deduplicates, the director approves outreach.

### 14. University Partnerships

- **Director role**: Partnerships Director.
- **AI manager role**: AI Department Manager — Partnerships.
- **Key skills**: business-development, customer-relationship-management, reporting.
- **Primary tools**: CRM, email integration, Langfuse.
- **Example workflow**: MoU pipeline — agent tracks partnership stages, the AI manager drafts outreach, the director approves.

### 15. Student Recruitment

- **Director role**: Recruitment Director.
- **AI manager role**: AI Department Manager — Recruitment.
- **Key skills**: lead-generation, marketing, customer-relationship-management.
- **Primary tools**: CRM, MarketingOS, social integrations.
- **Example workflow**: Campaign recruitment — agent scores leads, the AI manager assigns counsellors, the director approves spend.

### 16. Student Admissions

- **Director role**: Admissions Director.
- **AI manager role**: AI Department Manager — Admissions.
- **Key skills**: document-analysis, data-analysis, compliance.
- **Primary tools**: Docling, PaddleOCR, admissions CRM.
- **Example workflow**: Application review — agent extracts documents, the AI manager verifies completeness, human admissions officer approves (human gate for irreversible decision).

### 17. Application Processing

- **Director role**: Processing Lead.
- **AI manager role**: AI Department Manager — Processing.
- **Key skills**: document-analysis, data-entry, workflow-automation.
- **Primary tools**: Docling, PaddleOCR, Temporal.
- **Example workflow**: Application routing — agent classifies documents, the AI manager routes to reviewers, the lead approves exceptions.

### 18. Academic Document Support

- **Director role**: Documents Lead.
- **AI manager role**: AI Department Manager — Documents.
- **Key skills**: document-analysis, translation, presentation-creation.
- **Primary tools**: Docling, PaddleOCR, translation models.
- **Example workflow**: Transcript translation — agent translates, the AI manager proofreads, human reviewer approves.

### 19. IELTS and English Preparation

- **Director role**: English Prep Lead.
- **AI manager role**: AI Department Manager — English Prep.
- **Key skills**: content-writing, speech-recognition, voice-generation.
- **Primary tools**: Whisper, Coqui TTS, content agents.
- **Example workflow**: Practice test — agent generates questions, the AI manager scores, the lead reviews weak areas.

### 20. Student Interview Preparation

- **Director role**: Interview Prep Lead.
- **AI manager role**: AI Department Manager — Interview Prep.
- **Key skills**: customer-support, voice-generation, speech-recognition.
- **Primary tools**: Voice agents, Whisper, TTS.
- **Example workflow**: Mock interview — voice agent conducts interview, the AI manager transcribes and scores, the lead approves feedback.

## 4. Group C — Visa and International Services (departments 21–30)

### 21. Visa Documentation Support

- **Director role**: Visa Docs Lead.
- **AI manager role**: AI Department Manager — Visa Docs.
- **Key skills**: document-analysis, compliance, knowledge-management.
- **Primary tools**: Docling, RAG, AuditLog.
- **Example workflow**: Document checklist — agent assembles checklist per destination, the AI manager verifies, human visa officer approves (human gate for legal advice).

### 22. Visa Application Support

- **Director role**: Visa Applications Lead.
- **AI manager role**: AI Department Manager — Visa Applications.
- **Key skills**: document-analysis, workflow-automation, compliance.
- **Primary tools**: Temporal, Docling, RAG.
- **Example workflow**: Application tracking — agent tracks stages, the AI manager flags delays, the lead approves submissions (human gate).

### 23. Immigration Information Research

- **Director role**: Immigration Research Lead.
- **AI manager role**: AI Department Manager — Immigration Research.
- **Key skills**: web-research, university-research, data-analysis.
- **Primary tools**: Browser Use, Playwright, LlamaIndex.
- **Example workflow**: Policy update scan — agent monitors immigration sites, the AI manager summarises changes, the lead approves dissemination (informational only, not legal advice).

### 24. Pre-Departure Support

- **Director role**: Pre-Departure Lead.
- **AI manager role**: AI Department Manager — Pre-Departure.
- **Key skills**: customer-support, knowledge-management, content-writing.
- **Primary tools**: RAG, email, content agents.
- **Example workflow**: Pre-departure briefing — agent compiles checklist, the AI manager schedules sessions, the lead approves.

### 25. Accommodation Assistance

- **Director role**: Accommodation Lead.
- **AI manager role**: AI Department Manager — Accommodation.
- **Key skills**: web-research, customer-support, data-analysis.
- **Primary tools**: Browser Use, CRM.
- **Example workflow**: Housing options — agent searches authorised housing sites, the AI manager shortlists, the lead approves referrals.

### 26. Travel and Flight Support

- **Director role**: Travel Lead.
- **AI manager role**: AI Department Manager — Travel.
- **Key skills**: web-research, customer-support, workflow-automation.
- **Primary tools**: Browser Use, CRM.
- **Example workflow**: Flight options — agent searches, the AI manager presents, the lead approves bookings (human gate for payment).

### 27. Airport and Arrival Assistance

- **Director role**: Arrival Lead.
- **AI manager role**: AI Department Manager — Arrival.
- **Key skills**: customer-support, workflow-automation, reporting.
- **Primary tools**: CRM, SMS/voice integrations.
- **Example workflow**: Arrival coordination — agent sends reminders, the AI manager tracks arrivals, the lead approves escalations.

### 28. International Student Support

- **Director role**: International Support Lead.
- **AI manager role**: AI Department Manager — International Support.
- **Key skills**: customer-support, translation, knowledge-management.
- **Primary tools**: RAG, translation, voice.
- **Example workflow**: Support ticket — agent triages, the AI manager routes, the lead approves sensitive cases.

### 29. Alumni Relations

- **Director role**: Alumni Lead.
- **AI manager role**: AI Department Manager — Alumni.
- **Key skills**: customer-relationship-management, email-marketing, content-writing.
- **Primary tools**: CRM, email, social.
- **Example workflow**: Alumni newsletter — agent drafts content, the AI manager schedules, the lead approves send.

### 30. Student Welfare Coordination

- **Director role**: Welfare Lead.
- **AI manager role**: AI Department Manager — Welfare.
- **Key skills**: customer-support, compliance, reporting.
- **Primary tools**: CRM, AuditLog.
- **Example workflow**: Welfare check — agent flags at-risk students, the AI manager schedules outreach, human welfare officer approves intervention (human gate).

## 5. Group D — Marketing and Growth (departments 31–40)

### 31. MarketingOS Operations

- **Director role**: MarketingOS Director.
- **AI manager role**: AI Department Manager — MarketingOS.
- **Key skills**: marketing, seo, content-writing, social-media, advertising, email-marketing.
- **Primary tools**: MarketingOS, GA4, Google Ads, social integrations.
- **Example workflow**: Campaign launch — agent builds content calendar, the AI manager schedules, the director approves budget.

### 32. Marketing Strategy

- **Director role**: Strategy Director (Marketing).
- **AI manager role**: AI Department Manager — Marketing Strategy.
- **Key skills**: marketing, business-strategy, market-research, reporting.
- **Primary tools**: LlamaIndex, Phoenix, MarketingOS.
- **Example workflow**: Strategy refresh — agent analyses market data, the AI manager drafts strategy, the director approves.

### 33. Search Engine Optimisation

- **Director role**: SEO Lead.
- **AI manager role**: AI Department Manager — SEO.
- **Key skills**: seo, web-research, website-auditing, content-writing.
- **Primary tools**: Browser Use, Playwright, Search Console.
- **Example workflow**: SEO audit — agent crawls authorised sites, the AI manager produces issues, the lead approves fixes.

### 34. Content Marketing

- **Director role**: Content Lead.
- **AI manager role**: AI Department Manager — Content.
- **Key skills**: content-writing, copywriting, seo, image-generation.
- **Primary tools**: ComfyUI, content agents, CMS.
- **Example workflow**: Blog pipeline — agent drafts, the AI manager edits, the lead approves publish.

### 35. Social Media Marketing

- **Director role**: Social Lead.
- **AI manager role**: AI Department Manager — Social.
- **Key skills**: social-media, content-writing, image-generation, video-generation.
- **Primary tools**: Social integrations, ComfyUI, FFmpeg.
- **Example workflow**: Social calendar — agent creates posts, the AI manager schedules, the lead approves.

### 36. Paid Advertising

- **Director role**: Ads Lead.
- **AI manager role**: AI Department Manager — Ads.
- **Key skills**: advertising, data-analysis, reporting.
- **Primary tools**: Google Ads, Meta Ads, GA4.
- **Example workflow**: Ad campaign — agent drafts ads, the AI manager sets targeting, the lead approves budget (human gate for spend).

### 37. Email Marketing

- **Director role**: Email Lead.
- **AI manager role**: AI Department Manager — Email.
- **Key skills**: email-marketing, copywriting, data-analysis.
- **Primary tools**: Mailchimp, SendGrid, CRM.
- **Example workflow**: Drip campaign — agent drafts sequence, the AI manager tests, the lead approves send.

### 38. Video Marketing

- **Director role**: Video Marketing Lead.
- **AI manager role**: AI Department Manager — Video Marketing.
- **Key skills**: video-generation, video-editing, content-writing.
- **Primary tools**: ComfyUI, FFmpeg, Wan/LTX models.
- **Example workflow**: Promo video — agent generates scenes, the AI manager assembles, the lead approves publish.

### 39. Graphic Design

- **Director role**: Design Lead.
- **AI manager role**: AI Department Manager — Design.
- **Key skills**: graphic-design, image-generation.
- **Primary tools**: ComfyUI, Stable Diffusion models.
- **Example workflow**: Asset creation — agent generates variants, the AI manager selects, the lead approves.

### 40. Brand Management

- **Director role**: Brand Director.
- **AI manager role**: AI Department Manager — Brand.
- **Key skills**: marketing, content-writing, graphic-design, compliance.
- **Primary tools**: MarketingOS, ComfyUI, AuditLog.
- **Example workflow**: Brand audit — agent scans assets, the AI manager reports inconsistencies, the director approves guidelines.

## 6. Group E — Sales and Customer Relations (departments 41–50)

### 41. Sales Management

- **Director role**: Sales Director.
- **AI manager role**: AI Department Manager — Sales.
- **Key skills**: customer-relationship-management, lead-generation, reporting, business-forecasting.
- **Primary tools**: CRM, Langfuse.
- **Example workflow**: Pipeline review — agent scores deals, the AI manager forecasts, the director approves strategy.

### 42. Lead Generation

- **Director role**: Lead Gen Lead.
- **AI manager role**: AI Department Manager — Lead Gen.
- **Key skills**: lead-generation, web-research, data-analysis.
- **Primary tools**: Browser Use, CRM, social integrations.
- **Example workflow**: Lead list — agent scrapes authorised sources, the AI manager deduplicates, the lead approves outreach.

### 43. CRM Operations

- **Director role**: CRM Lead.
- **AI manager role**: AI Department Manager — CRM Ops.
- **Key skills**: customer-relationship-management, data-analysis, workflow-automation.
- **Primary tools**: CRM, HubSpot, Temporal.
- **Example workflow**: Data hygiene — agent deduplicates contacts, the AI manager merges, the lead approves.

### 44. Customer Relationship Management

- **Director role**: CRM Director.
- **AI manager role**: AI Department Manager — CRM.
- **Key skills**: customer-relationship-management, customer-support, reporting.
- **Primary tools**: CRM, email, voice.
- **Example workflow**: Account review — agent compiles account history, the AI manager surfaces risks, the director approves plans.

### 45. Customer Support

- **Director role**: Support Lead.
- **AI manager role**: AI Department Manager — Support.
- **Key skills**: customer-support, knowledge-management, speech-recognition.
- **Primary tools**: Voice center, RAG, Whisper.
- **Example workflow**: Ticket triage — agent classifies, the AI manager routes, the lead approves escalations.

### 46. Customer Success

- **Director role**: Success Lead.
- **AI manager role**: AI Department Manager — Success.
- **Key skills**: customer-support, customer-relationship-management, reporting.
- **Primary tools**: CRM, analytics.
- **Example workflow**: Health score — agent computes scores, the AI manager flags at-risk, the lead approves outreach.

### 47. Business Development

- **Director role**: BD Director.
- **AI manager role**: AI Department Manager — BD.
- **Key skills**: business-development, lead-generation, reporting.
- **Primary tools**: CRM, LlamaIndex.
- **Example workflow**: Opportunity scan — agent researches markets, the AI manager shortlists, the director approves pursuit.

### 48. Partnership Development

- **Director role**: Partnerships Director.
- **AI manager role**: AI Department Manager — Partnerships.
- **Key skills**: business-development, customer-relationship-management, reporting.
- **Primary tools**: CRM, email.
- **Example workflow**: Partner pipeline — agent tracks stages, the AI manager drafts terms, the director approves (human gate for contracts).

### 49. Affiliate and Agent Management

- **Director role**: Affiliate Lead.
- **AI manager role**: AI Department Manager — Affiliates.
- **Key skills**: customer-relationship-management, data-analysis, reporting.
- **Primary tools**: CRM, analytics.
- **Example workflow**: Affiliate payouts — agent computes commissions, the AI manager verifies, the lead approves payment (human gate for money).

### 50. Market Expansion

- **Director role**: Expansion Director.
- **AI manager role**: AI Department Manager — Expansion.
- **Key skills**: market-research, business-strategy, lead-generation.
- **Primary tools**: LlamaIndex, Phoenix.
- **Example workflow**: Market scan — agent researches new markets, the AI manager scores, the director approves entry.

## 7. Group F — Technology and Software (departments 51–60)

### 51. Software Development

- **Director role**: Engineering Director.
- **AI manager role**: AI Department Manager — Software.
- **Key skills**: programming, frontend-development, backend-development, api-development, software-testing.
- **Primary tools**: OpenHands, SWE-agent, Aider, Cline, GitHub.
- **Example workflow**: Feature build — agent writes code in isolated branch, the AI manager runs tests, the director approves PR (human review required).

### 52. Frontend Engineering

- **Director role**: Frontend Lead.
- **AI manager role**: AI Department Manager — Frontend.
- **Key skills**: frontend-development, programming, software-testing.
- **Primary tools**: Continue, Cline, Roo Code.
- **Example workflow**: UI component — agent scaffolds, the AI manager reviews, the lead approves.

### 53. Backend Engineering

- **Director role**: Backend Lead.
- **AI manager role**: AI Department Manager — Backend.
- **Key skills**: backend-development, api-development, database-management, software-testing.
- **Primary tools**: Aider, OpenCode, Goose.
- **Example workflow**: API endpoint — agent implements, the AI manager tests, the lead approves.

### 54. Full-Stack Engineering

- **Director role**: Full-Stack Lead.
- **AI manager role**: AI Department Manager — Full-Stack.
- **Key skills**: frontend-development, backend-development, database-management, api-development.
- **Primary tools**: Plandex, OpenHands.
- **Example workflow**: Feature across stack — agent implements end to end, the AI manager tests, the lead approves.

### 55. Database Engineering

- **Director role**: DB Lead.
- **AI manager role**: AI Department Manager — Database.
- **Key skills**: database-management, data-engineering, software-testing.
- **Primary tools**: Prisma, migration tools, prisma-dev-guard.
- **Example workflow**: Migration — agent drafts additive migration, the AI manager verifies, the lead approves (additive-only, human gate).

### 56. DevOps and Infrastructure

- **Director role**: DevOps Lead.
- **AI manager role**: AI Department Manager — DevOps.
- **Key skills**: devops, cloud-infrastructure, cybersecurity, workflow-automation.
- **Primary tools**: Docker, Temporal, deploy.sh, ecosystem.config.js.
- **Example workflow**: Deploy pipeline — agent builds, the AI manager verifies staging, the lead approves production (human gate).

### 57. Cloud and Hosting Operations

- **Director role**: Cloud Lead.
- **AI manager role**: AI Department Manager — Cloud.
- **Key skills**: cloud-infrastructure, devops, cybersecurity.
- **Primary tools**: Docker, cpanel scripts.
- **Example workflow**: Capacity review — agent monitors usage, the AI manager recommends scaling, the lead approves.

### 58. Cybersecurity

- **Director role**: Security Director.
- **AI manager role**: AI Department Manager — Security.
- **Key skills**: cybersecurity, compliance, software-testing.
- **Primary tools**: Presidio, NeMo Guardrails, AuditLog.
- **Example workflow**: Vuln scan — agent scans dependencies, the AI manager triages, the director approves fixes (human gate for production changes).

### 59. Software Testing and QA

- **Director role**: QA Lead.
- **AI manager role**: AI Department Manager — QA.
- **Key skills**: software-testing, quality-assurance, programming.
- **Primary tools**: Playwright, Promptfoo, DeepEval.
- **Example workflow**: Regression suite — agent runs tests, the AI manager reports, the lead approves release.

### 60. Technical Support

- **Director role**: Tech Support Lead.
- **AI manager role**: AI Department Manager — Tech Support.
- **Key skills**: customer-support, devops, knowledge-management.
- **Primary tools**: CRM, RAG, voice.
- **Example workflow**: Incident triage — agent diagnoses, the AI manager routes, the lead approves escalations.

## 8. Group G — AI and Data (departments 61–70)

### 61. AI Research

- **Director role**: AI Research Director.
- **AI manager role**: AI Department Manager — AI Research.
- **Key skills**: ai-model-operation, prompt-engineering, data-analysis, reporting.
- **Primary tools**: LlamaIndex, Langfuse, Phoenix.
- **Example workflow**: Model evaluation — agent benchmarks models, the AI manager reports, the director approves selection.

### 62. AI Model Management

- **Director role**: Model Manager Director.
- **AI manager role**: AI Department Manager — Model Management.
- **Key skills**: ai-model-operation, devops, cloud-infrastructure.
- **Primary tools**: Ollama, vLLM, llama.cpp, Model Router.
- **Example workflow**: Model deploy — agent downloads weights, the AI manager health-checks, the director approves promotion.

### 63. AI Agent Development

- **Director role**: Agent Dev Director.
- **AI manager role**: AI Department Manager — Agent Dev.
- **Key skills**: ai-agent-orchestration, programming, prompt-engineering, software-testing.
- **Primary tools**: LangGraph, CrewAI, Pydantic AI.
- **Example workflow**: Agent build — agent implements, the AI manager tests, the director approves registration.

### 64. AI Workflow Engineering

- **Director role**: Workflow Eng Director.
- **AI manager role**: AI Department Manager — Workflow Eng.
- **Key skills**: workflow-automation, ai-agent-orchestration, programming.
- **Primary tools**: Temporal, Windmill, Activepieces.
- **Example workflow**: Workflow build — agent designs, the AI manager tests, the director approves.

### 65. Data Engineering

- **Director role**: Data Eng Director.
- **AI manager role**: AI Department Manager — Data Eng.
- **Key skills**: data-engineering, database-management, programming.
- **Primary tools**: Windmill, Temporal, Prisma.
- **Example workflow**: Pipeline build — agent implements ETL, the AI manager tests, the director approves.

### 66. Data Analytics

- **Director role**: Analytics Director.
- **AI manager role**: AI Department Manager — Analytics.
- **Key skills**: data-analysis, spreadsheet-management, reporting, business-forecasting.
- **Primary tools**: Phoenix, Langfuse.
- **Example workflow**: Dashboard build — agent queries data, the AI manager visualises, the director approves.

### 67. Business Forecasting

- **Director role**: Forecasting Director.
- **AI manager role**: AI Department Manager — Forecasting.
- **Key skills**: business-forecasting, data-analysis, reporting.
- **Primary tools**: Phoenix, LlamaIndex.
- **Example workflow**: Forecast model — agent builds model, the AI manager validates, the director approves.

### 68. Knowledge Management

- **Director role**: Knowledge Director.
- **AI manager role**: AI Department Manager — Knowledge.
- **Key skills**: knowledge-management, document-analysis, content-writing.
- **Primary tools**: RAG (Qdrant/Chroma/Milvus/Mem0/RAGFlow), Docling.
- **Example workflow**: KB ingestion — agent ingests docs, the AI manager indexes, the director approves publication.

### 69. Automation Engineering

- **Director role**: Automation Director.
- **AI manager role**: AI Department Manager — Automation.
- **Key skills**: workflow-automation, browser-automation, programming.
- **Primary tools**: Windmill, Activepieces, Browser Use.
- **Example workflow**: Automation build — agent implements, the AI manager tests, the director approves.

### 70. AI Governance and Safety

- **Director role**: AI Governance Director.
- **AI manager role**: AI Department Manager — Governance.
- **Key skills**: compliance, cybersecurity, quality-assurance, ai-model-operation.
- **Primary tools**: Presidio, NeMo Guardrails, Promptfoo, DeepEval.
- **Example workflow**: Safety audit — agent runs guardrail tests, the AI manager reports, the director approves mitigations (human gate).

## 9. Group H — Media and Creative Production (departments 71–80)

### 71. Video Production

- **Director role**: Video Director.
- **AI manager role**: AI Department Manager — Video.
- **Key skills**: video-generation, video-editing, audio-production.
- **Primary tools**: ComfyUI, FFmpeg, Wan/LTX/HunyuanVideo models.
- **Example workflow**: Short video — agent generates, the AI manager edits, the director approves publish.

### 72. Long-Form Video Production

- **Director role**: Long-Form Video Director.
- **AI manager role**: AI Department Manager — Long-Form Video.
- **Key skills**: video-generation, video-editing, content-writing, voice-generation.
- **Primary tools**: ComfyUI, FFmpeg, MoviePy, Remotion, TTS.
- **Example workflow**: 30-min educational video — agent plans chapters, generates scenes, assembles timeline, the AI manager QA, the director approves (60-min pipeline, see Media Production deliverable).

### 73. Short-Form Video Production

- **Director role**: Short-Form Lead.
- **AI manager role**: AI Department Manager — Short-Form.
- **Key skills**: video-generation, video-editing, content-writing.
- **Primary tools**: MoneyPrinterTurbo, ComfyUI, FFmpeg.
- **Example workflow**: Social clip — agent generates, the AI manager edits, the lead approves.

### 74. Animation Production

- **Director role**: Animation Director.
- **AI manager role**: AI Department Manager — Animation.
- **Key skills**: animation, video-generation, image-generation.
- **Primary tools**: AnimateDiff, ComfyUI, FFmpeg.
- **Example workflow**: Animated explainer — agent generates frames, the AI manager assembles, the director approves.

### 75. AI Avatar Production

- **Director role**: Avatar Director.
- **AI manager role**: AI Department Manager — Avatar.
- **Key skills**: image-generation, video-generation, voice-generation.
- **Primary tools**: LivePortrait, SadTalker, MuseTalk, Wav2Lip.
- **Example workflow**: Talking avatar — agent generates lip-sync, the AI manager QA, the director approves.

### 76. Audio and Voice Production

- **Director role**: Audio Director.
- **AI manager role**: AI Department Manager — Audio.
- **Key skills**: audio-production, voice-generation, speech-recognition.
- **Primary tools**: Whisper, Coqui TTS, Piper, FFmpeg.
- **Example workflow**: Podcast — agent records/transcribes, the AI manager edits, the director approves.

### 77. Photography and Image Production

- **Director role**: Photo Director.
- **AI manager role**: AI Department Manager — Photo.
- **Key skills**: image-generation, graphic-design.
- **Primary tools**: ComfyUI, Stable Diffusion, Real-ESRGAN.
- **Example workflow**: Image set — agent generates, the AI manager upscales, the director approves.

### 78. Creative Campaign Production

- **Director role**: Creative Director.
- **AI manager role**: AI Department Manager — Creative.
- **Key skills**: graphic-design, content-writing, video-generation, marketing.
- **Primary tools**: ComfyUI, MarketingOS.
- **Example workflow**: Campaign assets — agent produces, the AI manager assembles, the director approves.

### 79. Document and Presentation Production

- **Director role**: Documents Director.
- **AI manager role**: AI Department Manager — Documents.
- **Key skills**: presentation-creation, document-analysis, content-writing.
- **Primary tools**: docx/pptx skills, Docling.
- **Example workflow**: Pitch deck — agent drafts, the AI manager designs, the director approves.

### 80. Media Editing and Post-Production

- **Director role**: Post-Production Lead.
- **AI manager role**: AI Department Manager — Post.
- **Key skills**: video-editing, audio-production, image-generation.
- **Primary tools**: FFmpeg, MoviePy, LosslessCut, Shotcut.
- **Example workflow**: Edit pass — agent cuts, the AI manager colour-grades, the lead approves.

## 10. Group I — Corporate and Administration (departments 81–90)

### 81. Finance

- **Director role**: CFO.
- **AI manager role**: AI Department Manager — Finance.
- **Key skills**: financial-analysis, spreadsheet-management, reporting, compliance.
- **Primary tools**: Spreadsheet skill, AuditLog.
- **Example workflow**: Financial report — agent compiles, the AI manager verifies, the CFO approves (human gate for financial decisions).

### 82. Accounting

- **Director role**: Accounting Lead.
- **AI manager role**: AI Department Manager — Accounting.
- **Key skills**: financial-analysis, spreadsheet-management, data-analysis.
- **Primary tools**: Spreadsheet, integrations.
- **Example workflow**: Reconciliation — agent matches, the AI manager flags, the lead approves (human gate).

### 83. Budget Management

- **Director role**: Budget Director.
- **AI manager role**: AI Department Manager — Budget.
- **Key skills**: financial-analysis, business-forecasting, reporting.
- **Primary tools**: Spreadsheet, Phoenix.
- **Example workflow**: Budget plan — agent forecasts, the AI manager drafts, the director approves (human gate).

### 84. Human Resources

- **Director role**: HR Director.
- **AI manager role**: AI Department Manager — HR.
- **Key skills**: compliance, reporting, knowledge-management.
- **Primary tools**: HR system, AuditLog.
- **Example workflow**: Policy update — agent drafts, the AI manager reviews, the director approves (human gate for employment decisions).

### 85. Recruitment and Talent Management

- **Director role**: Talent Director.
- **AI manager role**: AI Department Manager — Talent.
- **Key skills**: lead-generation, data-analysis, reporting.
- **Primary tools**: CRM, LlamaIndex.
- **Example workflow**: Candidate pipeline — agent sources, the AI manager shortlists, the director approves (human gate for hiring).

### 86. Staff Training

- **Director role**: Training Lead.
- **AI manager role**: AI Department Manager — Training.
- **Key skills**: content-writing, presentation-creation, knowledge-management.
- **Primary tools**: RAG, docx/pptx skills.
- **Example workflow**: Training module — agent drafts, the AI manager reviews, the lead approves.

### 87. Legal and Compliance Coordination

- **Director role**: Compliance Director.
- **AI manager role**: AI Department Manager — Legal/Compliance.
- **Key skills**: compliance, document-analysis, reporting.
- **Primary tools**: Docling, AuditLog, Presidio.
- **Example workflow**: Compliance review — agent scans, the AI manager reports, the director approves (human gate for legal decisions).

### 88. Procurement

- **Director role**: Procurement Lead.
- **AI manager role**: AI Department Manager — Procurement.
- **Key skills**: data-analysis, reporting, customer-relationship-management.
- **Primary tools**: CRM, Spreadsheet.
- **Example workflow**: Vendor comparison — agent researches, the AI manager scores, the lead approves (human gate for spend).

### 89. Office Administration

- **Director role**: Admin Lead.
- **AI manager role**: AI Department Manager — Admin.
- **Key skills**: workflow-automation, reporting, knowledge-management.
- **Primary tools**: Windmill, Activepieces.
- **Example workflow**: Process automation — agent implements, the AI manager tests, the lead approves.

### 90. Internal Communications

- **Director role**: Comms Lead.
- **AI manager role**: AI Department Manager — Internal Comms.
- **Key skills**: content-writing, email-marketing, presentation-creation.
- **Primary tools**: Email, docx/pptx skills.
- **Example workflow**: All-hands deck — agent drafts, the AI manager designs, the lead approves.

## 11. Group J — Research and Development (departments 91–100)

### 91. Competitor Research

- **Director role**: Competitor Research Lead.
- **AI manager role**: AI Department Manager — Competitor Research.
- **Key skills**: web-research, data-analysis, reporting.
- **Primary tools**: Browser Use, Playwright, LlamaIndex.
- **Example workflow**: Competitor scan — agent scrapes authorised pages, the AI manager summarises, the lead approves.

### 92. Industry Research

- **Director role**: Industry Research Lead.
- **AI manager role**: AI Department Manager — Industry Research.
- **Key skills**: web-research, data-analysis, reporting.
- **Primary tools**: LlamaIndex, Browser Use.
- **Example workflow**: Industry report — agent gathers data, the AI manager drafts, the lead approves.

### 93. Market Research

- **Director role**: Market Research Lead.
- **AI manager role**: AI Department Manager — Market Research.
- **Key skills**: market-research, data-analysis, reporting.
- **Primary tools**: LlamaIndex, Phoenix.
- **Example workflow**: Market sizing — agent estimates, the AI manager validates, the lead approves.

### 94. Product Research

- **Director role**: Product Research Lead.
- **AI manager role**: AI Department Manager — Product Research.
- **Key skills**: data-analysis, web-research, reporting.
- **Primary tools**: LlamaIndex, Browser Use.
- **Example workflow**: Feature benchmark — agent compares, the AI manager reports, the lead approves.

### 95. Innovation and Development

- **Director role**: Innovation Director.
- **AI manager role**: AI Department Manager — Innovation.
- **Key skills**: business-strategy, programming, data-analysis.
- **Primary tools**: LangGraph, LlamaIndex.
- **Example workflow**: Prototype — agent builds, the AI manager tests, the director approves.

### 96. New Business Creation

- **Director role**: New Business Director.
- **AI manager role**: AI Department Manager — New Business.
- **Key skills**: business-strategy, business-development, market-research.
- **Primary tools**: LlamaIndex, Phoenix.
- **Example workflow**: Opportunity assessment — agent researches, the AI manager scores, the director approves.

### 97. International Market Research

- **Director role**: Intl Market Lead.
- **AI manager role**: AI Department Manager — Intl Markets.
- **Key skills**: market-research, translation, web-research.
- **Primary tools**: Browser Use, translation, LlamaIndex.
- **Example workflow**: Country report — agent translates sources, the AI manager synthesises, the lead approves.

### 98. Performance and Audit

- **Director role**: Audit Director.
- **AI manager role**: AI Department Manager — Audit.
- **Key skills**: reporting, quality-assurance, data-analysis, compliance.
- **Primary tools**: AuditLog, Langfuse, Phoenix.
- **Example workflow**: Performance audit — agent queries logs, the AI manager reports, the director approves.

### 99. Corporate Reporting

- **Director role**: Reporting Director.
- **AI manager role**: AI Department Manager — Reporting.
- **Key skills**: reporting, data-analysis, presentation-creation.
- **Primary tools**: docx/pptx/xlsx skills, Phoenix.
- **Example workflow**: Board report — agent compiles, the AI manager designs, the director approves.

### 100. Business Continuity and Recovery

- **Director role**: BCDR Director.
- **AI manager role**: AI Department Manager — BCDR.
- **Key skills**: compliance, devops, reporting, workflow-automation.
- **Primary tools**: Backup management, AuditLog, Windmill.
- **Example workflow**: Recovery drill — agent simulates failure, the AI manager times recovery, the director approves plan.

## 12. Catalogue summary

| Group | Departments | Count |
|---|---|---|
| A. Executive and Management | 1–10 | 10 |
| B. Education and Student Services | 11–20 | 10 |
| C. Visa and International Services | 21–30 | 10 |
| D. Marketing and Growth | 31–40 | 10 |
| E. Sales and Customer Relations | 41–50 | 10 |
| F. Technology and Software | 51–60 | 10 |
| G. AI and Data | 61–70 | 10 |
| H. Media and Creative Production | 71–80 | 10 |
| I. Corporate and Administration | 81–90 | 10 |
| J. Research and Development | 91–100 | 10 |
| **Total** | | **100** |

## 13. Honesty note

This document is a **catalogue/registry**. It seeds the `Department` model with 100 entries and documents the intended director role, AI manager role, skills, tools, and example workflow for each. It does **not** constitute 100 live operational departments. Per the master prompt's final instruction, "Do not claim 100 operational departments until actual tests and evidence support those claims." The implementation-status deliverable records the registration count versus the live activation count and never marks a department PASS without evidence.

The catalogue is the input to the AI Agent Registry (deliverable 4) and the AI Employee Registry (deliverable 5), which assign ~20 agents and ~20 employees per department respectively to reach the 2000/2000 targets as registry capacity, not simultaneous activation.
