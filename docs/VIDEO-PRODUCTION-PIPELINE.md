# Local Video Production Pipeline (`src/lib/production/video-factory.ts`)

- **Reused Infrastructure:** `resolveFfmpegBinary`, `resolveFfprobeBinary`, `synthesizeLocalSpeech` (`src/lib/local-audio.ts`), `probeMediaMetadata` (`src/lib/production/media-pipeline.ts`), `splitLongVideoScript` (`src/lib/long-video-plan.ts`), and `public/fonts/HindSiliguri-Bold.ttf`.
- **Aspect Ratios & Presets:** `9:16` (`1080x1920`), `1:1` (`1080x1080`), `4:5` (`1080x1350`), `16:9` (`1920x1080`), with duration presets from `15-30s` up to `5+ min`.
- **Honesty & Quality Gate (`verifyRenderedVideoQuality`):** Every rendered video is labeled `rendered_motion_graphic` (never falsely described as live-action footage) and verified via FFprobe for valid video dimensions, audio stream presence, `.srt` and `.vtt` subtitle files, and non-empty JPEG thumbnail before persisting.
- **Paid Video Gate (`checkPaidVideoProviderPolicy`):** `sora`, `veo`, `runway`, `kling`, `heygen`, and `elevenlabs` fail closed with `403 blocked_by_budget_policy`.
