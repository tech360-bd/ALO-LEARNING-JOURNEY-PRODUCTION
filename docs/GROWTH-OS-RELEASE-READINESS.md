# Growth OS Release Readiness & Rollback Plan (Phase 9)

- **Branch:** `arena/910dafda-alo-learning-journey-productio` (based on `27ee110`, PR #54; `main` and draft PR #55 left untouched).
- **Database Parity:** Zero new migrations added — reuses existing 169-model MySQL schema verified by `npm run verify:migrations`.
- **Verification Gate:** `npm run typecheck`, `npm run lint`, `npm test` (including `tests/growth-os.test.mjs`), `npm run verify:migrations`, `npm run verify:workflows`, and `npm run build` must all pass before release.
- **Owner Approvals Required Before Production Activation:**
  1. Connect & authorize Google OAuth (`GOOGLE_OAUTH_CLIENT_ID`/`SECRET`) and Meta App (`META_APP_ID`/`SECRET`) for live Facebook Reels / Instagram Reels / YouTube / Search Console publishing & insights.
  2. Set `PIPER_MODEL_PATH` / `PIPER_HTTP_URL` on VPS if neural Bengali Piper TTS is desired beyond built-in formant/eSpeak speech.
  3. Approve individual queued videos in `Child Safety & Consent` before publishing publicly.
  4. Approve VPS deployment & `scripts/deploy-production.sh` (outside sandbox scope).
- **Rollback Plan:** Revert commits on `arena/910dafda-alo-learning-journey-productio` or switch symlink back to previous release directory (`PREV_TARGET`); no database rollback is needed since no schema migration was added.
