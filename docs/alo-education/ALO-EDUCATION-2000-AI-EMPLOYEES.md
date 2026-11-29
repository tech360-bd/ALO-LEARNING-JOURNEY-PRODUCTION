# ALO EDUCATION — 2000 AI Employees

> Section 23 deliverable. Defines the AI Employee Registry schema (17 fields from Section 5), the 6 job levels (Junior → Director), reporting lines, and a phased plan to register 2,000 employee profiles across 100 departments. Honest about registry capacity versus live activation, mirroring the AI Agent Registry deliverable.

## 1. Honest framing (read first)

The same honesty rule from the master prompt applies: 2,000 AI employees is a **registration target**, not a claim of 2,000 simultaneously active employees. The master prompt Section 5 states "Do not run all 4,000 profiles simultaneously. Use resource-aware scheduling and task-based activation," and the final instruction forbids claiming "2,000 active employees" until evidence supports it.

This document defines the registry and the path to 2,000 registered profiles. The number of employees actively supervising work at any moment is bounded by the same hardware ceilings that bound active agents (see the Model-Hardware Report) and is reported with evidence in the implementation-status deliverable. No claim of 2,000 active employees is made anywhere in these 15 documents.

## 2. AI Employee Registry schema (17 fields)

Master prompt Section 5 lists 17 fields per AI employee. The table maps each to the existing `AgentEmployee` Prisma model (which already exists with core fields) plus the additive columns required to carry the full 17-field registry.

The existing `AgentEmployee` model already carries: `id`, `departmentId`, `name`, `role`, `specialization`, `capabilities`, `tools`, `modelProvider`, `modelName`, `qualityScore`, `successRate`, `status`, `sopCoverage`, `maxAttempts`, `createdAt`. The additive fields extend this to the full 17.

| # | Section 5 field | Storage | Existing? | Notes |
|---|---|---|---|---|
| 1 | Employee ID | `AgentEmployee.id` (cuid) | Yes | Primary key. |
| 2 | Name | `AgentEmployee.name` | Yes | Human-readable. |
| 3 | Job title | `AgentEmployee.role` + new `jobTitle` | Partial | `role` today is free text; additive `jobLevel` (1–6) standardises. |
| 4 | Department | `AgentEmployee.departmentId` (FK to `Department`) | Yes | Links to 100-dept catalogue. |
| 5 | Manager | `AgentEmployee.managerEmployeeId` (FK self) | Additive | Reporting line; null for directors. |
| 6 | Job description | `AgentEmployee.jobDescription` (TEXT) | Additive | Free-text role description. |
| 7 | Responsibilities | `AgentEmployee.responsibilities` (JSON array) | Additive | Bullet list of accountabilities. |
| 8 | Skills | `AgentEmployee.skillIds` (JSON array of `Skill.id`) | Additive | Multiple; each tested (Section 6 of master prompt). |
| 9 | Experience level | `AgentEmployee.experienceLevel` (enum) | Additive | Maps to proficiency: beginner/intermediate/advanced/expert. |
| 10 | Assigned agents | `AgentEmployee.assignedAgentIds` (JSON array of `AiAgent.id`) | Additive | 1–N agents supervised. |
| 11 | Model configuration | `AgentEmployee.modelProvider`, `modelName` | Yes | Local-AI-default. |
| 12 | Tools | `AgentEmployee.tools` (JSON array) | Yes | Per-employee tool allow-list. |
| 13 | Work schedule | `AgentEmployee.workSchedule` (JSON: hours, days, timezone) | Additive | When the employee is eligible for dispatch. |
| 14 | Task capacity | `AgentEmployee.maxAttempts` (existing) + new `maxConcurrentTasks` | Partial | Existing `maxAttempts` reused; additive concurrency limit. |
| 15 | Performance targets | `AgentEmployee.performanceTargets` (JSON: successRate, sopCoverage, sla) | Additive | Compared against `qualityScore`/`successRate`/`sopCoverage`. |
| 16 | Training history | `AgentEmployee.trainingHistory` (JSON array of evaluation test records) | Additive | Links to Skills Registry evaluation tests. |
| 17 | Permissions | `AgentEmployee.permissionScopes` (JSON: project/dept/agent-level perms) | Additive | Section 18 RBAC. |
| — | Employment status | `AgentEmployee.status` | Yes | `idle | active | busy | failed | suspended`. |
| — | Capabilities | `AgentEmployee.capabilities` | Yes | TEXT/IMAGE/VIDEO/VOICE/CALL/SMS/SOCIAL/ANALYTICS/RESEARCH/QA. |

All additive fields are nullable new columns or JSON columns — additive only, no existing column dropped or renamed. The migration is described in the Database-Impact deliverable.

## 3. The 6 job levels (Junior → Director)

Master prompt Section 5 defines six job levels. Each level has a distinct accountability, supervision span, and approval authority. Levels are stored in the additive `AgentEmployee.jobLevel` column (1–6).

| Level | Title | Accountability | Supervises | Approval authority | Typical count |
|---|---|---|---|---|---|
| 1 | Junior AI Employee | Executes well-defined tasks under supervision | none | none — escalates | ~1,000 |
| 2 | AI Specialist | Owns a specialism, executes complex tasks | none | may self-approve routine work | ~500 |
| 3 | Senior AI Specialist | Owns cross-task quality, mentors juniors | none (technical lead) | approves routine outputs | ~250 |
| 4 | AI Team Leader | Runs a team of specialists within a department | 5–10 specialists | approves team outputs | ~150 |
| 5 | AI Department Manager | Runs a department, owns departmental KPIs | 1–3 team leaders + their teams | approves departmental work; routes sensitive items to director | ~90 (≈1 per dept + deputies) |
| 6 | AI Director | Runs a group of departments, owns group strategy | several department managers | approves group strategy; routes irreversible items to human director | ~10 (≈1 per group) |

The distribution above sums to ~2,000 and respects a sensible span of control. Levels 5 and 6 are intentionally small in count (≈100 combined) because their role is supervisory; the bulk of registration is at levels 1–3, which directly execute or quality-check work.

### 3.1 Reporting lines

Reporting is strictly hierarchical and stored in `managerEmployeeId`:

- A Level 1 Junior reports to a Level 4 Team Leader (or a Level 3 Senior Specialist in small departments).
- A Level 2 Specialist reports to a Level 4 Team Leader.
- A Level 3 Senior Specialist reports to a Level 4 Team Leader or directly to a Level 5 Department Manager in small departments.
- A Level 4 Team Leader reports to the Level 5 Department Manager of their department.
- A Level 5 Department Manager reports to the Level 6 Director of their group.
- A Level 6 Director reports to the human Director of the group (the human accountability layer required by the master prompt's retention of human control over legal, financial, visa, employment, sensitive customer, and production-deployment decisions).

The human-in-the-loop at the top of every reporting chain is non-negotiable: no AI Director has final authority over a human-gated decision. The `Approval Centre` module in the Super Admin Dashboard surfaces every pending human-gated item to the right human role.

## 4. AI Employee versus AI Agent (re-stated for clarity)

The master prompt Section 5 requires the distinction to be kept separate. This deliverable reinforces it:

- An **AI Employee** is an organisational role (a seat). It owns a job description, a reporting line, a work schedule, performance targets, and supervises one or more agents. It does not itself execute inference; it dispatches and reviews.
- An **AI Agent** is an executable unit (see the AI Agent Registry deliverable) that performs a defined task. An employee's `assignedAgentIds` points to the agents that employee may dispatch.
- A **Task** (`WorkflowRun` step) is executed by exactly one agent, dispatched by exactly one employee, and may require human approval before completion.

This separation means the 2,000-employee registry and the 2,000-agent registry are two distinct tables (`AgentEmployee` and `AiAgent`) joined by `assignedAgentIds` and `managerEmployeeId`. They are not the same rows and are not 1:1 in execution (one employee may dispatch many short-lived agent invocations over time against a smaller pool of persistent agent registrations).

## 5. Distribution across 100 departments (~20 per department)

2,000 employees across 100 departments = 20 per department on average, distributed by level to match the span-of-control model. The table gives the planned registration per group.

| Group | Departments | Employees/dept | Group total | Level 6 | Level 5 | Level 4 | Level 3 | Level 2 | Level 1 |
|---|---|---|---|---|---|---|---|---|---|
| A. Executive and Management | 10 | 12 | 120 | 1 | 1 | 1 | 2 | 3 | 4 |
| B. Education and Student Services | 10 | 22 | 220 | 1 | 1 | 2 | 3 | 6 | 9 |
| C. Visa and International Services | 10 | 18 | 180 | 1 | 1 | 2 | 3 | 5 | 6 |
| D. Marketing and Growth | 10 | 28 | 280 | 1 | 2 | 3 | 4 | 8 | 10 |
| E. Sales and Customer Relations | 10 | 22 | 220 | 1 | 1 | 2 | 3 | 6 | 9 |
| F. Technology and Software | 10 | 26 | 260 | 1 | 2 | 3 | 4 | 7 | 9 |
| G. AI and Data | 10 | 24 | 240 | 1 | 2 | 3 | 4 | 6 | 8 |
| H. Media and Creative Production | 10 | 26 | 260 | 1 | 2 | 3 | 4 | 7 | 9 |
| I. Corporate and Administration | 10 | 10 | 100 | 1 | 1 | 1 | 2 | 2 | 3 |
| J. Research and Development | 10 | 12 | 120 | 1 | 1 | 1 | 2 | 3 | 4 |
| **Total** | **100** | | **2,000** | **10** | **90** | **150** | **250** | **500** | **1,000** |

Each group has exactly one Level 6 Director (10 directors for 10 groups). Department counts vary with workload, mirroring the agent allocation in the AI Agent Registry deliverable. The per-department level mix is illustrative; the actual mix per department is tuned to that department's skills and tools (see the 100-Departments deliverable).

## 6. Employee archetypes (reusable templates)

As with agents, the registry uses templates per level × specialism rather than 2,000 bespoke designs. Representative archetypes:

- **Level 1 — Junior**: Research-Junior, Content-Junior, Data-Entry-Junior, Social-Junior, QA-Junior.
- **Level 2 — Specialist**: SEO-Specialist, Copywriter, Translator, Image-Generator, Video-Editor, ASR-Specialist, Coding-Specialist, CRM-Specialist.
- **Level 3 — Senior Specialist**: Senior-Researcher, Senior-Content-Strategist, Senior-Data-Analyst, Senior-Coding-Reviewer, Senior-Media-Director.
- **Level 4 — Team Leader**: Marketing-Team-Lead, Engineering-Team-Lead, Media-Team-Lead, Support-Team-Lead, Education-Team-Lead.
- **Level 5 — Department Manager**: one per department (100 total, but the table allocates ~90 with some departments sharing a deputy structure).
- **Level 6 — Director**: one per group (10 total).

Each archetype pre-populates the 17 fields with sensible defaults; instantiation binds the employee to a department, a manager, and a project scope, and assigns the relevant agents.

## 7. Phased registration plan

Registration is phased identically to the agent registry, with the same exit criteria measured at each step.

### Phase A — Foundation (10 departments, ~200 employees)

Register level 6 (Group A director), level 5 (10 department managers), and a pilot slice of levels 1–4 for Groups A and a Marketing pilot. Exit criterion: ~200 registered, reporting lines proven end to end (junior → specialist → team lead → dept manager → director → human), approval centre proven on one human-gated task.

### Phase B — Education and Visa (20 departments, ~400 employees)

Register employees for Groups B and C. Exit criterion: ~600 cumulative registered, visa-doc and admissions human-approval gates proven.

### Phase C — Sales and Technology (20 departments, ~480 employees)

Register employees for Groups E and F. Exit criterion: ~1,080 cumulative registered, coding-employee PR-review workflow proven, CRM sync proven.

### Phase D — AI, Data, and Media (30 departments, ~760 employees)

Register employees for Groups G and H. Exit criterion: ~1,840 cumulative registered, long-form video supervisory chain proven, model-employee routing proven.

### Phase E — Corporate, Admin, and R&D (20 departments, ~160 employees)

Register employees for Groups I and J. Exit criterion: 2,000 cumulative registered, financial and employment human-approval gates proven, BCDR recovery drill completed.

Each phase's exit criterion is measured. No phase is marked complete without evidence.

## 8. Work schedule and task capacity

Each employee declares a `workSchedule` (eligible hours, days, timezone) and a `maxConcurrentTasks` ceiling. The scheduler respects both:

- An employee outside its eligible hours is not dispatched (it stays `idle`).
- An employee at its concurrency ceiling is not dispatched further until a task completes.
- Human-gated tasks awaiting approval do not consume a concurrency slot.

This means that even with 2,000 registered employees, the number simultaneously supervising active work is bounded by schedule and hardware. A typical steady-state might see a few hundred employees active during business hours and a small batch of background-research employees active overnight — never 2,000 at once.

## 9. Performance and training

Each employee carries `performanceTargets` (success rate, SOP coverage, SLA) compared against the existing `qualityScore`, `successRate`, and `sopCoverage` fields updated after each task. The Performance Centre module in the Super Admin Dashboard surfaces under-performing employees for review.

`trainingHistory` records every Skills Registry evaluation test the employee has passed (the master prompt Section 6 forbids assigning skills based only on an AI-generated claim). An employee may only be assigned a skill it has passed an evaluation test for; the scheduler refuses to dispatch a task requiring a skill the supervising employee has not demonstrated. This is the anti-fabrication mechanism for skill claims.

## 10. Status transitions and lifecycle

An employee moves through states mirroring the agent lifecycle:

1. **draft** — registry row created, 17 fields being populated.
2. **registered** — all 17 fields populated, awaiting enablement.
3. **idle** — `status = idle`, enabled, eligible for dispatch, no task in flight.
4. **active** — supervising at least one in-flight task.
5. **busy** — supervising a long-running task (e.g. a render).
6. **failed** — last supervised task failed; under review.
7. **suspended** — disabled by a human. Requires explicit re-enablement.

Suspension is the Section 18 mechanism for revoking a misbehaving employee. See the Rollback-Plan deliverable for the procedure.

## 10. Worked example: an employee supervising agents

To make the registry concrete, here is the full lifecycle of one AI employee supervising a task, tracing the 17 fields and the status transitions:

1. **Registration**: A Level 4 AI Team Leader is created for Department 51 (Software Development). Its 17 fields are populated: `id` (cuid), `name` ("Eng-TeamLead-051"), `jobTitle` ("AI Team Leader — Backend"), `departmentId` (dept 51), `managerEmployeeId` (the Software Development Department Manager, level 5), `jobDescription` ("Supervises backend coding agents; reviews PRs; routes approvals"), `responsibilities` (["review PRs","assign coding tasks","approve routine merges","escalate risky changes"]), `skillIds` (["programming","backend-development","software-testing"]), `experienceLevel` ("advanced"), `assignedAgentIds` (the coding agents it may dispatch), `modelProvider`/`modelName` (local), `tools` (["openhands","swe-agent","aider","github"]), `workSchedule` ({hours:"09:00-18:00",days:"Mon-Fri",timezone:"Asia/Dhaka"}), `maxConcurrentTasks` (3), `performanceTargets` ({successRate:0.9, sopCoverage:0.95, sla:"4h"}), `trainingHistory` (passed programming/advanced, backend/advanced, software-testing/intermediate), `permissionScopes` ([{projectId, deptId, level:"review"}]). Status: `idle`.

2. **Dispatch**: A coding task enters the queue (a `WorkflowRun` step requiring the `backend-development` skill). The Workforce engine checks: is the employee within work schedule? Yes. Below `maxConcurrentTasks`? Yes. Holds the required skills at the required level? Yes (training history verified). The employee is assigned the step. Status: `active`.

3. **Agent dispatch**: The employee selects an agent from `assignedAgentIds` whose tier and skills match, and dispatches a sub-step to it. The agent runs in an isolated workspace and produces a PR.

4. **Review**: The employee reviews the PR. For a routine change, the employee approves (its `permissionScopes` allow `review`). For a risky change (e.g. a migration or a production-touching change), the employee routes to `awaiting-approval` for the human Engineering Director (Section 13 human gate).

5. **Completion**: The PR merges or the task completes. `performanceRecords` update. Status returns to `idle`.

6. **Performance review**: The Performance Centre compares `qualityScore`/`successRate` against `performanceTargets`. If below target, the employee is flagged for retraining (additional evaluation tests) or, if persistent, suspension.

7. **Suspension (if needed)**: If the employee repeatedly approves poor PRs, the Engineering Director sets `status = 'suspended'`. The employee and its supervised agents stop dispatch. Recorded in `AuditLog`. Re-enablement is explicit.

The chain is fully traceable: the `WorkflowRun` step, the agent's sub-step, the employee's review decision, and the `AuditLog` entries form a complete chain of accountability ending at a human.

## 11. Acceptance against the master prompt

| Section | Requirement | How this registry satisfies it |
|---|---|---|
| 5 | 17 fields per employee | Section 2 table, all 17 mapped. |
| 5 | 6 job levels Junior → Director | Section 3. |
| 5 | 2,000 registered employees | Phased plan in Section 7, 2,000 target. |
| 5 | Do not run all simultaneously | Section 8 schedule + capacity. |
| 5 | Agent vs employee distinction | Section 4. |
| 6 | Skills tested, not claimed | Section 9 training history. |
| 17 | Humans retain control over legal/financial/visa/employment/sensitive/deploy | Section 3.1 human-in-the-loop. |
| 18 | Permissions, audit, human gates | Fields 17 + Section 10 suspension. |
| 25 | Do not claim 2,000 active until evidence | Section 1 honest framing. |

The registry is designed to be honest: it can register and manage 2,000 employees (acceptance criterion 5), and it does not claim 2,000 are active. The active count is reported with evidence in the implementation-status deliverable.
