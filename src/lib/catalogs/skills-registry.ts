/**
 * ALO EDUCATION — Central Skills Registry
 *
 * Source: Section 6 of the Master AI Ecosystem prompt (49 skill categories).
 *
 * This registry is the single source of truth for the capabilities attached to
 * every AI agent and AI employee. Skills are NEVER assigned based on a
 * self-claimed capability: each skill requires a passing capability test
 * (evaluationTest) and the right permission scope before it can be assigned.
 *
 * The registry is ADDITIVE — it does not modify or replace any existing file.
 */

export type ProficiencyLevel = "Beginner" | "Intermediate" | "Advanced" | "Expert";

export type SkillCategory =
  | "Business & Strategy"
  | "Marketing & Growth"
  | "Sales & CRM"
  | "Education & Student Services"
  | "Software Engineering"
  | "AI & Data"
  | "Media Production"
  | "Operations & Compliance";

export interface SkillDefinition {
  /** slug, e.g. "seo-auditing" */
  id: string;
  /** Display name, e.g. "SEO Auditing" */
  name: string;
  /** One of the eight official skill categories */
  category: SkillCategory;
  /** 1-2 sentence description */
  description: string;
  /** 2-5 real tool names */
  tools: string[];
  /** Models that can perform this skill well */
  supportedModels: string[];
  /** Typically all four levels */
  proficiencyLevels: ProficiencyLevel[];
  /** Permission scope required to assign this skill */
  permissionRequired: string;
  /** Description of the capability test required before assignment */
  evaluationTest: string;
  /** Tasks per hour estimate, 1-20 */
  defaultCapacity: number;
}

export const SKILLS_REGISTRY: SkillDefinition[] = [
  // =====================================================================
  // Business & Strategy
  // =====================================================================
  {
    id: "business-strategy",
    name: "Business Strategy",
    category: "Business & Strategy",
    description:
      "Formulates corporate, department, and product strategy, including positioning, competitive analysis, and OKR cascades aligned to the 100-department organisation.",
    tools: ["LlamaIndex", "LangGraph", "Arize Phoenix", "Windmill"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:executive",
    evaluationTest:
      "Produce a 1-year strategy brief for a sample department with positioning, OKRs, risks, and KPIs, scored by a human strategist against a rubric.",
    defaultCapacity: 4,
  },
  {
    id: "project-management",
    name: "Project Management",
    category: "Business & Strategy",
    description:
      "Plans, schedules, and tracks projects end-to-end: scope, milestones, dependencies, risks, and approval gates across MarketingOS, software, and media projects.",
    tools: ["Temporal", "Windmill", "LangGraph", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:manager",
    evaluationTest:
      "Build a project plan for a sample campaign with WBS, Gantt, risks, and approval gates, verified against the actual schedule by a human PM.",
    defaultCapacity: 8,
  },
  {
    id: "research",
    name: "Research",
    category: "Business & Strategy",
    description:
      "Conducts structured primary and secondary research with explicit sources, citations, and confidence scoring, used by strategy, product, and market teams.",
    tools: ["LlamaIndex", "Qdrant", "Playwright", "Browser Use"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "scope:public-web",
    evaluationTest:
      "Produce a cited research brief on a sample topic with at least 8 verifiable sources and a confidence score per finding.",
    defaultCapacity: 6,
  },
  {
    id: "web-research",
    name: "Web Research",
    category: "Business & Strategy",
    description:
      "Crawls, extracts, and synthesises information from authorised public websites with evidence, timestamps, and source links, never inventing results.",
    tools: ["Playwright", "Browser Use", "Skyvern", "Stagehand"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "scope:public-web",
    evaluationTest:
      "Extract structured data from 10 sample pages with field-level accuracy above 95% and a working source link per record.",
    defaultCapacity: 12,
  },
  {
    id: "website-auditing",
    name: "Website Auditing",
    category: "Business & Strategy",
    description:
      "Audits authorised websites for availability, DNS, SSL, broken links, performance, Core Web Vitals, security headers, accessibility, and SEO metadata.",
    tools: ["Playwright", "Browser Use", "Lighthouse CLI", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "scope:public-web",
    evaluationTest:
      "Run a full audit on a sample authorised domain and reproduce every finding manually; no fabricated issues accepted.",
    defaultCapacity: 10,
  },
  {
    id: "seo",
    name: "SEO",
    category: "Business & Strategy",
    description:
      "Optimises on-page, technical, and content SEO: keyword research, internal linking, schema, sitemaps, and rank tracking across ALO EDUCATION websites.",
    tools: ["Playwright", "LlamaIndex", "Qdrant", "Langfuse"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Produce an SEO fix backlog for a sample page with prioritised recommendations and measurable expected impact.",
    defaultCapacity: 8,
  },
  {
    id: "reporting",
    name: "Reporting",
    category: "Business & Strategy",
    description:
      "Assembles operational, board, and regulatory reports from audited data with consistent templates, version control, and honest figures.",
    tools: ["LlamaIndex", "Windmill", "Remotion", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:manager",
    evaluationTest:
      "Build a sample board report from a provided dataset where every figure recomputes against the source data.",
    defaultCapacity: 6,
  },
  {
    id: "quality-assurance",
    name: "Quality Assurance",
    category: "Business & Strategy",
    description:
      "Defines quality standards, samples AI-generated output before publication, and runs capability tests before skill assignment.",
    tools: ["DeepEval", "Promptfoo", "Langfuse", "Qdrant"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:admin",
    evaluationTest:
      "Author a QA test suite for a sample workflow that catches at least 90% of seeded defects in a blind run.",
    defaultCapacity: 8,
  },
  {
    id: "compliance",
    name: "Compliance",
    category: "Business & Strategy",
    description:
      "Monitors regulatory, data-protection, and contractual compliance, escalating breaches and ensuring human approval on sensitive or irreversible actions.",
    tools: ["Microsoft Presidio", "NeMo Guardrails", "Langfuse", "Windmill"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:compliance",
    evaluationTest:
      "Audit a sample process for regulatory gaps against a provided regulation and produce a corrective action list.",
    defaultCapacity: 5,
  },
  {
    id: "knowledge-management",
    name: "Knowledge Management",
    category: "Business & Strategy",
    description:
      "Maintains the central knowledge base, embeddings, and retrieval pipelines, including ingestion, freshness, and retrieval quality.",
    tools: ["Qdrant", "Chroma", "Milvus", "Mem0"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:admin",
    evaluationTest:
      "Ingest 50 sample documents and achieve retrieval recall above 85% on a 20-question benchmark.",
    defaultCapacity: 8,
  },

  // =====================================================================
  // Marketing & Growth
  // =====================================================================
  {
    id: "content-writing",
    name: "Content Writing",
    category: "Marketing & Growth",
    description:
      "Writes blog posts, guides, case studies, and long-form content aligned to keyword and funnel strategy, with brand voice and source accuracy.",
    tools: ["LangGraph", "LlamaIndex", "Qdrant", "DeepEval"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Write a 1,200-word guide on a sample topic that passes plagiarism, readability, and factual accuracy checks.",
    defaultCapacity: 6,
  },
  {
    id: "copywriting",
    name: "Copywriting",
    category: "Marketing & Growth",
    description:
      "Crafts ad copy, landing page copy, email subject lines, and CTAs optimised for conversion, with A/B variants where requested.",
    tools: ["LangGraph", "DeepEval", "Langfuse", "Qdrant"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Produce 3 ad variants for a sample offer with distinct angles and a predicted CTR rationale reviewed by a human marketer.",
    defaultCapacity: 10,
  },
  {
    id: "marketing",
    name: "Marketing",
    category: "Marketing & Growth",
    description:
      "Plans and orchestrates campaigns across organic and paid channels via MarketingOS, including budget pacing, audience, and creative mix.",
    tools: ["LangGraph", "Windmill", "Temporal", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Build a 30-day campaign plan with channel mix, budget, KPIs, and a measurement plan reviewed by a human marketer.",
    defaultCapacity: 6,
  },
  {
    id: "social-media",
    name: "Social Media",
    category: "Marketing & Growth",
    description:
      "Plans, generates, and schedules organic social posts across Instagram, TikTok, LinkedIn, and YouTube, including community replies and trend tracking.",
    tools: ["LangGraph", "ComfyUI", "Windmill", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Produce a 7-day calendar with platform-native posts and at least one trending hook, reviewed by a human social lead.",
    defaultCapacity: 10,
  },
  {
    id: "advertising",
    name: "Advertising",
    category: "Marketing & Growth",
    description:
      "Manages Google, Meta, and TikTok paid campaigns: budget pacing, creative testing, audience building, and ROAS optimisation, with budget changes human-approved.",
    tools: ["LangGraph", "Langfuse", "Arize Phoenix", "Windmill"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Optimise a sample campaign budget across 3 ad sets and justify each change against ROAS and spend data.",
    defaultCapacity: 8,
  },
  {
    id: "email-marketing",
    name: "Email Marketing",
    category: "Marketing & Growth",
    description:
      "Builds lifecycle, nurture, and broadcast email sequences, monitors deliverability, and segments audiences from CRM data.",
    tools: ["LangGraph", "Windmill", "Mem0", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:marketing",
    evaluationTest:
      "Build a 5-step nurture sequence with deliverability-checked subject lines and a segmentation rule set.",
    defaultCapacity: 8,
  },

  // =====================================================================
  // Sales & CRM
  // =====================================================================
  {
    id: "lead-generation",
    name: "Lead Generation",
    category: "Sales & CRM",
    description:
      "Sources, enriches, and scores leads from web, events, and partnerships, routing qualified leads into the CRM within agreed SLAs.",
    tools: ["Playwright", "Browser Use", "Windmill", "Mem0"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:sales",
    evaluationTest:
      "Generate and enrich 50 sample leads with verified contact data and a defensible score for each.",
    defaultCapacity: 12,
  },
  {
    id: "crm",
    name: "CRM",
    category: "Sales & CRM",
    description:
      "Maintains the CRM schema, automations, data hygiene, duplicate handling, and integration with MarketingOS and the contact centre.",
    tools: ["Windmill", "Temporal", "LangGraph", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:sales",
    evaluationTest:
      "Design a deduplication and enrichment automation for a sample CRM extract and verify on a test dataset.",
    defaultCapacity: 8,
  },
  {
    id: "customer-support",
    name: "Customer Support",
    category: "Sales & CRM",
    description:
      "Handles inbound queries across chat, email, voice, and WhatsApp, drafts replies, and escalates sensitive cases to humans.",
    tools: ["LangGraph", "Whisper", "Mem0", "Qdrant"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:support",
    evaluationTest:
      "Resolve 20 sample tickets with correct, on-brand replies and correct escalation decisions on sensitive cases.",
    defaultCapacity: 16,
  },

  // =====================================================================
  // Education & Student Services
  // =====================================================================
  {
    id: "education-consultancy",
    name: "Education Consultancy",
    category: "Education & Student Services",
    description:
      "Advises students on courses, countries, careers, and budgets, producing personalised plans with sensitive advice human-approved.",
    tools: ["LangGraph", "Mem0", "Qdrant", "Whisper"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:education",
    evaluationTest:
      "Produce a sample counselling plan for a student profile and have a human consultant validate every recommendation.",
    defaultCapacity: 6,
  },
  {
    id: "university-research",
    name: "University Research",
    category: "Education & Student Services",
    description:
      "Maintains a structured knowledge base of universities, courses, entry requirements, deadlines, and scholarships, refreshed on a schedule.",
    tools: ["Playwright", "Browser Use", "LlamaIndex", "Qdrant"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:education",
    evaluationTest:
      "Build 10 university profiles with cited entry requirements and deadlines, all verified against the official source.",
    defaultCapacity: 10,
  },
  {
    id: "student-applications",
    name: "Student Applications",
    category: "Education & Student Services",
    description:
      "Operates the application pipeline: form completion, document checklist, submission, and status tracking, with final offers human-approved.",
    tools: ["Docling", "PaddleOCR", "Windmill", "Temporal"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:education",
    evaluationTest:
      "Process 5 sample applications end-to-end with correct checklists and zero fabricated document data.",
    defaultCapacity: 10,
  },
  {
    id: "document-analysis",
    name: "Document Analysis",
    category: "Education & Student Services",
    description:
      "Extracts, classifies, and validates data from transcripts, certificates, contracts, and IDs, with PII handling and human verification on critical fields.",
    tools: ["Docling", "PaddleOCR", "Microsoft Presidio", "Qdrant"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "approval:human",
    evaluationTest:
      "Extract structured fields from 20 sample documents above 95% accuracy with PII correctly masked.",
    defaultCapacity: 14,
  },
  {
    id: "translation",
    name: "Translation",
    category: "Education & Student Services",
    description:
      "Translates documents, web content, and communications across the major destination-country languages, with certified translations human-reviewed.",
    tools: ["LangGraph", "Docling", "Qdrant", "Whisper"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:education",
    evaluationTest:
      "Translate 5 sample documents and achieve human-reviewed fluency and accuracy above 90%.",
    defaultCapacity: 10,
  },

  // =====================================================================
  // Software Engineering
  // =====================================================================
  {
    id: "data-analysis",
    name: "Data Analysis",
    category: "Software Engineering",
    description:
      "Analyses operational, marketing, and student data to produce KPIs, dashboards, and ad-hoc insights for the Super Admin Dashboard.",
    tools: ["LlamaIndex", "Arize Phoenix", "Langfuse", "Windmill"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:data",
    evaluationTest:
      "Produce a dashboard and 3 insights from a sample dataset where every figure recomputes against the source.",
    defaultCapacity: 8,
  },
  {
    id: "financial-analysis",
    name: "Financial Analysis",
    category: "Software Engineering",
    description:
      "Performs forecasting, variance, margin, and cash-flow analysis from financial data, with all material outputs human-approved.",
    tools: ["LangGraph", "Windmill", "Langfuse", "Docling"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:finance",
    evaluationTest:
      "Build a 12-month forecast from a sample ledger and justify every assumption with a citation or calculation.",
    defaultCapacity: 5,
  },
  {
    id: "spreadsheet-management",
    name: "Spreadsheet Management",
    category: "Software Engineering",
    description:
      "Builds and maintains spreadsheets, formulas, pivot tables, and automations for finance, ops, and reporting teams.",
    tools: ["LangGraph", "Windmill", "LlamaIndex", "Docling"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:manager",
    evaluationTest:
      "Build a sample budget template with formulas and a pivot summary that recomputes correctly on a test dataset.",
    defaultCapacity: 10,
  },
  {
    id: "database-management",
    name: "Database Management",
    category: "Software Engineering",
    description:
      "Designs schemas, migrations, indexing, and replication with additive-only migrations and rollback plans for production data.",
    tools: ["Aider", "Temporal", "Langfuse", "Microsoft Presidio"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Author an additive migration for a sample schema and a working rollback path, verified by a human DBA.",
    defaultCapacity: 6,
  },
  {
    id: "programming",
    name: "Programming",
    category: "Software Engineering",
    description:
      "Writes, refactors, and reviews code across the ALO EDUCATION repositories in isolated workspaces, with human review before merge.",
    tools: ["OpenHands", "Aider", "Cline", "Continue"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Resolve 5 sample issues with passing tests and a clean diff reviewed by a human engineer.",
    defaultCapacity: 8,
  },
  {
    id: "frontend-development",
    name: "Frontend Development",
    category: "Software Engineering",
    description:
      "Builds Next.js, React, and mobile web interfaces for MarketingOS, the Super Admin Dashboard, and student-facing apps with accessibility in mind.",
    tools: ["Cline", "Continue", "Playwright", "DeepEval"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Implement a sample component with passing Playwright E2E tests and no accessibility violations.",
    defaultCapacity: 8,
  },
  {
    id: "backend-development",
    name: "Backend Development",
    category: "Software Engineering",
    description:
      "Develops APIs, services, and integrations with strict project-level isolation and human approval for production deploys.",
    tools: ["Aider", "OpenHands", "Temporal", "Langfuse"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Implement a sample API with passing integration tests and a documented contract.",
    defaultCapacity: 8,
  },
  {
    id: "api-development",
    name: "API Development",
    category: "Software Engineering",
    description:
      "Designs, versions, and documents REST and GraphQL APIs with auth, rate limits, and OpenAPI specs across ALO EDUCATION services.",
    tools: ["Aider", "OpenHands", "Langfuse", "Windmill"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Design and document a sample API with auth, rate limits, and an OpenAPI spec that passes linting.",
    defaultCapacity: 7,
  },
  {
    id: "software-testing",
    name: "Software Testing",
    category: "Software Engineering",
    description:
      "Builds and runs unit, integration, E2E, and regression suites, blocking releases until tests pass and human approval is given.",
    tools: ["Playwright", "DeepEval", "Promptfoo", "Langfuse"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Author a regression suite for a sample feature that catches at least 90% of seeded defects.",
    defaultCapacity: 10,
  },
  {
    id: "cybersecurity",
    name: "Cybersecurity",
    category: "Software Engineering",
    description:
      "Runs security testing, dependency scanning, PII handling, and audit logging, blocking unrestricted agent access to production and customer data.",
    tools: ["Microsoft Presidio", "NeMo Guardrails", "DeepEval", "Langfuse"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:security",
    evaluationTest:
      "Run a security review on a sample service and reproduce every finding manually.",
    defaultCapacity: 5,
  },
  {
    id: "devops",
    name: "DevOps",
    category: "Software Engineering",
    description:
      "Runs CI/CD, staging and production environments, secrets, and rollout gates with explicit human approval before production deployment.",
    tools: ["Temporal", "Windmill", "Langfuse", "Arize Phoenix"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:engineering",
    evaluationTest:
      "Build a CI pipeline for a sample repo that gates production deploy behind a passing test suite and human approval.",
    defaultCapacity: 7,
  },
  {
    id: "cloud-infrastructure",
    name: "Cloud Infrastructure",
    category: "Software Engineering",
    description:
      "Manages cloud accounts, cost, capacity, and GPU worker provisioning for local AI models and media rendering workloads.",
    tools: ["Temporal", "Windmill", "Langfuse", "Arize Phoenix"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:admin",
    evaluationTest:
      "Produce a capacity and cost plan for a sample GPU workload and justify every assumption.",
    defaultCapacity: 5,
  },

  // =====================================================================
  // AI & Data
  // =====================================================================
  {
    id: "ai-model-operation",
    name: "AI Model Operation",
    category: "AI & Data",
    description:
      "Operates local AI models via Ollama, llama.cpp, vLLM, and LocalAI, maintaining the central model registry and the model router.",
    tools: ["Ollama", "vLLM", "llama.cpp", "LocalAI"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:admin",
    evaluationTest:
      "Serve a sample model locally and produce a health, context-length, and latency report verified by a human operator.",
    defaultCapacity: 6,
  },
  {
    id: "ai-agent-orchestration",
    name: "AI Agent Orchestration",
    category: "AI & Data",
    description:
      "Designs durable, recoverable multi-agent workflows with checkpoints, retries, timeouts, and human approval gates.",
    tools: ["LangGraph", "Temporal", "CrewAI", "Pydantic AI"],
    supportedModels: ["qwen3-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:admin",
    evaluationTest:
      "Build a sample multi-agent workflow that recovers after a forced restart and respects an approval gate.",
    defaultCapacity: 6,
  },
  {
    id: "prompt-engineering",
    name: "Prompt Engineering",
    category: "AI & Data",
    description:
      "Designs, versions, and evaluates prompts and prompt templates using evaluation suites, with measurable quality before promotion.",
    tools: ["Promptfoo", "DeepEval", "Langfuse", "LangGraph"],
    supportedModels: ["qwen3-coder", "deepseek-coder", "gpt-oss", "granite-code"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:data",
    evaluationTest:
      "Improve a sample prompt and demonstrate measurable gain on a held-out evaluation set.",
    defaultCapacity: 10,
  },
  {
    id: "workflow-automation",
    name: "Workflow Automation",
    category: "AI & Data",
    description:
      "Builds reusable automations that remove repetitive work across departments, with monitoring, retries, and recovery after restart.",
    tools: ["Windmill", "Activepieces", "Temporal", "Dify"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "role:manager",
    evaluationTest:
      "Automate a sample repetitive process end-to-end with monitoring and a working failure-recovery path.",
    defaultCapacity: 10,
  },
  {
    id: "browser-automation",
    name: "Browser Automation",
    category: "AI & Data",
    description:
      "Drives headless browsers for testing, research, and scraping on authorised sites, never performing intrusive actions without explicit authorisation.",
    tools: ["Playwright", "Browser Use", "Skyvern", "Stagehand"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "scope:public-web",
    evaluationTest:
      "Automate a sample authorised workflow and reproduce results across two runs with no intrusive actions.",
    defaultCapacity: 12,
  },

  // =====================================================================
  // Media Production
  // =====================================================================
  {
    id: "graphic-design",
    name: "Graphic Design",
    category: "Media Production",
    description:
      "Creates brand-consistent visual assets: social posts, ad creatives, infographics, decks, and landing page hero art.",
    tools: ["ComfyUI", "Remotion", "LangGraph", "DeepEval"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Produce a sample creative set that passes brand consistency and resolution checks.",
    defaultCapacity: 10,
  },
  {
    id: "image-generation",
    name: "Image Generation",
    category: "Media Production",
    description:
      "Generates, retouches, and upscales brand-consistent imagery for marketing, social, web, and partner campaigns.",
    tools: ["ComfyUI", "Real-ESRGAN", "LangGraph", "DeepEval"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Generate 20 sample images that meet a brand and quality brief, with no watermark or licence violations.",
    defaultCapacity: 14,
  },
  {
    id: "video-generation",
    name: "Video Generation",
    category: "Media Production",
    description:
      "Produces text-to-video, image-to-video, and script-to-video assets via ComfyUI and open video models, supporting long-form up to 60 minutes.",
    tools: ["ComfyUI", "Wan2.2", "HunyuanVideo", "LTX-Video"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Generate a 30-second sample video from a brief and pass a quality and continuity review by a human editor.",
    defaultCapacity: 4,
  },
  {
    id: "video-editing",
    name: "Video Editing",
    category: "Media Production",
    description:
      "Handles cutting, colour, sound mix, subtitles, and enhancement of all media assets before publication and distribution.",
    tools: ["FFmpeg", "MoviePy", "LosslessCut", "Shotcut"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Edit a sample multi-clip sequence to a brief with synced audio and burned-in subtitles.",
    defaultCapacity: 8,
  },
  {
    id: "animation",
    name: "Animation",
    category: "Media Production",
    description:
      "Creates 2D motion graphics, explainer animations, and animated brand assets, with reusable templates stored in the asset library.",
    tools: ["ComfyUI", "AnimateDiff", "Remotion", "FFmpeg"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Produce a 15-second motion graphics piece that meets a brand and timing brief.",
    defaultCapacity: 5,
  },
  {
    id: "audio-production",
    name: "Audio Production",
    category: "Media Production",
    description:
      "Produces voiceovers, dubbing, podcasts, and sound design, with multilingual support and transcription-backed subtitles.",
    tools: ["Whisper", "Coqui TTS", "Piper", "FFmpeg"],
    supportedModels: ["whisper", "faster-whisper"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Produce a sample voiceover and podcast episode with clean mix and accurate transcription.",
    defaultCapacity: 6,
  },
  {
    id: "speech-recognition",
    name: "Speech Recognition",
    category: "Media Production",
    description:
      "Transcribes speech to text for counselling calls, interviews, podcasts, and video subtitles, with speaker diarisation where required.",
    tools: ["Whisper", "faster-whisper", "WhisperX"],
    supportedModels: ["whisper", "faster-whisper"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Transcribe 30 minutes of sample audio above 90% word accuracy with correct speaker labels.",
    defaultCapacity: 16,
  },
  {
    id: "voice-generation",
    name: "Voice Generation",
    category: "Media Production",
    description:
      "Generates natural, brand-consistent voiceovers and AI presenter voices, with multilingual support and persona consistency.",
    tools: ["Coqui TTS", "Piper", "FFmpeg"],
    supportedModels: ["whisper", "faster-whisper"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Generate a sample voiceover that passes a clarity and brand-voice review by a human producer.",
    defaultCapacity: 12,
  },
  {
    id: "presentation-creation",
    name: "Presentation Creation",
    category: "Media Production",
    description:
      "Produces decks, proposals, and reports with templates, version control, and brand consistency for executive and partner use.",
    tools: ["Remotion", "Docling", "LangGraph", "Qdrant"],
    supportedModels: ["qwen3-coder", "gpt-oss"],
    proficiencyLevels: ["Beginner", "Intermediate", "Advanced", "Expert"],
    permissionRequired: "department:media",
    evaluationTest:
      "Build a 10-slide sample deck from a brief that passes brand and content accuracy checks.",
    defaultCapacity: 8,
  },
];
