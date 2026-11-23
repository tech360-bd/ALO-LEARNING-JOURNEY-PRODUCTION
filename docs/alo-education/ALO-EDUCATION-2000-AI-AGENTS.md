# ALO EDUCATION — 2000 AI Agents

> Section 23 deliverable. Defines the AI Agent Registry schema (14 fields from Section 5), the resource-aware scheduling approach, the agent-versus-job distinction, and a phased plan to register 2000 agents across 100 departments (~20 per department). Honest about registry capacity versus live activation.

## 1. Honest framing (read first)

The master prompt Section 5 sets a target of 2,000 registered AI agents and a target of 2,000 registered AI employees. Section 5 also states explicitly: "Do not run all 4,000 profiles simultaneously. Use resource-aware scheduling and task-based activation." The final instruction of the master prompt forbids claiming "2,000 active agents" until evidence supports it.

This document therefore distinguishes three states precisely:

- **Registered** — an `AiAgent` row exists in the registry with all 14 fields populated. This is a capacity/registry number. The 2,000 target is a registration target.
- **Enabled** — `isEnabled = true` on the registry row. The agent is eligible for assignment but is not currently executing.
- **Active** — the agent is currently executing a task (status `active`/`busy` on the linked `AgentEmployee` slot, or a `WorkflowRun` step is in flight). The number of simultaneously active agents is bounded by hardware (see the Model-Hardware Report) and is far smaller than 2,000.

The 2,000-agent target is a **registry/scheduling capacity target**, not a claim of 2,000 simultaneously active agents. No claim of 2,000 active agents is made anywhere in these 15 documents.

## 2. AI Agent Registry schema (14 fields)

Master prompt Section 5 lists 14 fields per agent. The table below maps each to the existing `AiAgent` Prisma model and the additive fields required to carry the full registry. The base `AiAgent` model already exists (see `ALO-EDUCATION-CURRENT-STATE-AUDIT.md` Section 4.2); the additional fields are additive columns in a future migration (see the Database-Impact deliverable).

| # | Section 5 field | Storage | Existing? | Notes |
|---|---|---|---|---|
| 1 | Unique ID | `AiAgent.id` (cuid) | Yes | Primary key. |
| 2 | Name | `AiAgent.name` | Yes | Human-readable. |
| 3 | Department | `AiAgent.departmentId` (FK to `Department`) | Additive | Links to 100-dept catalogue. |
| 4 | Role | `AiAgent.type` + `AgentProfile.role` | Yes | Specialised role (e.g. "SEO crawler"). |
| 5 | Manager | `AiAgent.managerEmployeeId` (FK to `AgentEmployee`) | Additive | The AI employee that supervises this agent. |
| 6 | Skills | `AiAgent.skillIds` (JSON array of `Skill.id`) | Additive | Multiple skills per agent; each must be tested (Section 6). |
| 7 | Model assignment | `AgentModelAssignment` (existing relation) | Yes | Local-AI-default; external paid APIs disabled by default. |
| 8 | Tools | `AiAgent.tools` (JSON array of tool slugs from integration registry) | Additive | Per-agent tool allow-list. |
| 9 | Project permissions | `AiAgent.projectScopes` (JSON: project IDs + permission level) | Additive | Project/department/agent-level permissions (Section 18). |
| 10 | Memory access | `AiAgent.memoryScopes` (JSON: KB IDs + read/write) | Additive | Scoped RAG memory; never blanket customer-data access. |
| 11 | Task queue | `WorkflowRun` rows filtered by `assignedAgentId` | Yes (via Workflow) | Pull-based queue; agent claims next eligible task. |
| 12 | Execution history | `WorkflowRun` + `AuditLog` | Yes | Immutable record of every execution. |
| 13 | Performance records | `AgentEmployee.qualityScore`, `successRate`, `sopCoverage` | Yes | Updated after each task; surfaced in Performance Centre. |
| 14 | Resource limits | `AiAgent.resourceLimits` (JSON: maxConcurrent, maxTokensPerRun, maxRuntimeSec, vramTier) | Additive | Enforced by scheduler before dispatch. |
| — | Status | `AiAgent.isEnabled` + `AgentEmployee.status` | Yes | `idle | active | busy | failed | suspended`. |
| — | Security rules | `AiAgent.securityRules` (JSON: allowed-data-categories, require-human-approval-for) | Additive | Section 18 compliance. |

The additive fields (3, 5, 6, 8, 9, 10, 14, security-rules) are stored as JSON columns on `AiAgent` (MySQL `JSON` type) or as new nullable columns, all additive — no existing column is dropped or renamed. The migration is described in the Database-Impact deliverable.

## 3. Resource-aware scheduling (not all 2000 at once)

The master prompt is unambiguous: do not run all profiles simultaneously. The scheduler enforces this through four mechanisms.

### 3.1 Concurrency ceiling per hardware tier

Each agent declares a `vramTier` in its resource limits (`cpu-ok | 8gb | 24gb | 40gb+`). The scheduler maintains a per-tier concurrency ceiling derived from the provisioned GPU worker servers (see the Model-Hardware Report). A 24GB tier with one RTX 4090 worker might permit 2–4 concurrent inference jobs; the scheduler refuses to dispatch a 25th until a slot frees. Agents beyond the ceiling remain `enabled` but `idle`.

### 3.2 Task-based activation

An agent is `active` only for the duration of a `WorkflowRun` step assigned to it. When the step completes (success, failure, or timeout), the agent returns to `idle`. There is no "always-on" agent. This is the task-based activation the master prompt requires.

### 3.3 Priority and SLA queueing

The task queue is priority-ordered. Human-approval-gated tasks (Section 18: legal, financial, visa, employment, production deployment) sit in `awaiting-approval` and do not consume a concurrency slot until approved. Background research tasks fill spare capacity. This keeps the platform responsive for interactive work while using idle hardware for batch work.

### 3.4 Circuit-breaker isolation

Every external call (model inference, third-party API, browser automation) is wrapped in `CircuitBreakerState`. A failing agent's breaker opens; the scheduler stops dispatching to that agent until the breaker half-opens and succeeds. This prevents one broken integration from saturating the queue with retries.

## 4. Agent versus job (Section 5 distinction)

The master prompt Section 5 states: "An AI employee represents an organisational role. An AI agent performs a defined execution task. Keep these concepts separate." This document honours that distinction strictly.

- **AI Agent** — an executable unit that performs one defined task type (e.g. "crawl authorised website for broken links", "generate a 30-second video scene", "translate a transcript"). An agent is stateless between tasks; its state lives in `WorkflowRun` and `AuditLog`.
- **AI Employee** — an organisational role that supervises one or more agents, owns a work schedule, and is accountable for outcomes (see the AI Employee Registry deliverable). An employee does not execute tasks directly; it dispatches and reviews agents.
- **Job / Task** — a single unit of work recorded as a `WorkflowRun` step, assigned to exactly one agent, with a defined input, output, and approval requirement.

The cardinality: one AI Employee supervises N AI Agents (typically 1–5). 2,000 employees supervising 2,000 agents implies an average of 1 agent per employee, which is consistent with role specialisation; some roles (e.g. media render orchestrator) supervise many short-lived agent invocations against a smaller pool of persistent agent registrations.

## 5. Distribution across 100 departments (~20 per department)

2,000 agents across 100 departments = 20 agents per department on average. The actual distribution is not uniform; it follows departmental workload. The table below gives the planned registration allocation per group, summing to 2,000.

| Group | Departments | Agents/dept (planned) | Group total |
|---|---|---|---|
| A. Executive and Management | 10 | 12 | 120 |
| B. Education and Student Services | 10 | 22 | 220 |
| C. Visa and International Services | 10 | 18 | 180 |
| D. Marketing and Growth | 10 | 28 | 280 |
| E. Sales and Customer Relations | 10 | 22 | 220 |
| F. Technology and Software | 10 | 26 | 260 |
| G. AI and Data | 10 | 24 | 240 |
| H. Media and Creative Production | 10 | 26 | 260 |
| I. Corporate and Administration | 10 | 10 | 100 |
| J. Research and Development | 10 | 12 | 120 |
| **Total** | **100** | | **2,000** |

The heavier allocation to Marketing, Technology, AI/Data, and Media reflects the master prompt's emphasis on marketing automation, software engineering, AI infrastructure, and media production (Sections 11, 13, 14, 16). The lighter allocation to Executive, Corporate/Administration, and R&D reflects those groups' supervisory and analytical nature.

## 6. Agent archetypes (reusable templates)

Rather than designing 2,000 bespoke agents, the registry uses ~40 archetypes instantiated per department. Each archetype is a template for the 14 fields; instantiation binds it to a department, manager, and project scope. Representative archetypes:

- **Research crawler** — web-research skill, Browser Use/Playwright tools, cpu-ok tier.
- **SEO auditor** — seo + website-auditing skills, Playwright, cpu-ok.
- **Content writer** — content-writing + copywriting skills, local LLM, cpu-ok.
- **Image generator** — image-generation skill, ComfyUI/Stable Diffusion, 8gb+ tier.
- **Video scene generator** — video-generation skill, Wan/LTX/HunyuanVideo, 24gb+ tier.
- **Long-form video assembler** — video-editing skill, FFmpeg/MoviePy/Remotion, cpu-ok.
- **Voice/TTS agent** — voice-generation skill, Coqui TTS/Piper, cpu-ok.
- **ASR transcriber** — speech-recognition skill, Whisper/faster-whisper, cpu-ok.
- **Talking-avatar generator** — image+video+voice skills, LivePortrait/SadTalker, 24gb+ tier.
- **Document analyser** — document-analysis skill, Docling/PaddleOCR, cpu-ok.
- **Translator** — translation skill, local LLM, cpu-ok.
- **Data analyst** — data-analysis skill, Phoenix/LlamaIndex, cpu-ok.
- **Coding agent** — programming skill, OpenHands/SWE-agent/Aider, isolated worker.
- **Workflow runner** — workflow-automation skill, Temporal/Windmill, cpu-ok.
- **QA evaluator** — quality-assurance skill, Promptfoo/DeepEval, cpu-ok.
- **Safety guardrail** — compliance + cybersecurity skills, Presidio/NeMo Guardrails, cpu-ok.
- **CRM sync agent** — customer-relationship-management skill, CRM API, cpu-ok.
- **Email campaign agent** — email-marketing skill, Mailchimp/SendGrid, cpu-ok.
- **Social poster** — social-media skill, social APIs, cpu-ok.
- **Ads optimiser** — advertising skill, Google/Meta Ads, cpu-ok.
- **Knowledge ingestor** — knowledge-management skill, RAG (Qdrant/Chroma), cpu-ok.
- **Voice-call agent** — customer-support + voice skills, voice center, cpu-ok.
- **Financial reporter** — financial-analysis skill, spreadsheet, cpu-ok.
- **Presentation builder** — presentation-creation skill, docx/pptx, cpu-ok.
- **University researcher** — university-research + web-research skills, Browser Use, cpu-ok.
- **Visa-doc checker** — document-analysis + compliance skills, Docling, cpu-ok (human gate on advice).
- **Audit logger** — reporting + compliance skills, AuditLog, cpu-ok.

Each department instantiates the subset of archetypes matching its key skills and primary tools (see the 100-Departments deliverable). This keeps the registry manageable: 40 archetypes × up to 100 departments, with many departments sharing archetypes, yields ~2,000 registrations without 2,000 bespoke designs.

## 7. Phased registration plan

Registration is itself phased to avoid a single large migration and to allow testing at each step. Each phase is a small, additive migration plus a seed script.

### Phase A — Foundation (10 departments, 200 agents)

Register archetypes for Groups A (Executive) and a pilot slice of Group D (Marketing). Goal: prove the 14-field schema, the scheduler, and the circuit breaker end to end on 200 agents. Exit criterion: 200 registered, 20 concurrently active, all 14 fields populated, circuit breaker proven on one failing integration.

### Phase B — Education and Visa (20 departments, 400 agents)

Register archetypes for Groups B (Education) and C (Visa). Exit criterion: 600 cumulative registered, human-approval gates proven on visa-doc and admissions workflows.

### Phase C — Sales and Technology (20 departments, 480 agents)

Register archetypes for Groups E (Sales) and F (Technology). Exit criterion: 1,080 cumulative registered, coding-agent PR-only workflow proven, CRM sync proven.

### Phase D — AI, Data, and Media (30 departments, 760 agents)

Register archetypes for Groups G (AI/Data) and H (Media). Exit criterion: 1,840 cumulative registered, long-form video pipeline proven on one 30-minute render, model router proven across local tiers.

### Phase E — Corporate, Admin, and R&D (20 departments, 160 agents)

Register archetypes for Groups I (Corporate/Admin) and J (R&D). Exit criterion: 2,000 cumulative registered, financial and employment human-approval gates proven, BCDR recovery drill completed.

Each phase's exit criterion is measured, not asserted. If a phase fails its criterion, registration pauses and the failure is recorded in the implementation-status deliverable. No phase is marked complete without evidence.

## 8. Status transitions and lifecycle

An agent moves through these states, all recorded in `AuditLog`:

1. **draft** — registry row created, fields being populated.
2. **registered** — all 14 fields populated, awaiting enablement.
3. **enabled** — `isEnabled = true`, eligible for dispatch, `idle`.
4. **active** — currently executing a `WorkflowRun` step.
5. **busy** — executing a long-running step (e.g. a render).
6. **failed** — last execution threw; breaker may be open.
7. **suspended** — disabled by a human (e.g. misbehaving agent). Requires explicit re-enablement.

Suspension is the master prompt Section 18 mechanism for revoking a misbehaving agent without code changes. See the Rollback-Plan deliverable for the suspension procedure.

## 9. Worked example: a single task through the registry

To make the registry concrete, here is the full lifecycle of one task assigned to one agent, tracing the 14 fields and the status transitions:

1. **Registration**: An SEO auditor agent is created for Department 33 (SEO). Its 14 fields are populated: `id` (cuid), `name` ("SEO-Auditor-033"), `departmentId` (dept 33), `role` ("seo-auditor"), `managerEmployeeId` (the SEO Department Manager, employee level 5), `skillIds` (["seo","website-auditing"]), `modelAssignment` (local LLM via Model Router, `cpu-ok` tier), `tools` (["playwright","browser-use"]), `projectScopes` ([{projectId, level:"read"}]), `memoryScopes` ([{kbId, access:"read"}]), `taskQueue` (the `WorkflowRun` rows where `assignedAgentId = this id`), `executionHistory` (empty on registration), `performanceRecords` (qualityScore 0, successRate 0), `resourceLimits` ({maxConcurrent:1, maxTokensPerRun:8000, maxRuntimeSec:600, vramTier:"cpu-ok"}), `securityRules` ({allowedDataCategories:["public-web"], requireHumanApprovalFor:[]}). Status: `registered`.

2. **Enablement**: The SEO Department Manager sets `isEnabled = true`. Status: `enabled` (idle).

3. **Dispatch**: The AI Command Centre receives "Audit all company websites". It creates a `WorkflowRun` with one step per authorised website. The Workforce engine claims the first step for this agent (its `skillIds` match, its tier matches, its concurrency ceiling is not hit). Status: `active`.

4. **Execution**: The agent drives Playwright against the authorised URL, records findings to `WebsiteCheck`, and writes the result to the `WorkflowRun` step. If the run exceeds `maxRuntimeSec`, the scheduler cancels and re-queues.

5. **Completion**: The step completes. `performanceRecords` update (qualityScore, successRate). Status returns to `idle`. The next step in the queue is claimed.

6. **Failure handling**: If the website is unreachable, the `CircuitBreakerState` for the browser-automation provider opens after `consecutiveFailures` exceeds threshold. The agent's step is re-queued; the breaker half-opens after cooldown. The agent is not blamed for a provider failure.

7. **Suspension (if needed)**: If the agent produces poor results repeatedly, the SEO Department Manager sets `isEnabled = false`. Status: `suspended` (recorded in `AuditLog`). Re-enablement is explicit and human-gated.

Every step is auditable: the `WorkflowRun` step, the `AuditLog` entries, and the `performanceRecords` updates form a complete trace. No step is "magic" — every transition is a recorded database change.

## 10. Anti-fabrication safeguards

The master prompt forbids claiming 2,000 active agents until evidence supports it. The registry enforces this through several structural safeguards:

- **Registration vs activation separation** — the registry count (`SELECT count(*) FROM "AiAgent" WHERE isEnabled = true`) is distinct from the active count (`SELECT count(*) FROM "WorkflowRun" WHERE status = 'running' AND assignedAgentId IS NOT NULL`). The Super Admin Dashboard displays both numbers separately and never conflates them.
- **`release-claims.test.mjs`** — fails any release artefact that asserts "2000 active agents" without a matching measurement source. A documentation claim of 2,000 active agents would fail this test.
- **Performance records start at zero** — a newly registered agent has `qualityScore = 0` and `successRate = 0`. It cannot be reported as performing until it has actually executed tasks and accumulated records. No agent is pre-populated with fabricated performance.
- **Skills require evaluation** — an agent's `skillIds` must reference skills for which the agent has passed an evaluation test (Skills Registry Section 6). The scheduler refuses to dispatch a task requiring a skill the agent has not demonstrated, preventing inflated capability claims.
- **Resource limits are enforced, not advisory** — `maxConcurrent`, `maxRuntimeSec`, and `vramTier` are checked at dispatch time; an agent cannot exceed them by claiming a higher capacity.

These safeguards mean the registry can grow to 2,000 registered agents without any of them being falsely reported as active or capable. The honesty is structural, not just rhetorical.

## 11. Acceptance against the master prompt

| Section | Requirement | How this registry satisfies it |
|---|---|---|
| 5 | 14 fields per agent | Section 2 table, all 14 mapped. |
| 5 | 2,000 registered agents | Phased plan in Section 7, 2,000 target. |
| 5 | Do not run all simultaneously | Resource-aware scheduling in Section 3. |
| 5 | Agent vs employee distinction | Section 4. |
| 6 | Skills assigned and tested | Field 6 + Section 6 evaluation; see Skills Registry. |
| 14 | Local-AI-default | Field 7 + Model Router; external APIs disabled by default. |
| 18 | Agent-level permissions, audit, human gates | Fields 9, 10, security-rules + Section 8 suspension. |
| 25 | Do not claim 2,000 active until evidence | Section 1 honest framing; implementation-status tracks evidence. |

The registry is designed to be honest: it can register and manage 2,000 agents (acceptance criterion 4), and it does not claim 2,000 are active. The number actually active at any moment is reported by the monitoring modules and recorded in the implementation-status deliverable with evidence.
