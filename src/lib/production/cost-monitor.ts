import { db } from "@/lib/db";
import { isExternalAiAllowed } from "@/lib/agentos/payment-guard";
import { localMediaBinaries } from "@/lib/local-audio";
import { localBackends } from "@/lib/local-web-search";
import { isPostizConfigured } from "@/lib/postiz-adapter";

export type CostCategory =
  | "free_software"
  | "free_api_quota"
  | "local_compute"
  | "infrastructure_cost"
  | "optional_paid_provider"
  | "blocked_by_budget_policy";

export interface ProviderCostEntry {
  id: string;
  name: string;
  category: CostCategory;
  status: "active" | "available" | "not_configured" | "blocked";
  costPerRunUsd: number;
  limitNote: string;
}

export async function getGrowthCostAndProviderReport() {
  const bins = localMediaBinaries();
  const backends = localBackends();
  const paidAllowed = isExternalAiAllowed();

  const [assetCount, jobCount, analyticsCount] = await Promise.all([
    db.productionMediaAsset.count().catch(() => 0),
    db.productionJob.count().catch(() => 0),
    db.platformAnalyticsRecord.count().catch(() => 0),
  ]);

  const entries: ProviderCostEntry[] = [
    {
      id: "ffmpeg-local",
      name: "FFmpeg / FFprobe Local Video Engine",
      category: "free_software",
      status: bins.ffmpeg && bins.ffprobe ? "active" : "not_configured",
      costPerRunUsd: 0,
      limitNote: "Open-source local CPU/RAM/disk bound; zero SaaS fee.",
    },
    {
      id: "speech-local",
      name: bins.piper ? "Piper Local Bengali TTS" : "Built-in Formant / eSpeak Speech",
      category: "local_compute",
      status: "active",
      costPerRunUsd: 0,
      limitNote: bins.piper ? "Local Piper voice model" : "Local CPU synthesis; install Piper BN model for neural voice.",
    },
    {
      id: "ollama-local",
      name: "Ollama Local LLM",
      category: "local_compute",
      status: process.env.OLLAMA_BASE_URL ? "available" : "not_configured",
      costPerRunUsd: 0,
      limitNote: "Runs on local VPS/host RAM/CPU/GPU; $0 per token.",
    },
    {
      id: "free-tier-ai-chain",
      name: "Groq / Gemini / OpenRouter :free",
      category: "free_api_quota",
      status: process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY || process.env.OPENROUTER_API_KEY ? "available" : "not_configured",
      costPerRunUsd: 0,
      limitNote: "Official free API quota only; rate/RPM caps apply.",
    },
    {
      id: "searxng-rss",
      name: "Public RSS / SearXNG / Native Extractor",
      category: "free_software",
      status: backends.searxng ? "available" : "active",
      costPerRunUsd: 0,
      limitNote: "Public feeds & in-house SSRF-safe extractor; respects timeouts & limits.",
    },
    {
      id: "postiz-social",
      name: "Postiz Self-Hosted / Official Social APIs",
      category: "free_software",
      status: isPostizConfigured() ? "active" : "not_configured",
      costPerRunUsd: 0,
      limitNote: "Official Meta/YouTube/TikTok APIs or self-hosted Postiz.",
    },
    {
      id: "vps-infra",
      name: "Host VPS Storage, Bandwidth & Backups",
      category: "infrastructure_cost",
      status: "active",
      costPerRunUsd: 0,
      limitNote: "Server hosting, MySQL storage, media disk, domain, and backups still carry real infrastructure cost.",
    },
    {
      id: "paid-ai-video",
      name: "Sora / Veo / Runway / Kling / HeyGen / ElevenLabs",
      category: paidAllowed ? "optional_paid_provider" : "blocked_by_budget_policy",
      status: paidAllowed ? "available" : "blocked",
      costPerRunUsd: 0,
      limitNote: paidAllowed
        ? "Owner explicitly unlocked paid gate."
        : "Blocked by Free-First Budget Policy (ALO_PAID_AI_API_ALLOWED + ALO_OWNER_APPROVED_PAID_AI_API are disabled).",
    },
  ];

  return {
    checkedAt: new Date().toISOString(),
    paidProvidersEnabled: paidAllowed,
    totalMediaAssets: assetCount,
    totalProductionJobs: jobCount,
    totalAnalyticsSnapshots: analyticsCount,
    entries,
  };
}
