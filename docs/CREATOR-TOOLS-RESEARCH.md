# Creator Tools & Media Automation Research

**Brand:** Learning Journey (`ALO-LEARNING-JOURNEY-PRODUCTION`)  
**Context:** Real family presenters (parents + child) producing original educational videos for YouTube, Facebook Page, and TikTok with strict child-safety, privacy, and zero-unnecessary-subscription requirements.  
**Last Verified:** 2026-11-28

## Evaluation Matrix

| Tool / Engine | Potential Use | Free / Paid Tiers | API & Automation Support | Watermarks & Export Quality | Privacy & Children's Content Fit | Decision for Learning Journey |
|---|---|---|---|---|---|---|
| **FFmpeg** (`@ffmpeg-installer/ffmpeg`, LGPL/GPL) | Deterministic transcoding, noise/silence detection, 16:9 / 9:16 crop, clip extraction, frame thumbnails, subtitle burn-in | Free / Open Source ($0) | Full local CLI + Node `execFile` pipeline (`src/lib/video-exec.ts`) | Zero watermarks; lossless / H.264 / AAC up to 4K | **Best fit:** 100% on-box processing; private raw family footage never leaves VPS | **INTEGRATE & SELF-HOST** (primary deterministic media engine) |
| **Whisper / faster-whisper / whisper.cpp** (MIT) | Multilingual & Bengali (`bn-BD`) transcription + SRT/VTT subtitles + speaker diarization (WhisperX) | Free / Open Source ($0 self-hosted compute) | Local HTTP microservice (`FASTER_WHISPER_URL`, `WHISPERX_URL`, `WHISPER_CPP_URL`) via `src/lib/asr-engine.ts` | No watermarks; plain SRT/VTT/JSON | **Best fit:** Self-hosted audio stays private; opt-in Z.AI fallback only when permitted | **INTEGRATE & SELF-HOST** (ASR + SRT/VTT generator) |
| **Buffer** (`buffer.com`) | Social scheduling & calendar | Free (3 channels); Essentials $6/ch/mo; Team $12/ch/mo | Legacy Publish API closed to new apps; limited webhook/partner API | N/A (scheduler only) | Cloud upload of video assets; limited multi-platform YouTube `Made for Kids` / TikTok audit controls | **DO NOT DEPEND ON** — build unified publishing queue + official OAuth adapters |
| **Metricool** (`metricool.com`) | Cross-platform scheduling & analytics | Free (1 brand, limited history); Starter ~$25/mo | API only on Advanced/Enterprise plans | Cloud media proxy | Third-party cloud storage of creator tokens & video assets | **DO NOT DEPEND ON** — use official YouTube/Meta/TikTok OAuth + analytics sync |
| **Repurpose.io** (`repurpose.io`) | Auto-crossposting finished videos across platforms | No free tier; $35–$179/mo per workflow/network | No open developer API for custom child-safety gates | No watermark on paid plans; rigid template rules | Auto-reposts without human child-safety or `Made for Kids` review gates | **DO NOT ADOPT** — risky blind cross-posting for child content |
| **OpusClip** (`opus.pro`) | AI highlight clipping & auto-captions | Limited free tier (watermarked); Starter $15/mo, Pro $29/mo | Enterprise API only | **Watermarked on free tier**; cloud 1080p on paid | Uploads full family/child raw videos to third-party US cloud servers | **REPLACE WITH IN-HOUSE** transcript segmenter + FFmpeg vertical crop + human preview |
| **Descript** (`descript.com`) | Text-based video editing & transcription | Free (1 hr/mo, watermarked 720p); Creator $24/mo | Limited Enterprise API | **Watermarked on free tier** | Cloud-first upload of raw family footage; overkill seat cost | **DO NOT ADOPT** — manual NLE + local Whisper/FFmpeg covers editing needs |
| **CapCut** (`capcut.com`) | Short-form captions & mobile edits | Free tier; Pro ~$8–$20/mo | No official server publishing/editing API | **Watermark/Pro lock on certain templates/exports** | ByteDance cloud terms grant broad license on cloud-processed assets | **OPTIONAL MANUAL ONLY** — never automate or send unapproved child footage to cloud |
| **n8n** (`n8n.io`, Fair-Code) | Workflow orchestration | Free self-hosted Community Edition; Cloud $20+/mo | Full webhooks & REST triggers | N/A (orchestrator) | Self-hosted keeps data local, but adds a separate runtime/DB to maintain | **OPTIONAL EXTERNAL** — use existing Next.js durable MySQL `ProductionJob` queue first to avoid duplicate schedulers |

## Architectural Conclusion
1. **No new paid SaaS subscriptions** are required or introduced.
2. **FFmpeg + local Whisper-compatible ASR** provide $0, watermark-free, privacy-preserving media processing, subtitle generation, clip extraction, and thumbnail frame capture on our own server.
3. **Official platform OAuth + REST adapters** (YouTube Data API v3, Meta Graph API v25/v26, TikTok Content Posting API v2) paired with our **Child Safety & Consent Gate** and **MySQL durable `ProductionJob` / `PublishingQueueItem` tables** eliminate blind third-party cross-posting risks.
