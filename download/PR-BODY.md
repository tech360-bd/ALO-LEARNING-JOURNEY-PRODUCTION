# PR: Master Integration Plan + Admin OAuth Connect-Flow Spec

## Summary

Adds two engineering PDFs to `download/` that together address the expanded
integration scope **and** the functional requirement that the admin dashboard's
social-media Connect buttons work 100%.

This work is **done**: both documents are generated, verified (11/11 and 12/12
pdf_qa checks passed), and committed. No code changes — documentation only.

## What's in this PR

| File | Pages | Purpose |
| --- | --- | --- |
| `download/ALO-Master-Integration-Plan.pdf` | 11 | Consolidated assessment of **25** open-source repos / commercial products, unified 4-phase roadmap |
| `download/ALO-Admin-OAuth-Connect-Flow-Spec.pdf` | 12 | Implementation-ready spec for the admin social-media OAuth Connect flow (popup + postMessage, 6 platforms, audit checklist) |

## ALO Master Integration Plan

Consolidates the earlier 7-repo blueprint with **18 new candidates** across 7
capability domains into a single 4-phase roadmap. Key findings:

- **Directus** — standout new candidate; supports MySQL directly (shares ALO's DB); fair-code license needs legal review.
- **SWE-agent / mini-swe-agent** — best AI-agent fit, but needs sandboxed isolation (executes arbitrary bash).
- **MeiGen-AI / opentalking / Mynah** — digital-human services requiring GPU.
- **Skip recommendations**: `jarves` org (abandoned 2018 PHP CMS), `EricTechPro/jarvis` (1-commit AGPL desktop fork, no API), `jarvis.cx` (Enterprise-API-only SaaS), the **PentAGI mirror** (same software as upstream — use upstream only).
- **Licensing hazard**: MirrorFly — most repos have no license file (= proprietary); only 3 MIT client libs are safe.
- Phases: 1 = zero-infra SaaS · 2 = open-source sidecars · 3 = AI-agent/GPU runtimes · 4 = gated PentAGI (legal + isolation gates).

Includes a consolidated 25-row comparison table (Table 1) and cross-cutting
risk analysis (license, security/blast-radius, operational, maintenance).

## Admin OAuth Connect-Flow Specification

Directly addresses the requirement: clicking Connect → popup opens → user logs
in → account authorizes and attaches to the dashboard. Implementation-ready:

- **8-step popup + postMessage handshake** with the exact self-closing HTML payload.
- **2 ALO route handlers**: `POST /api/oauth/start` (state + PKCE, returns `authUrl`) and `GET /api/oauth/callback/[provider]` (validates state, exchanges code server-side, encrypts, persists).
- **Per-platform OAuth table** for all 6 (Facebook, Instagram, X/Twitter, LinkedIn, TikTok, YouTube) — exact authz/token URLs, scopes, token lifetimes, review friction, and the gotchas (X mandatory PKCE + $200/mo paywall, Facebook 90-day data-access window, YouTube first-auth-only refresh token, Instagram FB-Page-linkage, TikTok two-product review).
- **Encrypted Prisma schema** (`ConnectedAccount` with `accessTokenEncrypted`/`accessTokenIv`/`accessTokenTag` via AES-256-GCM) — tokens never touch `localStorage`.
- **12 failure modes** with symptoms + recovery (popup blocked, state mismatch, denied consent, token-exchange errors, expired refresh tokens, etc.).
- **29-item 100%-functional audit checklist** across handshake correctness, per-platform correctness, security, resilience.
- **Recommended implementation order** (X → LinkedIn → Facebook → Instagram → YouTube → TikTok) with rationale.

Aligns with the existing `tests/social-oauth-ui-flow.test.mjs` on `main`.

## Decisions flagged for review

1. **PentAGI EULA/AGPL clearance** — gates Phase 4 entirely.
2. **Directus fair-code license review** — confirm ALO's revenue/headcount position before depending on it.
3. **Start all 6 platform app-review registrations on day one** — YouTube verification is 2–6 weeks and may need a $15k–75k CASA audit; it's the longest pole, not the engineering.

## Verification

- Both PDFs generated via ReportLab + Playwright cover (Crystal Blue Template 07), fonts embedded, working TOC.
- Master Plan: pdf_qa **11/11 passed**, 0 errors (5 cosmetic CJK-rule em-dash warnings on English text, non-blocking).
- OAuth Spec: pdf_qa **12/12 passed**, 0 errors.
- No markdown artifacts, no leftover placeholders, all tables render, page numbering present.

## Checklist

- [x] PDFs generated and verified
- [x] Committed on a feature branch off latest `main`
- [ ] Pushed to `origin`
- [ ] PR opened against `main`

---

## To complete this PR (run with GitHub credentials)

The sandbox has **no GitHub push credentials** (no `GITHUB_TOKEN`, no
`credential.helper`, no SSH key). From a machine with push access to
`tech360-bd/ALO-LEARNING-JOURNEY-PRODUCTION`:

```bash
cd <path-to>/ALO-LEARNING-JOURNEY-PRODUCTION

# the commit is already on branch:
#   docs/master-integration-plan-and-oauth-connect-flow-spec
# (commit 79956ae, 1 ahead of main, 0 behind)

git push -u origin docs/master-integration-plan-and-oauth-connect-flow-spec
```

Then open the PR against `main` with the title:

> docs: Master Integration Plan + Admin OAuth Connect-Flow Spec

and this file (`download/PR-BODY.md`) as the body. Or, with `gh` installed:

```bash
gh pr create \
  --base main \
  --head docs/master-integration-plan-and-oauth-connect-flow-spec \
  --title "docs: Master Integration Plan + Admin OAuth Connect-Flow Spec" \
  --body-file download/PR-BODY.md
```
