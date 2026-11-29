# ALO EDUCATION — Model and Hardware Report

> Section 23 deliverable. Local AI model tiers (Ollama / llama.cpp / vLLM / LocalAI), quantisation, context length, VRAM tiers (CPU-ok / 8GB / 24GB / 40GB+), model-router logic, and the rule that heavy AI runs on separate GPU worker servers — never overloading production web servers.

## 1. Local-AI-default principle

The master prompt Section 14 is explicit: "Use local AI models as the default. Keep paid external AI APIs disabled by default. Never silently send company data to external providers. Local AI still requires hardware, electricity, storage, and maintenance. Do not overload existing production servers with large AI models. Use separate GPU worker servers when required."

This report defines how local models are tiered, routed, and hosted. The production Next.js web server (the existing monolith) handles only lightweight orchestration and JSON API traffic. All model inference, image generation, video generation, and audio processing runs on separate GPU worker servers (or CPU workers for small models), invoked through the Model Router over the internal network. This separation is non-negotiable: a 24GB model must never share a process or a host with the web server.

## 2. The four VRAM tiers

Every model entry in the `AiModelEntry` registry declares a `vramTier`. The scheduler and Model Router use this tier to decide where a model may run and how many concurrent inferences are permitted.

| Tier | Hardware | Typical models | Concurrency (per worker) | Use cases |
|---|---|---|---|---|
| `cpu-ok` | CPU only, ≥8 cores, ≥16GB RAM | Small quantised LLMs (Qwen 1.5B–7B Q4), Whisper-base, Piper TTS, embedding models | 4–8 | Routing, classification, summarisation, ASR, TTS, embeddings |
| `8gb` | GPU with ≥8GB VRAM (e.g. RTX 3060) | 7B Q4 models, small image models | 2–4 | Light content, small images, codex autocomplete |
| `24gb` | GPU with ≥24GB VRAM (e.g. RTX 4090) | 7B–14B Q4/Q5, 30B Q3, LTX-Video, AnimateDiff, LivePortrait, SadTalker, Real-ESRGAN | 1–3 | Coding agents, image gen, short video, avatar |
| `40gb+` | GPU with ≥40GB VRAM (e.g. A100 40GB/80GB, 2×4090) | 70B Q4, Wan2.2, HunyuanVideo, Mochi, SkyReels-V2 | 1 | Long-form video, large coding models, heavy multi-modal |

The tiers are deliberately coarse. The scheduler matches a task's required tier to a worker's available tier; a `cpu-ok` task may run on any worker, a `40gb+` task only on a `40gb+` worker.

## 3. Local model engines

Four engines are supported as `selected` in the integration registry (see the GitHub Integration Report). Each has a role:

| Engine | Strength | Deployment | Use for |
|---|---|---|---|
| Ollama | Easy model management, broad compatibility | docker-service on CPU or GPU worker | Default for `cpu-ok` and `8gb` LLM inference; dev and light production |
| llama.cpp | Lowest-level, most flexible, best CPU/GPU mix | native-package | CPU-only hosts; quantised inference where Ollama overhead is unwanted |
| vLLM | Highest throughput, PagedAttention, continuous batching | docker-service on `24gb`/`40gb+` GPU worker | Production LLM serving for many concurrent requests |
| LocalAI | OpenAI-compatible drop-in API | docker-service | Drop-in replacement where code expects an OpenAI endpoint |

The Model Router abstracts these behind one internal API: a task asks for a capability (e.g. "chat completion, 8k context"), and the router picks an engine + model + worker that satisfies the capability and the tier.

## 4. Quantisation strategy

Quantisation trades precision for VRAM and speed. The registry tracks each model's quantisation in `AiModelEntry.quantisation`.

| Quantisation | VRAM (7B) | Quality | Use |
|---|---|---|---|
| Q4_K_M | ~4–5GB | Good | Default for `8gb` and `cpu-ok` |
| Q5_K_M | ~5–6GB | Better | When quality matters and VRAM allows |
| Q8_0 | ~7GB | Near-lossless | `8gb`/`24gb` for high-quality outputs |
| FP16 | ~14GB | Full | `24gb` for production quality |
| FP16 (70B) | ~140GB | Full | `40gb+` (multi-GPU) for flagship tasks |

Default policy: ship Q4_K_M for routine work, Q8 or FP16 for customer-facing or quality-sensitive outputs (content, video narration, coding). Quantisation is recorded per model entry so the router can prefer higher precision when a `24gb` worker is free.

## 5. Context length

Context length drives VRAM and latency. The registry records `contextLength` per model entry.

| Context | VRAM impact | Use |
|---|---|---|
| 4k | Low | Classification, short Q&A, routing |
| 8k | Medium | Default chat, coding autocomplete |
| 32k | High | Document analysis, RAG over long docs |
| 128k+ | Very high | Codebase-wide coding agents, long-form video scripts |

The Model Router rejects a task whose required context exceeds a model's declared context length, rather than silently truncating.

## 6. Model registry fields

The existing `AiModelEntry` and `AiModelProvider` models carry the master prompt Section 14 model registry fields. The mapping:

| Section 14 field | Storage |
|---|---|
| Model name | `AiModelEntry.name` |
| Version | `AiModelEntry.version` |
| Repository | `AiModelEntry.repository` |
| Model-weight source | `AiModelEntry.weightSource` (additive) |
| Licence | `AiModelEntry.licence` (additive; see Licence Report) |
| Quantisation | `AiModelEntry.quantisation` (additive) |
| Context length | `AiModelEntry.contextLength` (additive) |
| Capabilities | `AiModelEntry.capabilities` (JSON: chat, code, vision, audio, image, video) |
| Hardware requirements | `AiModelEntry.vramTier` (additive) |
| Download status | `AiModelEntry.downloadStatus` (additive) |
| Health | `CircuitBreakerState` + `AiModelEntry.health` |
| Performance | `AiModelEntry.perfStats` (JSON: tokens/sec, latency p95) |

All additive fields are nullable new columns — additive only.

## 7. Model Router logic

The Model Router is the control-plane component that selects a model for a task. Its decision flow:

```
1. Task declares: capability (chat/code/vision/audio/image/video),
   requiredContext, qualityTier (draft/standard/high), dataSensitivity,
   externallyEligible flag.

2. Router filters AiModelEntry by:
   - capability match
   - contextLength >= requiredContext
   - vramTier <= highest available worker tier
   - downloadStatus = 'ready'
   - health = 'healthy' (CircuitBreakerState closed)
   - licence commercial-use allowed for this task

3. Router ranks candidates by:
   - prefer local over external (local-AI-default)
   - prefer higher quality if qualityTier=high and a free higher-tier worker exists
   - prefer lower VRAM if qualityTier=draft (leave heavy workers free)
   - prefer lower latency (perfStats p95)

4. If externallyEligible is false AND no local model satisfies:
   -> reject the task with reason 'no-local-model'. Do NOT fall back to external.

5. If externallyEligible is true AND approved:
   -> route to external provider, after Presidio PII scrub, logged to AuditLog.

6. Router records the assignment in AgentModelAssignment and dispatches
   to the chosen worker.
```

The router never silently escalates to an external paid API. Step 4 is the hard stop that enforces local-AI-default.

## 8. Separate GPU worker servers

The master prompt forbids overloading production web servers with large AI models. The architecture (see the Master-Architecture deliverable) places inference on isolated workers:

- **CPU worker pool** — runs `cpu-ok` models (Ollama, llama.cpp, Whisper, Piper, embeddings). Can co-locate with the web server's host if resources allow, but ideally a separate small instance to keep the web process responsive.
- **8GB GPU worker** — one or more RTX 3060-class hosts for `8gb` tasks.
- **24GB GPU worker** — RTX 4090-class hosts for `24gb` tasks (coding agents, image gen, short video, avatars).
- **40GB+ GPU worker** — A100 40GB/80GB or multi-GPU hosts for `40gb+` tasks (long-form video, 70B models).

Each worker runs as a Docker service (Ollama, vLLM, ComfyUI, etc.) behind the internal network. The web server talks to workers over authenticated HTTP; workers never expose ports to the public internet. Workers report heartbeats and health to the control plane; `CircuitBreakerState` opens on a worker that fails its heartbeat or returns errors above threshold.

### 8.1 Why separate

Running a 24GB model on the web server would: consume VRAM the web server does not have, block the event loop during inference, starve HTTP request handling, and risk OOM crashes that take the whole platform down. Separation means a model crash takes down one worker, not the platform, and the circuit breaker routes around it.

### 8.2 Procurement honesty

The platform does not today have a provisioned `40gb+` worker. Procurement of GPU worker servers (especially for 60-minute video pipelines) is a REMAINS item recorded in the implementation-status deliverable. Until a `40gb+` worker exists, `40gb+` tasks are rejected with reason 'no-hardware' — never silently downgraded to an external paid API.

## 9. Media pipeline hardware

The media pipeline (Section 16) has the heaviest hardware demands. The tier mapping:

| Media task | Required tier | Engine |
|---|---|---|
| Short-form video (≤15s) | 24gb | LTX-Video / AnimateDiff via ComfyUI |
| Long-form video (up to 60 min) | 40gb+ | Wan2.2 via ComfyUI, scene-by-scene |
| Talking avatar | 24gb | LivePortrait / SadTalker |
| Image generation | 8gb–24gb | Stable Diffusion via ComfyUI |
| Video upscale | 24gb | Real-ESRGAN |
| ASR | cpu-ok | faster-whisper |
| TTS | cpu-ok | Piper / Coqui |
| Video editing/assembly | cpu-ok | FFmpeg / MoviePy / Remotion |

Long-form video up to 60 minutes is a **pipeline**, not a single model inference. The Section 16 pipeline (script → chapters → storyboard → scenes → narration → music → subtitles → timeline → render → QA → export) runs scene-by-scene on `24gb`/`40gb+` workers and assembles on a `cpu-ok` worker with FFmpeg/Remotion. Individual scenes can be regenerated without rebuilding the whole video. A 60-minute continuous clip from one model is not claimed.

## 10. Monitoring and cost

The master prompt Section 21 requires real monitoring of GPU usage, storage, and cost. Each worker reports:

- GPU utilisation (%), VRAM used/total, temperature.
- Inference throughput (tokens/sec, images/sec, frames/sec).
- Queue depth and wait time.
- Power draw (where available).

These are surfaced in the Super Admin Dashboard's Resource Usage module and stored for cost accounting. Cost is computed from worker-hours × amortised hardware cost + electricity; no fabricated figures, only measured worker-hours.

## 11. Failover and degradation

If a worker fails:

1. `CircuitBreakerState` opens for that provider/model.
2. The Model Router re-routes pending tasks to another worker of the same tier if available.
3. If no same-tier worker is available, the task is queued (not dropped) until a worker recovers or is provisioned.
4. `cpu-ok` tasks may be re-routed to the web server's host only if co-location is explicitly enabled (default off).

The platform degrades gracefully: a failed `40gb+` worker pauses long-form video tasks but does not affect `cpu-ok` chat, CRM, or dashboard traffic.

## 12. Storage and model lifecycle

Local models consume significant storage. The registry tracks each model's storage footprint and lifecycle:

- **Download**: a model is downloaded once per worker tier that needs it; the download is checksum-verified and recorded in `AiModelEntry.downloadStatus`.
- **Storage**: models live on the worker's local disk (fast NVMe for inference); the registry records the on-disk size.
- **Versioning**: when a new model version is downloaded, the old version is kept until the new version passes health checks, then the old version is deprecation-flagged and eventually purged.
- **Garbage collection**: a scheduled `WorkflowRun` removes models not referenced by any `AgentModelAssignment` and older than the retention window (default 90 days), freeing worker disk.

This prevents the common failure mode of a worker's disk filling with stale model versions. The registry's `downloadStatus`, `health`, and `perfStats` fields give the Super Admin Dashboard a live view of what is installed where.

## 13. Electricity and cost honesty

The master prompt Section 14 notes that "local AI still requires hardware, electricity, storage, and maintenance." The cost model is honest about this:

- **Hardware cost** — amortised over the worker's expected life (e.g. an RTX 4090 worker amortised over 3 years).
- **Electricity** — measured from worker power draw where available; estimated from GPU TDP × utilisation × hours where not.
- **Storage** — cost per GB-month for model and output storage.
- **Maintenance** — a labour overhead estimate for worker upkeep.

These are surfaced in the Resource Usage module as worker-hours × cost, with no fabricated productivity offset. The 70% AI-handled-work target (Section 17 of the master prompt) is measured against this cost, not against an inflated "savings" figure.

## 14. Acceptance against the master prompt

| Section | Requirement | How this report satisfies it |
|---|---|---|
| 14 | Local AI default, four engines | Section 3. |
| 14 | Model registry with 12 fields | Section 6. |
| 14 | Model router by task + hardware | Section 7. |
| 14 | External APIs disabled by default | Section 7 step 4 hard stop. |
| 14 | Separate GPU worker servers | Section 8. |
| 14 | Never overload production web servers | Section 8.1. |
| 16 | 60-min video pipeline (not single clip) | Section 9. |
| 21 | Real GPU/storage/cost monitoring | Section 10. |
| 25 | Do not claim hardware capacity until provisioned | Section 8.2 honesty; implementation-status tracks procurement. |

The model-hardware plan is honest: it defines tiers, routing, and separation, and it explicitly records that `40gb+` workers are not yet provisioned. No inference claim is made for hardware that does not exist.
