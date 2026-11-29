# ALO EDUCATION — Master Architecture

> Section 23 deliverable. Defines the target architecture: one central control plane plus independent project execution environments. Built on the existing Next.js 16 monolith audited in `ALO-EDUCATION-CURRENT-STATE-AUDIT.md`. Additive only — no existing system is replaced.

## 1. Architectural goals

The master prompt (Sections 1, 3, 20) requires a single integrated platform that preserves every existing project while adding a central AI organisation: 100 departments, 2000 AI agents, 2000 AI employees, a Super Admin Dashboard, an AI Command Centre, MarketingOS integration, web intelligence, software engineering agents, media production, local AI models, and central monitoring and security.

The architecture below satisfies four hard constraints from the master prompt:

1. **Preservation (Section 2)** — existing applications, databases, APIs, auth, RBAC, dashboards, services, integrations, and deployments are not rebuilt or replaced.
2. **No database merging (Section 20)** — the central control plane does not absorb MarketingOS, CRM, student, financial, or website data into one physical database. It reads across them through controlled APIs.
3. **Additive migrations only (Section 20)** — every schema change is additive; rollback is structural, not destructive.
4. **Local-AI-default (Section 14)** — paid external AI APIs are disabled by default; company data is never silently sent externally. Heavy AI runs on separate GPU worker servers, not on production web servers.

## 2. Top-level architecture

The platform is a **single Next.js 16 standalone application** (the existing monolith) acting as the **central control plane**, surrounded by **independent execution environments** that run on separate worker processes or separate servers. The control plane owns registries, permissions, task records, audit logs, and the orchestration of work; the execution environments perform the work and report back through controlled APIs.

```
+------------------------------------------------------------------------------------------+
|                              CENTRAL CONTROL PLANE                                       |
|                        (existing Next.js 16 monolith, port 3000)                        |
|                                                                                          |
|   +-----------------------+   +------------------------+   +---------------------------+  |
|   | Super Admin Dashboard |   | AI Command Centre      |   | Integration Manager       |  |
|   | (Section 7 modules)   |   | (natural-language task  |   | (117-repo registry +      |  |
|   | admin UI + API routes |   |  router, Section 8)     |   |  16 OAuth providers)      |  |
|   +-----------+-----------+   +-----------+------------+   +-------------+-------------+  |
|               |                           |                              |              |
|               v                           v                              v              |
|   +-----------------------+   +------------------------+   +---------------------------+  |
|   | Control-plane DB      |   | Workflow Engine        |   | Model Router +            |  |
|   | (MySQL, Prisma)       |   | (Workflow/WorkflowRun, |   | CircuitBreakerState       |  |
|   | registries, perms,    |   |  retries, checkpoints, |   | (local-AI-default)        |  |
|   | tasks, audit, logs    |   |  approvals, recovery)  |   |                           |  |
|   +-----------+-----------+   +-----------+------------+   +-------------+-------------+  |
|               |                           |                              |              |
|   +-----------v---------------------------v------------------------------v-----------+  |
|   |          Shared AI Infrastructure (control-plane owned)                     |  |
|   |  Departments(100) | AI Agents(2000) | AI Employees(2000) | Skills(49) |     |  |
|   |  Models registry | KnowledgeBase/RAG | AuditLog | ApiKey | UserSession |     |  |
|   +---------------------------+--------------------------+-----------------------+  |
|                               |                          |                          |
+-------------------------------|--------------------------|--------------------------+
                                | controlled API           | controlled API
                                | (per-project auth)       | (per-project auth)
         +----------------------+------------+ +-----------+----------------------+
         |    PROJECT EXECUTION ENVIRONMENTS  | |   EXECUTION ENVIRONMENTS       |
         |    (independent, isolated)         | |   (independent, isolated)      |
         +------------------------------------+ +---------------------------------+

    +---------------------+  +---------------------+  +---------------------+  +---------------------+
    | MarketingOS data    |  | CRM data            |  | Student records     |  | Financial records   |
    | (own tables/models, |  | (own tables/models, |  | (own tables/models, |  | (own tables/models, |
    |  NOT merged)        |  |  NOT merged)        |  |  NOT merged)        |  |  NOT merged)        |
    +---------------------+  +---------------------+  +---------------------+  +---------------------+

    +---------------------+  +---------------------+  +---------------------+  +---------------------+
    | GPU Worker Server   |  | Browser Automation  |  | Media Render Worker |  | Coding Agent Worker |
    | (Ollama/llama.cpp/  |  | Worker (Playwright) |  | (FFmpeg/ComfyUI)    |  | (isolated git repos)|
    |  vLLM/LocalAI)      |  | web-intelligence    |  | video/audio/avatar  |  | PR-only, no prod    |
    | separate hardware   |  |                     |  |                     |  | write access        |
    +---------------------+  +---------------------+  +---------------------+  +---------------------+
```

The diagram shows the three-tier separation that is the heart of the design: control plane at the top, project data on the bottom-left (kept separate), and execution environments on the bottom-right (isolated workers). No arrow crosses from an execution environment directly into a project database; every access is mediated by the control plane's controlled APIs and permission checks.

## 3. The central control plane

The control plane is the existing Next.js application. It owns the registries and the orchestration, but it does **not** own project business data. Concretely it owns:

- **Organisation registries**: `Company`, `Department` (catalogue of 100), `User`, `AgentEmployee` (registry of 2000 profiles), `AiAgent` (registry of 2000 agents), `Skill` (registry of 49).
- **Task and workflow state**: `Workflow`, `WorkflowRun`, the task queue, the approval centre, audit logs (`AuditLog`).
- **Permission and security state**: `UserSession`, `ApiKey`, `MfaSecret`, `RefreshToken`, `Consent`, `IntegrationSecret`.
- **AI infrastructure state**: `AiModelProvider`, `AiModelEntry`, `AgentModelAssignment`, `CircuitBreakerState`, `AgentProfile`, `KnowledgeBase`, `KnowledgeDocument`.
- **Integration registry**: `Integration`, `IntegrationManifest`, `IntegrationResource`, `IntegrationLog`, plus the new machine-readable `src/lib/catalogs/integration-registry-117.ts`.

The control plane exposes this state through three surfaces:

1. **Browser UI** — the Super Admin Dashboard (Section 7 modules) served as Next.js App Router pages under `src/app/admin/`.
2. **JSON API** — the 314 existing route handlers under `src/app/api/`, extended additively with new route families (web-intelligence, command-centre, catalogues).
3. **Internal service API** — typed Prisma access and internal service modules under `src/lib/` consumed by background workers via authenticated queues.

The control plane never holds long-running compute. It dispatches work to execution environments and records the results. This keeps the production web server responsive even when a 60-minute video render or a large model inference is running.

## 4. Independent project execution environments

Section 20 of the master prompt requires independent project execution environments. In this architecture they fall into two classes.

### 4.1 Project data environments (logical isolation, same MySQL instance)

MarketingOS data, CRM data, student records, application records, website records, and financial records live in their own Prisma models inside the same MySQL instance. They are **not** merged into a single control-plane schema. The control plane reads across them only through controlled service functions that enforce project/department permissions. This satisfies Section 20's "do not merge independent production databases" rule while avoiding the operational cost of multiple physical databases for a platform of this size.

If, in a future phase, a project requires a physically separate database (for example, a regulated student-records database subject to data-residency law), the architecture supports it by adding a second Prisma datasource and a service boundary; no control-plane schema change is required.

### 4.2 Compute execution environments (physical isolation, separate servers/processes)

Heavy or risky compute runs outside the web process on isolated workers:

- **GPU worker server** — runs Ollama, llama.cpp, vLLM, LocalAI for local model inference. Separate hardware so production web servers are never overloaded (Section 14). The control plane's model router proxies requests to this worker.
- **Browser automation worker** — runs Playwright for web intelligence (Section 12): website availability, SSL, broken links, Core Web Vitals, SEO, security headers. Isolated so a misbehaving target site cannot affect the web server.
- **Media render worker** — runs FFmpeg, ComfyUI, and the video/avatar/audio pipelines. Isolated because renders are long and CPU/GPU-heavy.
- **Coding agent worker** — runs OpenHands, SWE-agent, Aider, etc. against authorised repository clones. Has no production write access; produces pull requests only (Section 13).

Each worker authenticates to the control plane with a scoped `ApiKey`, reports heartbeats and results, and is governed by `CircuitBreakerState` so a failing worker is isolated automatically.

## 5. Component connection map

The mermaid diagram below shows how the five named systems in the task — Super Admin Dashboard, AI Command Centre, MarketingOS, Workforce engine, Integration Registry — connect.

```mermaid
graph TB
    subgraph ControlPlane["CENTRAL CONTROL PLANE (Next.js monolith)"]
        SAD[Super Admin Dashboard<br/>admin UI + 314 API routes]
        ACC[AI Command Centre<br/>natural-language task router]
        WF[Workforce Engine<br/>Workflow / WorkflowRun<br/>CircuitBreakerState]
        REG[Integration Registry<br/>117-repo catalog + 16 OAuth providers]
        MR[Model Router<br/>local-AI-default<br/>CircuitBreakerState]
        KB[Knowledge Base / RAG<br/>KnowledgeBase + KnowledgeDocument]
        AUD[Audit Log + Permissions<br/>AuditLog, ApiKey, UserSession]

        SAD --> ACC
        SAD --> WF
        SAD --> REG
        SAD --> MR
        SAD --> KB
        ACC --> WF
        WF --> MR
        WF --> KB
        WF --> AUD
        MR --> AUD
    end

    subgraph ExecEnv["EXECUTION ENVIRONMENTS (isolated)"]
        GPU[GPU Worker Server<br/>Ollama/llama.cpp/vLLM/LocalAI]
        BRW[Browser Worker<br/>Playwright web-intelligence]
        MED[Media Worker<br/>FFmpeg/ComfyUI render]
        COD[Coding Worker<br/>OpenHands/SWE-agent PRs]
    end

    subgraph ProjectData["PROJECT DATA (not merged)"]
        MOS[MarketingOS data]
        CRM[CRM data]
        STU[Student records]
        FIN[Financial records]
    end

    REG --> GPU
    REG --> BRW
    REG --> MED
    REG --> COD
    MR --> GPU
    WF --> BRW
    WF --> MED
    WF --> COD

    SAD -.controlled API.-> MOS
    SAD -.controlled API.-> CRM
    SAD -.controlled API.-> STU
    SAD -.controlled API.-> FIN
    WF -.controlled API.-> MOS
    WF -.controlled API.-> CRM

    MOS -.reads/writes own data.-> MOS
```

Solid arrows are dispatch and result channels (control plane to workers). Dashed arrows are controlled, permission-checked reads across project data (never a merge). The Integration Registry feeds the Model Router and the three execution workers because each repo in the registry declares its runtime, hardware, and integration method.

## 6. Super Admin Dashboard (Section 7)

The Super Admin Dashboard is the single human-facing control surface. It is built as Next.js App Router pages under `src/app/admin/` consuming the existing 314 API routes plus new additive routes. It is organised into the six module groups from Section 7: Organisation Management, AI Management, Project Management, Business Management, Media Production, Operations.

Each module page is backed by real API routes and real Prisma queries — the master prompt forbids static demonstration pages. The dashboard reads task records, workflow runs, audit logs, integration health, and model status from the control plane and renders live state. The implementation-status deliverable records which modules already exist (most of Organisation, AI, Project, Business, Media, Operations) and which are new (AI Command Centre, unified Skills Registry, 100-department catalogue, 117-repo catalogue, web-intelligence monitoring, model-router control panel).

## 7. AI Command Centre (Section 8)

The AI Command Centre is the natural-language task router. A Super Admin types a command such as "Audit all company websites" or "Assign 20 agents to university research". The Command Centre:

1. Parses the command into a structured intent (action, target, scope, constraints).
2. Resolves the intent against the registries: which departments, which AI employees, which agents, which skills, which tools, which permissions are required.
3. Creates real task records and `WorkflowRun` entries in the control plane.
4. Dispatches the work to the appropriate execution environment(s) through the Workforce engine.
5. Tracks execution, errors, approval requirements, and completed outputs, surfacing them back to the Command Centre.

The Command Centre never executes work itself; it always creates a task record and dispatches. This guarantees auditability — every action is traceable to a task record with an actor, a timestamp, and an approval trail.

## 8. MarketingOS integration (Section 11)

MarketingOS is preserved as an existing application inside the monolith. Its data stays in its own Prisma models (the `MosCompany`-relationed tables from migration `20261111000000_marketingos_workforce_tables`). The integration is **shared access**, not data migration: the control plane can assign agents and AI employees to MarketingOS tasks, and every task retains its project ID, department ID, owner, permissions, and execution history.

The shared access covers the 15 areas in Section 11: marketing strategy, SEO, keyword research, content generation, social media, advertising, email campaigns, lead generation, CRM, competitor research, campaign analytics, brand management, image production, video production, and marketing automation. Each is already a route family under `/api/marketing/*`; the integration adds agent assignment and workflow tracking on top.

## 9. Workforce engine (Section 15)

The Workforce engine is the orchestration core. It uses the existing `Workflow` and `WorkflowRun` models plus `CircuitBreakerState`. It supports every property required by Section 15: task scheduling, agent assignment, cross-department workflows, persistent execution, retries, timeouts, checkpoints, cancellation, recovery after restart, human approvals, and audit logs.

The engine evaluates the orchestration frameworks listed in Section 15 (LangGraph, Temporal, CrewAI, Agno, Pydantic AI, Google ADK, Activepieces, Windmill) and selects a primary orchestration architecture rather than running every framework as a competing system. The selection is recorded in the integration-registry deliverable. The selected framework is wrapped behind the `Workflow`/`WorkflowRun` abstraction so the control plane is not coupled to a specific framework and can change it without rewriting callers.

## 10. Integration registry (Sections 9, 10, 19)

The Integration Registry is the catalogue of 117 open-source repositories plus the 16 already-connected OAuth providers. It is the machine-readable source of truth for which tools exist, their licence, runtime, hardware, integration method, and selection status.

The registry lives in two places:

1. **Machine-readable source** — `src/lib/catalogs/integration-registry-117.ts` (new, additive). Each entry carries: repo name, full GitHub URL, owner, default branch, current commit SHA, availability, licence, commercial-use status, maintenance status, dependencies, runtime, hardware requirements, security assessment, integration method (native package / supported API / MCP server / isolated worker / Docker service / CLI adapter / optional IDE extension), installation status, configuration status, health status, last successful test.
2. **Runtime state** — `Integration`, `IntegrationManifest`, `IntegrationResource`, `IntegrationLog` Prisma models store the live connection state for installed integrations.

The Super Admin Dashboard reads from both and renders the catalogue with selection status (candidate / selected / optional / deferred) and a one-line selection reason. Unselected tools remain in the registry with a clear status; nothing is installed blindly.

## 11. Data flow example

To make the architecture concrete, here is the data flow for the Section 8 command "Assign 20 agents to university research":

1. Super Admin types the command in the AI Command Centre UI.
2. Command Centre parses intent: action=assign, count=20, target=university research (Department 13).
3. Command Centre queries the `Department` catalogue for department 13, the `AiAgent` registry for available agents with the `university-research` skill, and the `Skill` registry for the skill's permission requirements.
4. Command Centre creates a `WorkflowRun` with 20 agent-assignment steps, each recording agent ID, department ID, skill, and permission scope.
5. Workforce engine dispatches each assignment; agents transition to `active` status in `AgentEmployee`.
6. Each agent's execution runs against the University Research department's data through a controlled API (not direct database access).
7. Results, errors, and approval requirements are written to `WorkflowRun` and `AuditLog`.
8. The Super Admin Dashboard's Operations modules (Task Queue, Approval Centre, Monitoring) surface the live state.

No step merges data, no step bypasses permissions, and every step is auditable.

## 12. Non-functional properties

- **Tenant isolation** — every query is scoped by `companyId` / `departmentId`; the `tests/auth-crm-health.test.mjs` and `tests/route-dispatch.test.mjs` enforce this.
- **Secrets** — `IntegrationSecret` fields are encrypted at rest with `ENCRYPTION_KEY`; secrets never appear in audit logs or build artefacts (`tests/deploy-script-safety.test.mjs`).
- **Local-AI-default** — the Model Router refuses to route to external paid APIs unless an explicit per-provider enablement flag is set (`tests/external-ai.test.mjs`).
- **Circuit breaking** — every external call is wrapped in `CircuitBreakerState`; a failing provider is opened automatically and re-tested on a cooldown.
- **Recovery** — `WorkflowRun` checkpoints allow restart recovery; the engine resumes from the last checkpoint rather than restarting a job.
- **Auditability** — `AuditLog` records every privileged action; the master prompt Section 17 measurement framework reads from it.

## 13. Relationship to the existing monolith

The architecture deliberately does not split the monolith into microservices. The reasons:

1. The master prompt Section 2 forbids rebuilding working systems; a microservice split would be a rebuild.
2. The platform's 314 routes, 141 models, and 14 test files are cohesive; the operational cost of a split is not justified by the team size implied by the prompt.
3. The heavy compute (model inference, renders, browser automation, coding agents) is already separable as workers without splitting the web application.

The single architectural addition is the set of isolated worker processes (GPU, browser, media, coding) and the additive catalogues (departments, skills, integration registry). Everything else is configuration and new route families on top of the existing monolith.

## 14. Acceptance against the master prompt

| Section | Requirement | How this architecture satisfies it |
|---|---|---|
| 2 | Preserve existing systems | Control plane is the existing monolith; no replacement |
| 3 | One integrated platform | Single Next.js app + isolated workers |
| 7 | Super Admin Dashboard | Existing admin UI, extended additively |
| 8 | AI Command Centre | Natural-language router creating real task records |
| 11 | MarketingOS shared access | Controlled API, no data merge |
| 14 | Local-AI-default, separate GPU servers | Model Router + isolated GPU worker |
| 15 | Orchestration with recovery | Workflow/WorkflowRun + CircuitBreakerState |
| 18 | Security, RBAC, audit | Existing models, project/dept/agent permissions |
| 20 | Shared control plane, independent execution | Two-tier design above |
| 22 | Phased delivery | 13 phases, staging-first, human approval |

The architecture is complete and consistent with the preservation mandate. The next deliverables elaborate each subsystem: the 100 departments, the 2000 agents, the 2000 employees, the 49 skills, the 117 integrations, the security model, the database impact, the test approach, the deployment plan, the rollback plan, and the implementation status.
