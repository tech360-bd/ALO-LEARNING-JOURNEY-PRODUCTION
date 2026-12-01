# Official Documentation & Upstream References

Verified on `2026-11-28` against the installed repository packages and upstream GitHub releases.

## 1. Installed Stack & Official Docs

| Component | Installed / Configured Version | Official Documentation & Upstream Source |
|---|---|---|
| **Next.js (App Router, `proxy.ts`, standalone)** | `next@16.4.6` (`^16.4.5`) | https://nextjs.org/docs/app · https://github.com/vercel/next.js |
| **React / React DOM** | `react@19.0.0` | https://react.dev |
| **Prisma ORM & Client (MySQL)** | `prisma@6.19.3`, `@prisma/client@6.19.3` | https://www.prisma.io/docs/orm · https://github.com/prisma/orm |
| **NextAuth** | `next-auth@4.24.15` | https://next-auth.js.org |
| **Playwright E2E** | `@playwright/test@1.65.1` | https://playwright.dev/docs/intro · https://github.com/microsoft/playwright |
| **Node.js** | `v22.22.3` (`.node-version`: 22) | https://nodejs.org/docs/latest-v22.x/api/ |
| **Docker & Compose** | Multi-stage Node 22 standalone (`Dockerfile`, `docker-compose.yml`) | https://docs.docker.com/compose/ |
| **GitHub Actions Environments & OIDC** | `.github/workflows/{ci,deploy}.yml` | https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-deployments/managing-environments-for-deployment |
| **Tailscale GitHub Action & Workload Identity Federation** | `tailscale/github-action@064b10558093f38325e838ddea35486bdc6b1d5c` (`v4.4.0`, released `2026-10-29`) | https://github.com/tailscale/github-action/releases/tag/v4.4.0 · https://tailscale.com/kb/1584/workload-identity-federation |

## 2. Deployment & Security Configuration Notes (Verified Against `tailscale/github-action@v4.4.0`)

1. **Tailscale Authentication (`deploy.yml`)**:
   - Currently wired for ephemeral tagged OAuth client credentials (`TAILSCALE_OAUTH_CLIENT_ID`, `TAILSCALE_OAUTH_SECRET`, `vars.TAILSCALE_TAGS`, `version: '1.104.4'`).
   - Also supports **Tailscale Workload Identity Federation (OIDC)** in `tailscale/github-action@v4.4.0` using `permissions: { id-token: write }`, `oauth-client-id`, `audience`, and `tags` (requires Tailscale `>= 1.90.1` and a federated identity configured with `auth_keys:write` scope and `tagOwners`).
   - Plain single-use auth keys (`tskey-*`) are deprecated and explicitly rejected by `.github/workflows/deploy.yml`.

2. **GitHub `production` Environment Protection**:
   - `deploy.yml` verifies `GET /repos/{owner}/{repo}/environments/production` has at least one required reviewer before attempting any VPS SSH deploy.
   - Repository state observed on `2026-11-28`: `environments` count = `0`, and repository `actions/variables` query returned HTTP `403` for the sandbox GitHub token. Deployment remains intentionally gated and blocked until an administrator configures the `production` environment, required reviewers, Tailscale OAuth/WIF credentials, and SSH host key secrets (`SERVER_HOST` / `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_SSH_HOST_KEY`, `VPS_DEPLOY_ENABLED=true`).

---

# 3. Owner-supplied upstream sources (verified 2026-12-01)

The links below were supplied by the owner on 2026-12-01 alongside the request to
confirm every dashboard function works. **None of them is installed or called by
this application.** They are recorded here for evaluation only, with the licence
read from the GitHub API on that date, because licence is the first thing that
decides whether a candidate can be adopted at all.

> **Reality check, stated plainly:** adopting any of these does not make the
> OAuth connection flow work. That flow is blocked on **provider credentials and
> app review** (see §4), not on missing code. A new dependency cannot substitute
> for a Meta App Review or a Google OAuth verification.

## 3.1 Repositories — licence and status as read from the GitHub API

| Repository | Licence | Lang | Stars | Last push | Relevance to this project |
|---|---|---|---|---|---|
| `postmill-ai/postmill-app` | **AGPL-3.0** | TypeScript | 355 | 2026-12-01 | Closest analogue: social publishing + scheduling + creative suite. AGPL is viral — cannot be linked into a closed product. |
| `activepieces/activepieces` | Other (NOASSERTION) | TypeScript | 25.8k | 2026-12-01 | Workflow automation + ~400 MCP servers. Licence must be read in-file before any use. |
| `livekit/livekit` / `livekit/agents-js` | Apache-2.0 | Go / TypeScript | 22.5k / 978 | 2026-12-01 | Realtime media + Node agents. Apache-2.0 is permissive; relevant only if live calls are built. |
| `zavudev/zavu-inbox` | Apache-2.0 | TypeScript | **3** | 2026-08-20 | Shared inbox (SMS/WhatsApp/Email/Telegram). Very early — 3 stars, no release history. |
| `directus/directus` | Other (NOASSERTION) | TypeScript | 38.8k | 2026-12-01 | Headless CMS / DB backend. **Competes** with this app's own Prisma+admin stack. |
| `honwee/mynah` | Apache-2.0 | Go | 336 | 2026-10-24 | Self-hosted realtime digital human, one GPU. Relevant to the avatar/voice surface. |
| `datascale-ai/opentalking` | Apache-2.0 | Python | 3.4k | 2026-09-04 | Digital-human framework (real-time conversation). Same surface as above. |
| `ruvnet/ruflo` | MIT | TypeScript | 82.7k | 2026-12-01 | Agent harness / swarm orchestration. Overlaps the existing AI-workforce views. |
| `jookies/jasmin` | Other (NOASSERTION) | Python | 1.2k | 2026-04-26 | SMS gateway. The app already uses HTTPSMS; only relevant for self-hosted SMS. |
| `anomalyco/nightmail` | MIT | TypeScript | 155 | 2026-12-01 | Email client. Not a service the dashboard needs. |
| `sahilatahar/Code-Sync` | MIT | TypeScript | 335 | 2026-06-17 | Collaborative code editor. No dashboard surface for it. |
| `abdiraimov-otabek/dashboard-design-skill` | MIT | — (skill) | 1.3k | 2026-11-25 | A Claude Code *skill* for dashboard UI patterns, not a library. Reference material only. |
| `SWE-agent/SWE-agent` | MIT | Python | 20.9k | 2026-11-23 | Autonomous issue-fixing agent. Developer tooling, not product runtime. |
| `EricTechPro/jarvis` | **AGPL-3.0** | JavaScript | 317 | 2026-11-29 | Screen-perception desktop assistant. AGPL; desktop, not web. |
| `vxcontrol/pentagi` | MIT | Go | 35.4k | 2026-11-13 | **Autonomous penetration testing.** Offensive security tool. |
| `codebuilder0101/pro-pentagi-AI-Agents-system` | MIT | Go | 35 | 2026-02-25 | Fork/derivative of PentAGI, stale since 2026-02. |
| `ThreatDefence/agentic-attack-detections` | MIT | Python | 1k | 2026-12-01 | Detection rules/IOCs **against** agent attack frameworks. Defensive — relevant to hardening, not to features. |

## 3.2 A security decision this list forces

`pentagi`, `pro-pentagi-AI-Agents-system` and `agentic-attack-detections` form an
offensive-security cluster: an autonomous pentest agent, its derivative, and
detections written against that same class of tool (the detection repo names
ARTEX, Cairn, PentAGI, HexStrike, CyberStrikeAI and Strix explicitly).

**Recommendation: do not add these to this repository.** This application is a
public-facing admin surface holding tenant OAuth tokens, admin credentials and a
MySQL database. Vendoring an autonomous exploitation agent next to it increases
the attack surface for no product benefit, and the CI secret scanner plus the
existing "fail closed" posture assume the codebase is not dual-use. If offensive
security testing is wanted, run PentAGI **separately**, against an isolated copy,
under its own approval — not inside this deployment.

## 3.3 Documentation and organisation links

| Link | What it is | Note |
|---|---|---|
| https://jarvis.cx | Commercial product site | Not a source of code. |
| https://jarvis.institute/compare/jarvis-vs-chatgpt | Marketing comparison page | Not a specification; useful only as competitor framing. |
| https://www.larksuite.com | Commercial suite (Feishu) | No self-hostable code offered. |
| https://docs.apilayer.com | Commercial API marketplace docs | Reference only. |
| `github.com/orgs/{SWE-agent, MeiGen-AI, MirrorFly, infobip, jarves}` | Organisations (10/18/26/122/9 public repos) | Organisations, not single projects. See §3.4. |
| `github.com/topics/jarvis-ai` | GitHub topic page | A tag, not a project — no single upstream to evaluate. |

## 3.4 Organisations worth a second look, and why

- **`infobip` (122 repos)** — CPaaS for SMS/voice/WhatsApp. This is a **commercial
  API**, so adoption means credentials and a contract, not vendored code. It would
  be a *replacement* for the current HTTPSMS path in `src/lib/`, and only if the
  owner wants paid SMS.
- **`MirrorFly` (26 repos)** — CPaaS for in-app chat/voice/video. Same shape as
  Infobip: commercial SDK, licence-gated.
- **`MeiGen-AI` (18 repos)** — generative media; potentially interesting for the
  avatar/video surface, but each repo needs its own licence read.
- **`SWE-agent` (10 repos)** — the org behind the repo in §3.1; developer tooling.
- **`jarves` (9 repos)** — no organisation description; nothing to evaluate yet.

## 4. What is actually required to make the Connect flow work

No repository above changes this list. The blocker is external approval:

1. `META_APP_ID` + `META_APP_SECRET` (and the equivalent for each provider) in the
   server environment.
2. `NEXT_PUBLIC_SITE_URL` set to the public HTTPS origin, so the redirect URI
   registered at the provider matches exactly.
3. **Meta App Review** for `pages_manage_posts`, `pages_read_engagement`,
   `pages_show_list`, plus a Page role and an approved test account.
4. Equivalent review per platform: Google OAuth verification (YouTube), TikTok
   client audit, LinkedIn Community Management API, X tier access, Pinterest API
   approval.

Until 1–4 exist, every card correctly renders **"Credentials missing"** and no
report can honestly claim a verified connection. See
`SOCIAL-PROVIDER-CAPABILITY-MATRIX.md` and `SOCIAL-PROVIDER-SETUP.md`.
