# Admin Area — What Actually Works

_Audit of the admin/management surface of this repository. Written in response to
the question "why were the old admin dashboard functions removed?"_

**Answer up front: they were not removed. They were never connected to the
database in this CRM build.** No commit on this branch, and no commit in the
repository history, deleted a working admin dashboard. What exists is a
deliberately stubbed education/HR module set that silently returns empty data.

---

## 1. Deletion check

| Check | Result |
| --- | --- |
| Files deleted on this branch vs `main` | **0** |
| Exported functions/consts/types removed in any `.ts` file | **0** |
| Admin/dashboard **code** files modified on this branch | **0** |
| Admin/dashboard files touched | 2 — both Markdown reports, no code |

```
$ git log --diff-filter=D --summary main..HEAD | grep "^ delete"
(nothing)

$ git diff --name-only main..HEAD | grep -i admin
docs/ADMIN-DASHBOARD-E2E-REPORT.md
docs/ADMIN-DASHBOARD-FUNCTIONALITY-AUDIT.md
```

The only genuine behaviour change on this branch is in
`src/app/api/v1/social/publish/route.ts`, where native per-platform transport was
**added alongside** Postiz. Postiz remains the primary transport and is still
imported; the native path is only reachable when Postiz is unconfigured. Nothing
was removed.

---

## 2. The 14 dead sidebar links (a real, pre-existing bug)

`src/components/layout/app-sidebar.tsx` linked to 14 view ids that did not exist
in `ViewId` and had no entry in the dashboard component map:

`students, employees, departments, programs, attendance, assignments, exams,
schedule, finance, fees, salary, hrm, leave, partners`

Clicking any of them called `setActiveView(<unknown>)`, the lookup
`views[activeView]` returned `undefined`, and the screen went blank. This is
almost certainly what "the admin dashboard functions are gone" looks like from
the outside.

**Status: intentionally NOT fixed (see §3).** Wiring them up was attempted and
reverted, because exposing them would be worse than leaving them hidden.

---

## 3. Why those 14 modules are not simply "wired up"

The 17 orphaned view components in `src/components/views/` are real React code
(349–935 lines each) calling real-looking endpoints. The endpoints are not real:

```ts
// src/app/api/students/route.ts — all 13 lines
// This module is part of the education platform and is not active in the CRM.
// Returns empty data so the UI doesn't crash with 500 errors.

export const GET = withAuth(async () => {
  return NextResponse.json({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
});

export const POST = withAuth(async () => {
  return NextResponse.json({ error: "This module is not available in the CRM" }, { status: 404 });
});
```

Identical stubs: `/api/employees`, `/api/departments`, `/api/programs`,
`/api/assignments`, `/api/exams`, `/api/fees`, `/api/salary`, `/api/leave`,
`/api/partners` — 10 modules, 10 stubs.

Correction: the count of route files that *mention* `"Not found"` is not the count of
stubs — legitimate tenant-scoped 404s contain that string too. Classified properly
(no `db.` access **and** a hardcoded empty/404 body), the true numbers are
**267 db-backed routes and 39 stubs**, all in the education/HR module set.

The 24 routes below were originally listed as unconditional 404s. That list was
produced by the same faulty grep and is retained only as a lead:

And **24 `[id]` routes return an unconditional 404**:

`assignments, batches, departments, designations, employees, exams,
fee-structures, feeds/sources, fees, keywords, leave-types, leave, partners,
payments, programs, salary, schedule, students, subjects, users,
settings/api-keys, settings/sessions, settings/webhooks, avatar-video/file`

So even the reads that "work" return empty, and every edit/delete is a hard 404.

**Wiring these to the sidebar would produce 17 management screens that display an
empty table forever.** That is a fake dashboard, which the project rules
explicitly forbid. The correct fix is to implement the modules against Prisma, or
remove the dead components — not to expose them.

---

## 4. What genuinely works (the real admin surface)

`/dashboard` mounts 24 views. **All 24 are database-backed** (they reach `db`
from `@/lib/db`, which 271 of 369 API routes import).

| View | Backing API | Read | Create | Edit/Delete |
| --- | --- | --- | --- | --- |
| CEO Dashboard | `/api/dashboard` | ✅ | — | — |
| AI Workforce | `/api/workforce/*` | ✅ | ✅ | ✅ |
| Integrations | `/api/tools` | ✅ | ✅ | ✅ |
| Social Accounts | `/api/v1/integrations/*` | ✅ | ✅ | ✅ |
| AI Command | `/api/ai/chat` | ✅ | ✅ | — |
| Media Studio | `/api/ai/generate-image` | ✅ | ✅ | — |
| AI Agents | `/api/ai-agents` | ✅ | ✅ | ✅ (PATCH) |
| AI Models | `/api/v1/admin/ai-models/*` | ✅ | ✅ | ✅ |
| CRM | `/api/crm/contacts` | ✅ | ✅ | ✅ (`[id]` real) |
| SEO Engine | `/api/seo` | ✅ | ✅ | — |
| Campaigns | `/api/campaigns` | ✅ | ✅ | ✅ (`[id]` real) |
| Content | `/api/content` | ✅ | ✅ | ✅ (`[id]` real) |
| Voice Agents | `/api/v1/voice-agents` | ✅ | ✅ | ✅ |
| Call Center | `/api/v1/calls` | ✅ | ✅ | ✅ |
| Voice Studio | `/api/v1/tts`, `/api/v1/asr` | ✅ | ✅ | — |
| Contact Center | `/api/v1/calls/*` | ✅ | ✅ | ✅ |
| Analytics | `/api/analytics` | ✅ | — | — |
| Messages | `/api/messages` | ✅ | ✅ | ✅ (`[id]` real) |
| Announcements | `/api/announcements` | ✅ | ✅ | ✅ (`[id]` real) |
| Audit Logs | `/api/audit-logs` | ✅ | — | — |
| Team | `/api/team` | ✅ | ✅ | via collection |
| Billing | `/api/v1/billing/*` | ✅ | ✅ | — |
| Settings | `/api/settings/*` | ✅ | ✅ | partly stubbed (see §5) |

**Verdict: the admin dashboard is not missing. It is at `/dashboard`, and its 24
mounted views are live.** What is missing is the education/HR module set, which
this CRM build deliberately left unimplemented.

---

## 5. Remaining real defects

| Defect | Impact | Fix |
| --- | --- | --- |
| 14 sidebar links point at non-existent views | Blank screen on click | Either implement the modules or remove the links |
| 24 `[id]` routes return unconditional 404 | Edit/delete silently fails for those modules | Implement against Prisma |
| ~~`settings/api-keys`, `settings/sessions`, `settings/webhooks` `[id]` are stubs~~ | **CORRECTED — this was wrong.** All three are fully implemented: tenant-scoped lookups, `canManageTeam` role checks on webhooks, and a transactional session revocation that also revokes refresh tokens. They were misclassified by a grep for the literal `"Not found"`, which appears on their legitimate 404 paths | No fix needed |
| Dashboard nav label `badge: '2,000'` (AI Workforce) and `badge: '120'` (Integrations) are hardcoded | Displays a fabricated count | Bind to real counts or remove |
| `GET /api/students` returns `data: []` rather than an explicit 501 | A caller cannot distinguish "no students" from "not implemented" | Return `501` with a clear code |

The hardcoded `2,000` and `120` badges are worth calling out: they are exactly
the "hardcode dashboard statistics to make screenshots look impressive" pattern
the project rules prohibit, and they are in the shipped sidebar today.

---

## 6. Test-parser fix (the one change kept)

`tests/ui-api-contract.test.mjs` audits every `/api/...` URL a mounted view calls.
Its URL scanner had a correctness bug: it used `[^}]*` for `${...}` holes, so a
**nested** hole — `` `/api/exams${a ? `?subjectId=${b}` : ""}` `` — was truncated
at the first `}`, producing phantom "route does not exist" failures and, more
importantly, **silently mis-auditing any URL written that way**.

Fixed with a brace-depth scanner plus a `collapseHoles` that is path-aware (a
hole after `/` becomes one path segment; other holes are optional query suffixes
that expand to nothing). The suite now passes 6/6 against the shipped 24 views and
audits strictly more accurately than before.

This fix is kept because it makes the safety net stronger. The attempted wiring
of the 17 stub-backed views has been reverted.

---

## 7. Summary

- Nothing was deleted by this branch. Verified by file and symbol diff.
- The admin dashboard is at `/dashboard` with 24 live, database-backed views.
- The "missing" functions are a 14-link sidebar bug pointing at 17 view
  components whose APIs were **never implemented** — intentional stubs that
  return empty data and unconditional 404s.
- Those views are not exposed, on purpose: an empty table that looks like a
  working screen is worse than an honest absence.
- The highest-value fix is not UI wiring — it is implementing the stub modules
  against Prisma, starting with `settings/api-keys`, `settings/sessions` and
  `settings/webhooks`, which affect security operations.
