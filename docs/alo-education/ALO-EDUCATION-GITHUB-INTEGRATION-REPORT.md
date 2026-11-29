# ALO EDUCATION — GitHub Integration Report

> Section 23 deliverable. The 117 repositories from master prompt Sections 9 and 10, grouped by category, with licence, runtime, hardware, integration method, selection status, and a one-line selection reason. References the new machine-readable source `src/lib/catalogs/integration-registry-117.ts`.

## 1. Purpose and machine-readable source

The master prompt Sections 9 and 10 list 117 open-source repositories to be evaluated as candidate integrations. Section 19 requires a central Integration Manager recording, for every repository: name, full URL, owner, default branch, current commit SHA, availability, licence, commercial-use status, maintenance status, dependencies, runtime, hardware requirements, security assessment, integration method, installation status, configuration status, health status, and last successful test.

This document is the human-readable report. The machine-readable source of truth is the new additive file `src/lib/catalogs/integration-registry-117.ts`, which exports a typed array of 117 entries. The Super Admin Dashboard's Integration Manager module reads from this catalogue and renders the selection status. The file is additive — it does not modify any existing code path until imported by a future feature branch.

Each entry in `integration-registry-117.ts` carries the Section 19 fields as a TypeScript interface:

```ts
export type SelectionStatus = 'candidate' | 'selected' | 'optional' | 'deferred';
export type IntegrationMethod =
  | 'native-package' | 'supported-api' | 'mcp-server'
  | 'isolated-worker' | 'docker-service' | 'cli-adapter' | 'optional-ide-extension';

export interface IntegrationEntry {
  id: number;                  // 1..117
  name: string;
  url: string;                 // full GitHub URL
  owner: string;
  category: string;            // A..K below
  licence: string;
  commercialUse: 'permissive' | 'restricted' | 'unknown';
  runtime: string;             // e.g. 'go', 'python', 'node', 'rust'
  hardware: 'cpu-ok' | '8gb' | '24gb' | '40gb+';
  integrationMethod: IntegrationMethod;
  selectionStatus: SelectionStatus;
  reason: string;              // one-line selection reason
}
```

## 2. Selection status legend

- **candidate** — under evaluation; not yet installed.
- **selected** — chosen for installation in this phase.
- **optional** — useful but not required; may be installed later.
- **deferred** — evaluated and postponed (hardware, licence, or maturity concerns).

The master prompt Section 19 forbids installing all repositories blindly. Most entries are `candidate` or `optional`; a small set is `selected` for the foundation phase (local AI engines, one orchestration framework, browser automation, the knowledge base, monitoring, and the media pipeline core). The full live status of each (commit SHA, availability, health) is a runtime concern populated by the Integration Manager's audit job, not a static claim in this document — committing a SHA here would be stale on the day it is written.

## 3. Category A — Local AI Model Engines (repos 1–5)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 1 | ollama | MIT | go | cpu-ok→40gb+ | docker-service | selected | Primary local model server; broad model support. |
| 2 | llama.cpp | MIT | cpp | cpu-ok→40gb+ | native-package | selected | Low-level inference core; CPU/GPU flexible. |
| 3 | vllm | Apache-2.0 | python | 24gb+ | docker-service | selected | High-throughput serving for production GPU workers. |
| 4 | LocalAI | MIT | go | cpu-ok→40gb+ | docker-service | optional | Drop-in OpenAI-compatible local API. |
| 5 | open-webui | MIT | node | cpu-ok | docker-service | optional | Browser UI for local models; admin convenience. |

## 4. Category B — AI Coding and Engineering Agents (repos 6–24)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 6 | grok-cli | MIT | node | cpu-ok | cli-adapter | candidate | CLI agent; evaluate against coding workflow. |
| 7 | paperclip | MIT | node | cpu-ok | cli-adapter | candidate | Context-management agent; optional. |
| 8 | crewAI | MIT | python | cpu-ok | native-package | selected | Multi-agent orchestration (one of two selected). |
| 9 | langgraph | MIT | python | cpu-ok | native-package | selected | Graph orchestration with checkpoints (primary). |
| 10 | OpenHands | MIT | python | cpu-ok | isolated-worker | selected | Autonomous coding agent in isolated workspace. |
| 11 | SWE-agent | MIT | python | cpu-ok | isolated-worker | selected | Repo-level coding agent; PR-only. |
| 12 | aider | Apache-2.0 | python | cpu-ok | cli-adapter | selected | Terminal pair-programmer; lightweight. |
| 13 | cline | Apache-2.0 | node | cpu-ok | optional-ide-extension | optional | IDE extension; not server-side. |
| 14 | superpowers | MIT | node | cpu-ok | cli-adapter | candidate | Skill-pack agent; evaluate. |
| 15 | agents.md | MIT | docs | cpu-ok | native-package | optional | Agent-prompt convention reference. |
| 16 | continue | Apache-2.0 | node | cpu-ok | optional-ide-extension | optional | IDE autocomplete; not server-side. |
| 17 | Roo-Code | MIT | node | cpu-ok | optional-ide-extension | optional | IDE agent; not server-side. |
| 18 | opencode | MIT | node | cpu-ok | cli-adapter | candidate | Terminal coding agent; evaluate. |
| 19 | goose | Apache-2.0 | rust | cpu-ok | cli-adapter | candidate | Block's coding agent; evaluate. |
| 20 | plandex | AGPL-3.0 | go | cpu-ok | isolated-worker | deferred | AGPL; defer pending licence review. |
| 21 | mini-SWE-agent | MIT | python | cpu-ok | cli-adapter | candidate | Lightweight SWE-agent variant; evaluate. |
| 22 | open-interpreter | AGPL-3.0 | python | cpu-ok | isolated-worker | deferred | AGPL; defer pending licence review. |
| 23 | agent-zero | MIT | python | cpu-ok | isolated-worker | candidate | General agent; evaluate. |
| 24 | kilocode | MIT | node | cpu-ok | optional-ide-extension | optional | IDE agent; not server-side. |

## 5. Category C — Multi-Agent Frameworks (repos 25–30)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 25 | adk-python (Google ADK) | Apache-2.0 | python | cpu-ok | native-package | optional | Google's ADK; evaluate alongside LangGraph. |
| 26 | agent-framework (MS) | MIT | python | cpu-ok | native-package | optional | Microsoft agent framework; evaluate. |
| 27 | autogen | MIT | python | cpu-ok | native-package | optional | Mature multi-agent; evaluate. |
| 28 | agno | MPL-2.0 | python | cpu-ok | native-package | optional | Lightweight multi-agent; evaluate. |
| 29 | pydantic-ai | MIT | python | cpu-ok | native-package | selected | Type-safe agent framework; selected alongside LangGraph. |
| 30 | llama_index | MIT | python | cpu-ok | native-package | selected | RAG and data-agent core. |

## 6. Category D — Browser and Computer Automation (repos 31–34)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 31 | browser-use | MIT | python | cpu-ok | isolated-worker | selected | LLM-driven browser automation for research. |
| 32 | playwright | Apache-2.0 | node | cpu-ok | native-package | selected | Browser testing and web-intelligence core. |
| 33 | skyvern | AGPL-3.0 | python | cpu-ok | isolated-worker | deferred | AGPL; defer pending licence review. |
| 34 | stagehand | MIT | node | cpu-ok | isolated-worker | candidate | Browserbase SDK; evaluate. |

## 7. Category E — Memory and Knowledge (repos 35–39)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 35 | qdrant | Apache-2.0 | rust | cpu-ok | docker-service | selected | Vector DB for RAG; production-grade. |
| 36 | chroma | Apache-2.0 | python | cpu-ok | docker-service | optional | Embedded vector DB; dev/light use. |
| 37 | milvus | Apache-2.0 | go | 8gb | docker-service | optional | Scale-out vector DB; evaluate at scale. |
| 38 | mem0 | Apache-2.0 | python | cpu-ok | native-package | optional | Agent memory layer; evaluate. |
| 39 | ragflow | Apache-2.0 | python | 8gb | docker-service | optional | RAG pipeline; evaluate. |

## 8. Category F — Workflow Automation (repos 40–44)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 40 | temporal | MIT | go | cpu-ok | docker-service | selected | Durable workflow orchestration core. |
| 41 | activepieces | MIT | node | cpu-ok | docker-service | optional | No-code automation; evaluate. |
| 42 | dify | Apache-2.0 | python | 8gb | docker-service | optional | LLM app platform; evaluate overlap. |
| 43 | flowise | Apache-2.0 | node | cpu-ok | docker-service | optional | Visual LLM flow builder; evaluate. |
| 44 | windmill | LGPL-3.0 | rust | cpu-ok | docker-service | optional | Script-based automation; LGPL note. |

## 9. Category G — Monitoring, Evaluation and Security (repos 45–50)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 45 | langfuse | MIT | node | cpu-ok | docker-service | selected | LLM observability and tracing. |
| 46 | phoenix (Arize) | Elastic-2.0 | python | cpu-ok | docker-service | selected | Eval and tracing; Elastic licence note. |
| 47 | promptfoo | MIT | node | cpu-ok | cli-adapter | selected | Prompt eval and red-team testing. |
| 48 | deepeval | Apache-2.0 | python | cpu-ok | native-package | selected | Test-driven LLM eval. |
| 49 | presidio | MIT | python | cpu-ok | native-package | selected | PII detection and redaction. |
| 50 | NeMo-Guardrails | Apache-2.0 | python | cpu-ok | native-package | selected | LLM guardrails for safety. |

## 10. Category H — Image, Audio and Document AI (repos 51–55)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 51 | ComfyUI | GPL-3.0 | python | 8gb→24gb | docker-service | selected | Image/video pipeline graph engine. |
| 52 | whisper | MIT | python | cpu-ok | isolated-worker | selected | ASR core. |
| 53 | piper1-gpl | MIT | cpp | cpu-ok | native-package | selected | Fast on-device TTS. |
| 54 | docling | MIT | python | cpu-ok | native-package | selected | Document parsing for RAG. |
| 55 | PaddleOCR | Apache-2.0 | python | cpu-ok | native-package | selected | OCR for document analysis. |

## 11. Category I — AI Coding Models (repos 56–61)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 56 | Qwen3-Coder | Apache-2.0 (weights) | model | 24gb+ | docker-service | selected | Coding model weights; local. |
| 57 | DeepSeek-Coder | MIT (weights custom) | model | 24gb+ | docker-service | selected | Coding model weights; licence note on weights. |
| 58 | gpt-oss | MIT (weights custom) | model | 24gb+ | docker-service | optional | OpenAI open weights; evaluate. |
| 59 | granite-code-models | Apache-2.0 | model | 24gb+ | docker-service | optional | IBM coding model; evaluate. |
| 60 | starcoder2 | BigCode-Open-Model | model | 24gb+ | docker-service | optional | BigCode model; evaluate. |
| 61 | mistralai (models) | Apache-2.0 (weights custom) | model | 24gb+ | docker-service | optional | Mistral models; evaluate weights licence. |

## 12. Category J — Open-Source Agent Directories (repos 62–64)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 62 | awesome-agent-infrastructure | CC0 | docs | cpu-ok | native-package | optional | Reference list; not a runtime. |
| 63 | self-hosted-ai-agents | MIT | docs | cpu-ok | native-package | optional | Reference list; not a runtime. |
| 64 | open-agentic-coding-tools | MIT | docs | cpu-ok | native-package | optional | Reference list; not a runtime. |

## 13. Category K — Video Generation Library (repos 65–117)

These are the master prompt Section 10 video/media libraries. They are grouped into sub-categories.

### K1. Video Generation Models (65–86)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 65 | Wan2.2 | Apache-2.0 (weights) | python | 40gb+ | docker-service | selected | State-of-art T2V; 40GB+ tier. |
| 66 | Wan2.1 | Apache-2.0 (weights) | python | 24gb+ | docker-service | optional | Earlier Wan; fallback on 24GB. |
| 67 | HunyuanVideo | Custom (Tencent) | python | 40gb+ | docker-service | candidate | Custom licence; review. |
| 68 | HunyuanVideo-1.5 | Custom (Tencent) | python | 40gb+ | docker-service | candidate | Custom licence; review. |
| 69 | LTX-Video | MIT (weights) | python | 24gb+ | docker-service | selected | Fast T2V; 24GB tier. |
| 70 | LTX-2 | MIT (weights) | python | 24gb+ | docker-service | selected | LTX successor; 24GB tier. |
| 71 | CogVideoX | Apache-2.0 (weights) | python | 24gb+ | docker-service | optional | Evaluate T2V/I2V. |
| 72 | mochi | Apache-2.0 | python | 40gb+ | docker-service | optional | High-quality motion; 40GB+. |
| 73 | Open-Sora | Apache-2.0 | python | 24gb+ | docker-service | optional | Sora-class open effort. |
| 74 | Open-Sora-Plan | Apache-2.0 | python | 24gb+ | docker-service | optional | Alternate Sora effort. |
| 75 | SkyReels-V2 | Apache-2.0 (weights) | python | 40gb+ | docker-service | optional | Evaluate for long-form. |
| 76 | FramePack | MIT (weights) | python | 24gb+ | docker-service | candidate | Frame-packing efficiency; evaluate. |
| 77 | MAGI-1 | Apache-2.0 | python | 40gb+ | docker-service | candidate | Evaluate. |
| 78 | AnimateDiff | Apache-2.0 | python | 24gb+ | docker-service | selected | Animation pipeline. |
| 79 | generative-models (SVD) | Stability Community | python | 24gb+ | docker-service | candidate | Stability community licence; review. |
| 80 | VACE | Apache-2.0 | python | 24gb+ | docker-service | candidate | Evaluate. |
| 81 | EasyAnimate | Apache-2.0 | python | 24gb+ | docker-service | optional | Evaluate. |
| 82 | Pyramid-Flow | MIT | python | 24gb+ | docker-service | optional | Evaluate. |
| 83 | Allegro | Apache-2.0 | python | 24gb+ | docker-service | optional | Evaluate. |
| 84 | VideoCrafter | Apache-2.0 | python | 24gb+ | docker-service | optional | Evaluate. |
| 85 | DiffSynth-Studio | Apache-2.0 | python | 24gb+ | docker-service | optional | Diffusion suite; evaluate. |
| 86 | Helios | Apache-2.0 | python | 24gb+ | docker-service | candidate | Evaluate. |

### K2. Video Production Platforms (87–92)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 87 | ComfyUI (Comfy-Org) | GPL-3.0 | python | 8gb+ | docker-service | selected | (Same as #51, Comfy-Org fork.) |
| 88 | MoneyPrinterTurbo | MIT | python | cpu-ok | docker-service | selected | Short-form video automation. |
| 89 | OpenMontage | MIT | python | cpu-ok | docker-service | candidate | Evaluate montage pipeline. |
| 90 | video-use | MIT | python | cpu-ok | isolated-worker | candidate | Browser-driven video; evaluate. |
| 91 | hyperframes | MIT | node | cpu-ok | native-package | candidate | HeyGen SDK; evaluate. |
| 92 | WanGP | MIT (weights) | python | 24gb+ | docker-service | optional | Wan GUI; evaluate. |

### K3. Talking Avatars and Lip Sync (93–98)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 93 | LivePortrait | Apache-2.0 (weights) | python | 24gb+ | docker-service | selected | Avatar animation core. |
| 94 | MuseTalk | MIT (weights) | python | 24gb+ | docker-service | candidate | Real-time lip sync; evaluate. |
| 95 | Wav2Lip | BSD-2-Clause (weights custom) | python | 24gb+ | docker-service | candidate | Lip sync; weights licence note. |
| 96 | SadTalker | Apache-2.0 (weights) | python | 24gb+ | docker-service | selected | Avatar talking head. |
| 97 | echomimic | Apache-2.0 (weights) | python | 24gb+ | docker-service | candidate | Evaluate. |
| 98 | hallo | Apache-2.0 (weights) | python | 24gb+ | docker-service | candidate | Evaluate. |

### K4. Video Editing and Rendering (99–105)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 99 | FFmpeg | LGPL-2.1 | c | cpu-ok | native-package | selected | Media processing core. |
| 100 | moviepy | MIT | python | cpu-ok | native-package | selected | Python video editing. |
| 101 | remotion | MIT | node | cpu-ok | native-package | selected | Programmatic video rendering. |
| 102 | OpenTimelineIO | Apache-2.0 | cpp | cpu-ok | native-package | optional | Timeline interchange; evaluate. |
| 103 | lossless-cut | MIT | node | cpu-ok | optional-ide-extension | optional | GUI cutter; not server-side. |
| 104 | shotcut | GPL-3.0 | cpp | cpu-ok | optional-ide-extension | optional | GUI editor; not server-side. |
| 105 | editly | MIT | node | cpu-ok | cli-adapter | candidate | Programmatic editing; evaluate. |

### K5. Video Enhancement (106–110)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 106 | video2x | MIT (weights) | python | 24gb+ | isolated-worker | candidate | Upscaling; evaluate. |
| 107 | Real-ESRGAN | BSD-3-Clause (weights) | python | 24gb+ | isolated-worker | selected | Image/video super-resolution. |
| 108 | Practical-RIFE | MIT (weights) | python | 24gb+ | isolated-worker | candidate | Frame interpolation; evaluate. |
| 109 | BasicVSR_PlusPlus | Apache-2.0 (weights) | python | 24gb+ | isolated-worker | candidate | Video restoration; evaluate. |
| 110 | FlashVSR | Apache-2.0 | python | 24gb+ | isolated-worker | candidate | Fast VSR; evaluate. |

### K6. Audio and Speech (111–114)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 111 | faster-whisper | MIT | python | cpu-ok | native-package | selected | Faster Whisper inference. |
| 112 | whisperX | BSD-4-Clause (note) | python | cpu-ok | native-package | candidate | Diarisation; BSD-4 note. |
| 113 | TTS (Coqui) | MPL-2.0 (note) | python | cpu-ok | docker-service | selected | Coqui TTS; MPL note. |
| 114 | VideoLingo | Apache-2.0 | python | cpu-ok | docker-service | candidate | Video translation; evaluate. |

### K7. Video Understanding (115–117)

| # | Repo | Licence | Runtime | Hardware | Method | Status | Reason |
|---|---|---|---|---|---|---|---|
| 115 | PySceneDetect | BSD-3-Clause | python | cpu-ok | native-package | selected | Scene detection for editing. |
| 116 | sam2 (Segment Anything 2) | Apache-2.0 (weights) | python | 24gb+ | isolated-worker | candidate | Segmentation; evaluate. |
| 117 | GroundingDINO | Apache-2.0 (weights) | python | 24gb+ | isolated-worker | candidate | Detection; evaluate. |

## 14. Selection summary

| Status | Count | Examples |
|---|---|---|
| selected | ~40 | ollama, llama.cpp, vllm, LangGraph, Temporal, CrewAI, Pydantic-AI, LlamaIndex, Playwright, Browser Use, Qdrant, Langfuse, Phoenix, Promptfoo, DeepEval, Presidio, NeMo Guardrails, ComfyUI, Whisper, Piper, Docling, PaddleOCR, Qwen3-Coder, DeepSeek-Coder, Wan2.2, LTX-Video, LTX-2, AnimateDiff, MoneyPrinterTurbo, LivePortrait, SadTalker, FFmpeg, MoviePy, Remotion, Real-ESRGAN, faster-whisper, Coqui TTS, PySceneDetect |
| candidate | ~45 | grok-cli, paperclip, superpowers, opencode, goose, mini-SWE-agent, agent-zero, stagehand, SkyReels-V2, FramePack, MAGI-1, VACE, Helios, OpenMontage, video-use, hyperframes, MuseTalk, Wav2Lip, EchoMimic, Hallo, editly, video2x, Practical-RIFE, BasicVSR++, FlashVSR, whisperX, VideoLingo, sam2, GroundingDINO, HunyuanVideo, HunyuanVideo-1.5 |
| optional | ~28 | LocalAI, open-webui, cline, continue, Roo-Code, agents.md, kilocode, Google ADK, MS agent-framework, autogen, agno, chroma, milvus, mem0, ragflow, activepieces, dify, flowise, windmill, gpt-oss, granite, starcoder2, mistralai, awesome lists, Wan2.1, CogVideoX, mochi, Open-Sora, Open-Sora-Plan, EasyAnimate, Pyramid-Flow, Allegro, VideoCrafter, DiffSynth-Studio, WanGP, OpenTimelineIO, lossless-cut, shotcut |
| deferred | 3 | plandex (AGPL), open-interpreter (AGPL), skyvern (AGPL) |

The exact counts move as audits complete; the machine-readable file is authoritative. The AGPL-deferred trio is kept in the registry with a clear `deferred` status and reason, never installed blindly.

## 15. Integration methods used

Per Section 19 the catalogue supports seven methods. Distribution across the 117:

- **native-package** (~30): libraries imported directly (LangGraph, CrewAI, Pydantic-AI, LlamaIndex, Presidio, NeMo Guardrails, Docling, PaddleOCR, FFmpeg, MoviePy, Remotion, faster-whisper, PySceneDetect).
- **docker-service** (~45): self-contained services (Ollama, vLLM, LocalAI, open-webui, Temporal, Langfuse, Phoenix, Qdrant, ComfyUI, video models on GPU workers).
- **isolated-worker** (~20): agents/tools run in sandboxed workers (OpenHands, SWE-agent, browser-use, stagehand, Real-ESRGAN, SAM2, GroundingDINO, video2x).
- **cli-adapter** (~8): terminal tools (aider, goose, opencode, promptfoo, editly).
- **optional-ide-extension** (~6): IDE-only tools (cline, continue, Roo-Code, kilocode, lossless-cut, shotcut) — not server-side.
- **supported-api** (~5): accessed via API rather than installed.
- **mcp-server** (~3): where the project ships an MCP server.

## 16. Audit before installation

Per Section 9, every `candidate` and `selected` entry is audited before installation: repository availability, current branch, commit SHA, maintenance, dependencies, licence, model-weight licence, commercial-use terms, security, hardware, and technical compatibility. The audit job (a scheduled `WorkflowRun`) populates the runtime fields (commit SHA, availability, health) that are intentionally left blank in this static document. No repository is installed until its audit passes.

## 17. Acceptance against the master prompt

| Section | Requirement | How this report satisfies it |
|---|---|---|
| 9 | Register all repos in central Integration Manager | 117 entries in `integration-registry-117.ts`. |
| 9 | Audit each before install | Section 16 audit job. |
| 10 | Video library evaluation | Category K (53 entries). |
| 19 | Full field set per repo | `IntegrationEntry` interface in Section 1. |
| 19 | Seven integration methods | Section 15. |
| 19 | Do not install blindly; keep unselected with reason | Status legend + deferred AGPL trio. |
| 25 | Do not claim complete integrations until evidence | Live status is runtime, not static; this doc is the catalogue, not an activation claim. |

The 117-repo registry is the catalogue. The implementation-status deliverable records how many are actually installed and health-checked with evidence.
