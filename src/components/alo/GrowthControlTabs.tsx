"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity, Flame, Sparkles, Video, Globe, Share2, Workflow, DollarSign,
  RefreshCw, Play, CheckCircle2, AlertTriangle, Lock, ArrowRight,
} from "lucide-react";

interface GrowthControlTabsProps {
  selectedProjectId: string;
  selectedProjectTitle?: string;
  onProjectCreated?: (projectId: string) => Promise<void> | void;
}

export default function GrowthControlTabs({
  selectedProjectId,
  selectedProjectTitle,
  onProjectCreated,
}: GrowthControlTabsProps) {
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState("");
  const [controlData, setControlData] = useState<any>(null);
  const [trendData, setTrendData] = useState<any>(null);
  const [discoverResult, setDiscoverResult] = useState<any>(null);
  const [customFeedUrl, setCustomFeedUrl] = useState("");
  const [newCat, setNewCat] = useState("");

  const [bundle, setBundle] = useState<any>(null);

  const [videoScript, setVideoScript] = useState("");
  const [videoAspect, setVideoAspect] = useState<"9:16" | "1:1" | "4:5" | "16:9">("9:16");
  const [videoLang, setVideoLang] = useState<"bn" | "en">("bn");
  const [renderResult, setRenderResult] = useState<any>(null);

  const [seoAuditUrl, setSeoAuditUrl] = useState("https://learn.alolabs.net");
  const [seoAuditResult, setSeoAuditResult] = useState<any>(null);

  const [workflowTopic, setWorkflowTopic] = useState("");
  const [workflowResult, setWorkflowResult] = useState<any>(null);
  const [searchOppQuery, setSearchOppQuery] = useState("");

  const [jobSearch, setJobSearch] = useState("");
  const [jobStatus, setJobStatus] = useState("all");
  const [jobDays, setJobDays] = useState("30");
  const [strategyTopic, setStrategyTopic] = useState("");
  const [strategyResult, setStrategyResult] = useState<any>(null);
  const [audienceIntel, setAudienceIntel] = useState<any>(null);
  const [hookOpt, setHookOpt] = useState<any>(null);
  const [communityPack, setCommunityPack] = useState<any>(null);
  const [subtitleMode, setSubtitleMode] = useState<"bn" | "en" | "bilingual">("bilingual");
  const [platformSeo, setPlatformSeo] = useState<any>(null);

  const loadAll = useCallback(async () => {
    const qs = new URLSearchParams();
    if (jobSearch.trim()) qs.set("search", jobSearch.trim());
    if (jobStatus !== "all") qs.set("status", jobStatus);
    if (jobDays !== "all") qs.set("days", jobDays);
    const [gRes, tRes] = await Promise.all([
      fetch(`/api/production/growth-control?${qs.toString()}`),
      fetch("/api/production/trends"),
    ]);
    if (gRes.ok) setControlData(await gRes.json());
    if (tRes.ok) setTrendData(await tRes.json());
  }, [jobSearch, jobStatus, jobDays]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function runBusy(fn: () => Promise<void>) {
    setLoading(true);
    setBanner("");
    try {
      await fn();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setLoading(false);
    }
  }

  async function discoverTrends() {
    await runBusy(async () => {
      const res = await fetch("/api/production/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discover",
          region: "BD",
          customFeedUrls: customFeedUrl.trim() ? [customFeedUrl.trim()] : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Trend discovery failed");
      setDiscoverResult(data);
      await loadAll();
      setBanner(`Checked ${data.sources?.length ?? 0} sources; discovered ${data.reports?.length ?? 0} scored topic candidates.`);
    });
  }

  async function generateStrategy() {
    const topic = strategyTopic.trim() || selectedProjectTitle || "UK Student Visa Maintenance Guide 2026";
    await runBusy(async () => {
      const res = await fetch("/api/production/growth-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_strategy",
          topic,
          projectId: selectedProjectId || undefined,
          language: videoLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Strategy generation failed");
      setStrategyResult(data.strategy);
      if (data.strategy?.projectId) await onProjectCreated?.(data.strategy.projectId);
      await loadAll();
      setBanner(`AI Strategy generated & persisted (Job ${data.strategy?.jobId}, Research links: ${data.strategy?.researchReferences?.length ?? 0}).`);
    });
  }

  async function cancelJob(jobId: string) {
    await runBusy(async () => {
      const res = await fetch("/api/production/growth-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_job", jobId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cancel job failed");
      await loadAll();
      setBanner(`Job ${jobId} cancelled.`);
    });
  }

  async function exportReport() {
    await runBusy(async () => {
      const res = await fetch("/api/production/growth-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "export_report" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Export failed");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `alo-growth-report-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBanner("Exported Growth Control JSON report.");
    });
  }

  async function runAudienceIntelligence() {
    await runBusy(async () => {
      const res = await fetch("/api/production/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "audience_intelligence" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Audience intelligence failed");
      setAudienceIntel(data);
      setBanner(`Collected ${data.insights?.length ?? 0} non-PII parent & early-learning audience insights.`);
    });
  }

  async function runHookOptimization() {
    if (!selectedProjectId) return;
    await runBusy(async () => {
      const res = await fetch("/api/production/content-factory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "optimize_hooks", projectId: selectedProjectId, language: videoLang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Hook optimization failed");
      setHookOpt(data.optimization);
      setBanner(`Generated ${data.optimization?.openingHooks?.length ?? 0} safe hooks + storyboard (${data.optimization?.storyboardId}).`);
    });
  }

  async function runCommunityPack() {
    await runBusy(async () => {
      const res = await fetch("/api/production/content-factory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "parent_community",
          topic: selectedProjectTitle || strategyTopic.trim() || "Home Early Learning",
          projectId: selectedProjectId || undefined,
          language: videoLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Community pack failed");
      setCommunityPack(data.communityPack);
      setBanner("Generated ethical parent discussion & weekly learning challenge pack.");
    });
  }

  async function runMultiPlatformRepurpose() {
    if (!selectedProjectId) return;
    await runBusy(async () => {
      const res = await fetch("/api/production/video-factory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "repurpose_multi_platform",
          projectId: selectedProjectId,
          title: selectedProjectTitle || "ALO Learning Journey Lesson",
          scriptText: videoScript.trim() || `${selectedProjectTitle || "ALO Learning Journey"} — Parent Guide`,
          language: videoLang,
          subtitleMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Multi-platform repurpose failed");
      setRenderResult(data.renders?.vertical9x16);
      await loadAll();
      setBanner(`Repurposed 9:16 + 16:9 MP4s with ${subtitleMode} subtitles & SHA-256 checksums.`);
    });
  }

  async function runPlatformSeoScores() {
    await runBusy(async () => {
      const res = await fetch("/api/production/growth-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "platform_seo_scores",
          title: selectedProjectTitle || "Early Learning Home Routine for Parents",
          description: videoScript.trim() || "Practical parent-guided Bengali and English early learning activity for families at home.",
          primaryKeyword: "Early Learning",
          secondaryKeywords: ["Parenting", "Bengali", "Home Activity"],
          hasChaptersOrClips: true,
          hasCaptions: true,
          hasTranscript: true,
          hasThumbnail: true,
          hasEducationalSummary: true,
          claimsVerified: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Platform SEO score failed");
      setPlatformSeo(data.platformSeo);
      setBanner("Evaluated separate YouTube, TikTok, and Facebook SEO readiness scores.");
    });
  }

  async function addCategory() {
    if (!newCat.trim() || !trendData?.categories) return;
    await runBusy(async () => {
      const next = [...trendData.categories, newCat.trim()];
      const res = await fetch("/api/production/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_categories", categories: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update categories");
      setTrendData((prev: any) => ({ ...prev, categories: data.categories }));
      setNewCat("");
    });
  }

  async function promoteOpportunity(opportunityId: string) {
    await runBusy(async () => {
      const res = await fetch("/api/production/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "promote", opportunityId, language: "bn", format: "short_15_30" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Promote failed");
      await loadAll();
      if (onProjectCreated && data.project?.id) await onProjectCreated(data.project.id);
      setBanner(`Promoted "${data.project?.title}" to Production Project (${data.project?.id}).`);
    });
  }

  async function generate15Formats() {
    if (!selectedProjectId) return;
    await runBusy(async () => {
      const res = await fetch("/api/production/content-factory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: selectedProjectId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Content factory failed");
      setBundle(data.bundle);
      if (data.bundle?.formats?.fb_reel_script && !videoScript) {
        setVideoScript(data.bundle.formats.bn_version || data.bundle.formats.fb_reel_script);
      }
      setBanner(`Generated 15 platform-adapted formats + ${data.bundle?.reelsVariations?.length ?? 0} Reels variations (${data.bundle?.provider}).`);
    });
  }

  async function renderLocalVideo() {
    if (!selectedProjectId) return;
    await runBusy(async () => {
      const res = await fetch("/api/production/video-factory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: selectedProjectId,
          title: selectedProjectTitle || "ALO Educational Short",
          scriptText: videoScript.trim() || `${selectedProjectTitle || "ALO Learning Journey"} — Verified Guidance`,
          language: videoLang,
          subtitleMode,
          aspect: videoAspect,
          durationPreset: "short_15_30",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Local video render failed");
      setRenderResult(data.render);
      await loadAll();
      if (onProjectCreated) await onProjectCreated(selectedProjectId);
      setBanner(`Rendered ${videoAspect} MP4 (${data.render.quality.width}x${data.render.quality.height}, ${data.render.quality.durationSec}s) + SRT/VTT + thumbnail.`);
    });
  }

  async function runTechnicalSeoAudit() {
    await runBusy(async () => {
      const res = await fetch("/api/production/growth-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "technical_seo_audit", url: seoAuditUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Technical SEO audit failed");
      setSeoAuditResult(data.audit);
      setBanner(`Audited ${data.audit?.url}: HTTP ${data.audit?.httpStatus} (${data.audit?.issues?.length ?? 0} issues found).`);
    });
  }

  async function executeWorkflow(action: "run_trend_to_video" | "run_repurpose" | "run_search_opportunity") {
    await runBusy(async () => {
      const payload =
        action === "run_trend_to_video"
          ? { action, topic: workflowTopic.trim() || undefined, language: "bn", aspect: "9:16", platform: "facebook" }
          : action === "run_repurpose"
          ? { action, sourceProjectId: selectedProjectId, aspect: "9:16" }
          : { action, query: searchOppQuery.trim() };

      const res = await fetch("/api/production/growth-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Workflow failed");
      setWorkflowResult(data.milestone);
      await loadAll();
      if (onProjectCreated && data.milestone?.projectId) await onProjectCreated(data.milestone.projectId);
      setBanner(`Workflow completed: ${data.milestone?.publishingMessage}`);
    });
  }

  const m = controlData?.summary?.metrics;

  return (
    <Card className="border-amber-500/30">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Activity className="h-5 w-5 text-amber-500" />
              Unified Free-First Growth Command Center
            </CardTitle>
            <CardDescription>
              Trend Research → 15-Format Content Factory → Local FFmpeg Video Studio → SEO Intelligence → Official Social Matrix → Cost Monitor
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Sync Control Center
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {banner && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-100">
            {banner}
          </div>
        )}

        <Tabs defaultValue="command" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="command"><Activity className="h-3.5 w-3.5 mr-1" />Growth Command</TabsTrigger>
            <TabsTrigger value="trends"><Flame className="h-3.5 w-3.5 mr-1" />Trend Research</TabsTrigger>
            <TabsTrigger value="factory"><Sparkles className="h-3.5 w-3.5 mr-1" />Content Factory (15)</TabsTrigger>
            <TabsTrigger value="videostudio"><Video className="h-3.5 w-3.5 mr-1" />Local Video Studio</TabsTrigger>
            <TabsTrigger value="seointel"><Globe className="h-3.5 w-3.5 mr-1" />SEO Intelligence</TabsTrigger>
            <TabsTrigger value="socialmatrix"><Share2 className="h-3.5 w-3.5 mr-1" />Social Matrix (9)</TabsTrigger>
            <TabsTrigger value="workflows"><Workflow className="h-3.5 w-3.5 mr-1" />Workflows</TabsTrigger>
            <TabsTrigger value="costs"><DollarSign className="h-3.5 w-3.5 mr-1" />Cost &amp; Providers</TabsTrigger>
          </TabsList>

          {/* 1. GROWTH COMMAND CENTER */}
          <TabsContent value="command" className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: "Researched Today", value: m?.researchedToday ?? 0 },
                { label: "High-Potential Review", value: m?.highPotentialPending ?? 0 },
                { label: "Scripts Generated", value: m?.scriptsGenerated ?? 0 },
                { label: "Videos Rendered", value: m?.videosRendered ?? 0 },
                { label: "Awaiting Approval", value: m?.awaitingApproval ?? 0 },
                { label: "Scheduled / Published", value: m?.scheduledOrPublished ?? 0 },
                { label: "Failed / Retry Jobs", value: m?.failedPublishingJobs ?? 0 },
                { label: "FB Reels Views", value: m?.facebookReelsViews ?? 0 },
                { label: "FB Reels Reach", value: m?.facebookReelsReach ?? 0 },
                { label: "YouTube Views", value: m?.youtubeViews ?? 0 },
                { label: "Avg SEO Score", value: `${m?.avgSeoScore ?? 0}/100` },
                { label: "Analytics Snapshots", value: m?.analyticsSnapshotsCount ?? 0 },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground">{stat.label}</p>
                  <p className="text-xl font-bold mt-0.5">{stat.value}</p>
                </div>
              ))}
            </div>
            {controlData?.summary && (
              <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    Source: {controlData.summary.dataSource} · Collected: {new Date(controlData.summary.collectedAt).toLocaleString()}
                  </p>
                  <Button size="sm" variant="outline" onClick={exportReport} disabled={loading}>
                    Export Report (JSON)
                  </Button>
                </div>
                <p className="text-muted-foreground">{controlData.summary.honestyNote}</p>
              </div>
            )}

            <div className="rounded-lg border p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-8 max-w-xs" placeholder="Filter run ID, job type, error..." value={jobSearch} onChange={(e) => setJobSearch(e.target.value)} />
                <select className="h-8 rounded-md border bg-background px-2" value={jobStatus} onChange={(e) => setJobStatus(e.target.value)}>
                  <option value="all">All statuses</option>
                  <option value="queued">Queued</option>
                  <option value="running">Running</option>
                  <option value="completed">Completed</option>
                  <option value="retry_pending">Retry pending</option>
                  <option value="failed">Failed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <select className="h-8 rounded-md border bg-background px-2" value={jobDays} onChange={(e) => setJobDays(e.target.value)}>
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="all">All time</option>
                </select>
                <Button size="sm" variant="outline" onClick={() => void loadAll()} disabled={loading}>Apply</Button>
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {(controlData?.recentJobs ?? []).map((job: any) => (
                  <div key={job.id} className="flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold">{job.id.slice(0, 12)}</span> · <span>{job.jobType}</span> ·{" "}
                      <Badge variant={job.status === "completed" ? "default" : job.status === "failed" ? "destructive" : "secondary"}>{job.status}</Badge>
                      {job.errorDetail && <p className="text-amber-600 dark:text-amber-400 truncate max-w-xl">{job.errorDetail}</p>}
                    </div>
                    {(job.status === "queued" || job.status === "running" || job.status === "retry_pending") && (
                      <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => cancelJob(job.id)} disabled={loading}>
                        Cancel
                      </Button>
                    )}
                  </div>
                ))}
                {(controlData?.recentJobs ?? []).length === 0 && (
                  <p className="text-muted-foreground">No production jobs match the current filter.</p>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border p-3 space-y-2 text-xs">
                <p className="font-semibold">Publishing Calendar ({controlData?.calendar?.timeZone || "Asia/Dhaka"})</p>
                <p className="text-muted-foreground">{controlData?.calendar?.suggestedScheduleNote}</p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {(controlData?.calendar?.entries ?? []).slice(0, 8).map((entry: any) => (
                    <div key={entry.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                      <span className="truncate">{entry.localDate} · {entry.platform.toUpperCase()} · {entry.projectTitle}</span>
                      <Badge variant="outline">{entry.status}</Badge>
                    </div>
                  ))}
                  {(controlData?.calendar?.entries ?? []).length === 0 && (
                    <p className="text-muted-foreground">No scheduled items in the upcoming 14-day window.</p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border p-3 space-y-2 text-xs">
                <p className="font-semibold">Audience Retention Intelligence ({controlData?.retentionIntelligence?.dataAvailability || "NOT_AVAILABLE"})</p>
                <p className="text-muted-foreground">{controlData?.retentionIntelligence?.openingDropOffDiagnostic}</p>
                <div className="grid grid-cols-3 gap-2">
                  {(controlData?.retentionIntelligence?.platformSummary ?? []).map((ps: any) => (
                    <div key={ps.platform} className="rounded border p-2">
                      <p className="font-semibold uppercase">{ps.platform}</p>
                      <p className="text-[11px] text-muted-foreground">Views: {String(ps.views)}</p>
                      <p className="text-[11px] text-muted-foreground">Retention: {String(ps.retentionPct)}{typeof ps.retentionPct === "number" ? "%" : ""}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </TabsContent>

          {/* 2. REAL-TIME TREND RESEARCH */}
          <TabsContent value="trends" className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Input
                className="max-w-md"
                placeholder="Optional public RSS/Atom URL (e.g. https://www.gov.uk/student-visa.atom)"
                value={customFeedUrl}
                onChange={(e) => setCustomFeedUrl(e.target.value)}
              />
              <Button onClick={discoverTrends} disabled={loading}>
                <Flame className="h-3.5 w-3.5 mr-1.5" /> Run Live Trend Research
              </Button>
              <Button variant="outline" onClick={runAudienceIntelligence} disabled={loading}>
                Discover Parent &amp; Early-Learning Audience
              </Button>
            </div>

            {audienceIntel?.insights && (
              <div className="rounded-lg border border-sky-500/30 p-3 text-xs space-y-2">
                <p className="font-semibold">Audience Intelligence ({audienceIntel.privacyNote})</p>
                <div className="grid gap-2 md:grid-cols-2 max-h-56 overflow-y-auto">
                  {audienceIntel.insights.slice(0, 6).map((ins: any, idx: number) => (
                    <div key={idx} className="rounded border p-2 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold truncate">{ins.topic}</span>
                        <Badge variant="outline">{ins.confidence}</Badge>
                      </div>
                      <p className="text-muted-foreground">{ins.audienceSegment} · Relevance {ins.audienceRelevance}/100</p>
                      <p className="text-muted-foreground line-clamp-2">{ins.evidence}</p>
                      <p className="text-[11px] truncate">Source: {ins.sourceName} ({ins.sourceUrl})</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {discoverResult?.sources && (
              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                {discoverResult.sources.map((s: any) => (
                  <div key={s.id} className="rounded-lg border p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{s.name}</span>
                      <Badge variant={s.status === "accessible" || s.status === "connected" ? "default" : "secondary"}>
                        {s.status}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{s.quotaNote} · {s.itemsFound} items</p>
                    {s.error && <p className="text-amber-600 dark:text-amber-400">{s.error}</p>}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {(trendData?.categories ?? []).map((cat: string) => (
                <Badge key={cat} variant="outline" className="text-[11px]">{cat}</Badge>
              ))}
              <Input
                className="h-7 w-44 text-xs"
                placeholder="Add category..."
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
              />
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={addCategory} disabled={loading || !newCat.trim()}>
                Add
              </Button>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {(trendData?.opportunities ?? []).slice(0, 12).map((opp: any) => (
                <div key={opp.id} className="rounded-lg border p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{opp.topicTitle}</span>
                      <Badge variant="outline">{opp.score?.finalScore ?? 0}/100</Badge>
                      <Badge variant="secondary">{opp.score?.classification}</Badge>
                      <Badge variant={opp.officialSourceVerified ? "default" : "outline"}>
                        {opp.officialSourceVerified ? "Official Source" : "Needs Source Check"}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{opp.score?.reason}</p>
                    {opp.sourceLinks?.[0]?.url && (
                      <p className="text-muted-foreground truncate">Source: {opp.sourceLinks[0].url}</p>
                    )}
                  </div>
                  <Button size="sm" onClick={() => promoteOpportunity(opp.id)} disabled={loading}>
                    Promote to Project <ArrowRight className="h-3 w-3 ml-1" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* 3. TOPIC-TO-CONTENT FACTORY & AI STRATEGY */}
          <TabsContent value="factory" className="space-y-4">
            <div className="rounded-lg border p-3 space-y-2 text-xs">
              <p className="font-semibold">AI Strategy Engine (Anchored to Persisted Research)</p>
              <div className="flex flex-wrap gap-2">
                <Input
                  className="max-w-md"
                  placeholder="Campaign topic (defaults to active project)"
                  value={strategyTopic}
                  onChange={(e) => setStrategyTopic(e.target.value)}
                />
                <Button size="sm" variant="outline" onClick={generateStrategy} disabled={loading}>
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Generate AI Strategy & Personas
                </Button>
              </div>
              {strategyResult && (
                <div className="rounded bg-muted/40 p-2.5 space-y-1">
                  <p className="font-semibold">
                    Strategy Project {strategyResult.projectId} · Job {strategyResult.jobId} · Research refs: {strategyResult.researchReferences?.length ?? 0}
                  </p>
                  <p><strong>Pillars:</strong> {(strategyResult.contentPillars ?? []).join(" · ")}</p>
                  <p><strong>Keyword Clusters:</strong> {(strategyResult.keywordClusters ?? []).join(", ")}</p>
                  <p><strong>Schedule:</strong> {(strategyResult.publishingSchedule ?? []).join(" | ")}</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Active project: <span className="font-semibold text-foreground">{selectedProjectTitle || selectedProjectId || "Select a project above"}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={generate15Formats} disabled={loading || !selectedProjectId}>
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Generate 15 Formats + Reels Variations
                </Button>
                <Button variant="outline" onClick={runHookOptimization} disabled={loading || !selectedProjectId}>
                  Optimize Hooks &amp; Retention
                </Button>
                <Button variant="outline" onClick={runCommunityPack} disabled={loading}>
                  Parent Community Pack
                </Button>
              </div>
            </div>
            {hookOpt && (
              <div className="rounded-lg border border-indigo-500/30 p-3 text-xs space-y-2">
                <p className="font-semibold">Hook &amp; Retention Pack (Storyboard {hookOpt.storyboardId})</p>
                <p><strong>Opening Hooks:</strong> {(hookOpt.openingHooks ?? []).join(" | ")}</p>
                <p><strong>Parent CTA:</strong> {hookOpt.parentCta}</p>
              </div>
            )}
            {communityPack && (
              <div className="rounded-lg border border-emerald-500/30 p-3 text-xs space-y-1">
                <p className="font-semibold">Ethical Parent Community Pack — {communityPack.weeklyLearningChallenge?.title}</p>
                <p>{communityPack.familyActivitySuggestion}</p>
                <p className="text-muted-foreground">{communityPack.newsletterSubscriptionCta}</p>
              </div>
            )}
            {bundle && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Provider: {bundle.provider} ({bundle.model}) · Cost: ${bundle.estimatedCostUsd} · PII scrubbed: {bundle.piiRedactionCount} · Roles: {bundle.canonicalAgentsReferenced?.join(", ")}
                </p>
                <div className="grid gap-2 md:grid-cols-3">
                  {Object.entries(bundle.formats ?? {}).map(([k, v]) => (
                    <div key={k} className="rounded-lg border p-2.5 text-xs space-y-1">
                      <Badge variant="outline">{k}</Badge>
                      <p className="whitespace-pre-wrap text-muted-foreground line-clamp-6">{String(v)}</p>
                    </div>
                  ))}
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {(bundle.reelsVariations ?? []).map((rv: any) => (
                    <div key={rv.angle} className="rounded-lg border border-amber-500/30 p-3 text-xs space-y-1">
                      <Badge>{rv.angle}</Badge>
                      <p className="font-semibold">{rv.hook}</p>
                      <p className="text-muted-foreground">{rv.body}</p>
                      <p className="text-[11px]">CTA: {rv.cta}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* 4. LOCAL VIDEO STUDIO */}
          <TabsContent value="videostudio" className="space-y-4">
            <div className="grid gap-3 md:grid-cols-5">
              <select
                aria-label="Aspect ratio"
                className="h-9 rounded-md border bg-background px-2 text-xs"
                value={videoAspect}
                onChange={(e) => setVideoAspect(e.target.value as any)}
              >
                <option value="9:16">9:16 Vertical (Reels / Shorts)</option>
                <option value="1:1">1:1 Square Feed</option>
                <option value="4:5">4:5 Portrait Feed</option>
                <option value="16:9">16:9 Landscape YouTube</option>
              </select>
              <select
                aria-label="Voice language"
                className="h-9 rounded-md border bg-background px-2 text-xs"
                value={videoLang}
                onChange={(e) => setVideoLang(e.target.value as any)}
              >
                <option value="bn">Bengali (bn)</option>
                <option value="en">English (en)</option>
              </select>
              <select
                aria-label="Subtitle mode"
                className="h-9 rounded-md border bg-background px-2 text-xs"
                value={subtitleMode}
                onChange={(e) => setSubtitleMode(e.target.value as any)}
              >
                <option value="bilingual">Bilingual Subtitles (BN + EN)</option>
                <option value="bn">Bengali Subtitles</option>
                <option value="en">English Subtitles</option>
              </select>
              <Button onClick={renderLocalVideo} disabled={loading || !selectedProjectId}>
                <Play className="h-3.5 w-3.5 mr-1.5" /> Render Local FFmpeg
              </Button>
              <Button variant="outline" onClick={runMultiPlatformRepurpose} disabled={loading || !selectedProjectId}>
                Repurpose 9:16 + 16:9
              </Button>
            </div>
            <Textarea
              rows={3}
              placeholder="Enter Bengali or English narration script for local FFmpeg rendering..."
              value={videoScript}
              onChange={(e) => setVideoScript(e.target.value)}
            />
            {renderResult && (
              <div className="grid gap-4 md:grid-cols-2 rounded-lg border p-3 text-xs">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span className="font-semibold">Quality Check Passed ({renderResult.quality.width}x{renderResult.quality.height}, {renderResult.quality.durationSec}s)</span>
                  </div>
                  <p className="text-muted-foreground">Type: {renderResult.quality.assetHonestyLabel} · Voice: {renderResult.voiceEngine} · Subtitles: {renderResult.subtitleMode}</p>
                  <p className="text-muted-foreground">Files: {renderResult.videoRelPath} · {renderResult.srtRelPath} · {renderResult.vttRelPath}</p>
                  {renderResult.outputChecksum && <p className="text-[10px] font-mono text-muted-foreground truncate">SHA-256: {renderResult.outputChecksum}</p>}
                  <video
                    controls
                    className="w-full max-h-72 rounded border bg-black"
                    src={`/api/production/media/${encodeURIComponent(renderResult.versionId)}`}
                  />
                </div>
                <div className="space-y-2">
                  <p className="font-semibold">Generated Thumbnail Preview</p>
                  <img
                    alt="Rendered video thumbnail"
                    className="max-h-72 rounded border object-contain"
                    src={`/api/production/media/${encodeURIComponent(renderResult.thumbnailId)}`}
                  />
                </div>
              </div>
            )}
          </TabsContent>

          {/* 5. SEO INTELLIGENCE */}
          <TabsContent value="seointel" className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Input className="max-w-md" value={seoAuditUrl} onChange={(e) => setSeoAuditUrl(e.target.value)} placeholder="https://learn.alolabs.net" />
              <Button onClick={runTechnicalSeoAudit} disabled={loading}>Run Technical SEO Crawl</Button>
              <Button variant="outline" onClick={runPlatformSeoScores} disabled={loading}>Evaluate YouTube / TikTok / Facebook SEO</Button>
            </div>
            {platformSeo && (
              <div className="grid gap-2 md:grid-cols-3 text-xs">
                {(["youtube", "tiktok", "facebook"] as const).map((plat) => (
                  <div key={plat} className="rounded-lg border p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold uppercase">{plat} SEO</span>
                      <Badge>{platformSeo[plat]?.score ?? 0}/100 ({platformSeo[plat]?.metricType})</Badge>
                    </div>
                    <p className="text-muted-foreground">{platformSeo[plat]?.retentionGuidance || platformSeo[plat]?.seriesStrategy}</p>
                  </div>
                ))}
              </div>
            )}
            {seoAuditResult && (
              <div className="rounded-lg border p-3 text-xs space-y-2">
                <p className="font-semibold">
                  HTTP {seoAuditResult.httpStatus} · Title ({seoAuditResult.titleLength} chars): {seoAuditResult.title || "Missing"}
                </p>
                <p className="text-muted-foreground">
                  Canonical: {seoAuditResult.canonicalUrl || "Missing"} · H1 count: {seoAuditResult.h1Count} · robots.txt: {String(seoAuditResult.robotsTxtReachable)} · sitemap.xml: {String(seoAuditResult.sitemapReachable)}
                </p>
                {seoAuditResult.issues?.map((iss: string, i: number) => (
                  <p key={i} className="text-amber-600 dark:text-amber-400">• {iss}</p>
                ))}
              </div>
            )}
            <div className="grid gap-2 md:grid-cols-2">
              {(controlData?.seoIntelligence?.integrationsStatus ?? []).map((item: any) => (
                <div key={item.provider} className="rounded-lg border p-2.5 text-xs flex items-center justify-between">
                  <div>
                    <p className="font-semibold">{item.provider}</p>
                    <p className="text-muted-foreground">{item.note}</p>
                  </div>
                  <Badge variant={item.status === "connected" ? "default" : "secondary"}>{item.status}</Badge>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* 6. SOCIAL CAPABILITY MATRIX */}
          <TabsContent value="socialmatrix" className="space-y-3">
            <div className="grid gap-2 md:grid-cols-3">
              {(controlData?.socialMatrix ?? []).map((p: any) => (
                <div key={p.platform} className="rounded-lg border p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{p.label}</span>
                    <Badge variant={p.connected ? "default" : "secondary"}>{p.status}</Badge>
                  </div>
                  <p className="text-muted-foreground">Account: {p.requiredAccountType}</p>
                  <p className="text-muted-foreground">
                    Publish: {p.publishSupported ? "Yes" : "No"} · Reels/Shorts: {p.reelsOrShortsSupported ? "Yes" : "No"} · Analytics: {p.analyticsAvailable ? "Yes" : "No"}
                  </p>
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">{p.knownRestrictions}</p>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* 7. AUTOMATED WORKFLOWS */}
          <TabsContent value="workflows" className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border p-3 space-y-2 text-xs">
                <p className="font-semibold">Workflow A: Daily Trend-to-Video</p>
                <Input placeholder="Optional topic (blank = auto top trend)" value={workflowTopic} onChange={(e) => setWorkflowTopic(e.target.value)} />
                <Button size="sm" className="w-full" onClick={() => executeWorkflow("run_trend_to_video")} disabled={loading}>
                  Run End-to-End Trend → Video
                </Button>
              </div>
              <div className="rounded-lg border p-3 space-y-2 text-xs">
                <p className="font-semibold">Workflow B: Content Repurposing</p>
                <p className="text-muted-foreground">Repurpose selected project into a fresh 9:16 Reels angle.</p>
                <Button size="sm" className="w-full" onClick={() => executeWorkflow("run_repurpose")} disabled={loading || !selectedProjectId}>
                  Repurpose Active Project
                </Button>
              </div>
              <div className="rounded-lg border p-3 space-y-2 text-xs">
                <p className="font-semibold">Workflow C: Search Opportunity → Video</p>
                <Input placeholder="Search query (e.g. UK student visa 2026)" value={searchOppQuery} onChange={(e) => setSearchOppQuery(e.target.value)} />
                <Button size="sm" className="w-full" onClick={() => executeWorkflow("run_search_opportunity")} disabled={loading || !searchOppQuery.trim()}>
                  Build From Search Query
                </Button>
              </div>
            </div>
            {workflowResult && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1">
                <p className="font-semibold">
                  Milestone Job {workflowResult.jobId} · Project {workflowResult.projectId} · SEO {workflowResult.seoScore}/100
                </p>
                <p>{workflowResult.publishingMessage}</p>
                <p className="text-muted-foreground">
                  Video: {workflowResult.videoRelPath} · Watch slug: /watch/{workflowResult.watchSlug} (approval: {workflowResult.approvalStatus})
                </p>
              </div>
            )}
          </TabsContent>

          {/* 8. COST & PROVIDER MONITOR */}
          <TabsContent value="costs" className="space-y-3">
            <div className="flex items-center gap-2 text-xs">
              <Lock className="h-3.5 w-3.5 text-amber-500" />
              <span>
                Paid AI / Paid Video Providers: <strong>{controlData?.costMonitor?.paidProvidersEnabled ? "ENABLED" : "BLOCKED BY BUDGET POLICY ($0 Free-First Active)"}</strong>
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {(controlData?.costMonitor?.entries ?? []).map((entry: any) => (
                <div key={entry.id} className="rounded-lg border p-2.5 text-xs flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{entry.name}</p>
                    <p className="text-muted-foreground">{entry.limitNote}</p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <Badge variant={entry.status === "active" || entry.status === "available" ? "default" : entry.status === "blocked" ? "destructive" : "secondary"}>
                      {entry.status}
                    </Badge>
                    <p className="text-[10px] text-muted-foreground">{entry.category}</p>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
