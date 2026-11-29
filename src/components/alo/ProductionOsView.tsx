"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Clapperboard, BookOpen, FileText, Video, ShieldCheck, Search, Send,
  TrendingUp, CheckCircle2, AlertTriangle, Plus, Printer, RefreshCw, ExternalLink, Lock,
} from "lucide-react";
import GrowthControlTabs from "@/components/alo/GrowthControlTabs";

interface ProjectSummary {
  id: string;
  title: string;
  description: string | null;
  category: string;
  ageSuitability: string;
  language: string;
  format: string;
  learningObjective: string | null;
  assignedPresenter: string | null;
  stage: string;
  safetyReviews: Array<{ id: string; status: string; involvesChild: boolean; madeForKidsDecision: string }>;
  seoRecords: Array<{ id: string; totalScore: number; watchSlug: string | null; isPublic: boolean }>;
  _count?: Record<string, number>;
}

export default function ProductionOsView() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null);
  const [presenters, setPresenters] = useState<any[]>([]);
  const [gates, setGates] = useState<any>(null);
  const [capabilityMatrix, setCapabilityMatrix] = useState<Record<string, any>>({});
  const [growthData, setGrowthData] = useState<any>(null);
  const [ideasPack, setIdeasPack] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [busy, setBusy] = useState(false);

  // Form states
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("early-childhood");
  const [newAge, setNewAge] = useState("2-5y");
  const [newLang, setNewLang] = useState("bn");
  const [newObjective, setNewObjective] = useState("");
  const [involvesChild, setInvolvesChild] = useState(true);

  const [seedTopic, setSeedTopic] = useState("Color Sorting with Everyday Objects");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [claimText, setClaimText] = useState("");

  const [presenterName, setPresenterName] = useState("");
  const [presenterRole, setPresenterRole] = useState("parent");
  const [presenterIsChild, setPresenterIsChild] = useState(false);
  const [guardianName, setGuardianName] = useState("");

  const [primaryKeyword, setPrimaryKeyword] = useState("");
  const [secondaryKeywords, setSecondaryKeywords] = useState("early learning, parent child activity, home learning");
  const [makeWatchPublic, setMakeWatchPublic] = useState(false);

  const [expTitle, setExpTitle] = useState("");
  const [expHypothesis, setExpHypothesis] = useState("");
  const [expVarType, setExpVarType] = useState("opening_hook");

  const loadProjects = useCallback(async () => {
    const res = await fetch("/api/production/projects");
    if (!res.ok) return;
    const data = await res.json();
    const list = (data.projects ?? []) as ProjectSummary[];
    setProjects(list);
    if (list.length > 0 && !selectedId) {
      setSelectedId(list[0].id);
    }
  }, [selectedId]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) return;
    const [pRes, sRes, pubRes] = await Promise.all([
      fetch(`/api/production/projects/${id}`),
      fetch(`/api/production/safety?projectId=${encodeURIComponent(id)}`),
      fetch(`/api/production/publishing?projectId=${encodeURIComponent(id)}`),
    ]);
    if (pRes.ok) {
      const pData = await pRes.json();
      setDetail(pData.project);
      if (pData.project?.seoRecords?.[0]) {
        setPrimaryKeyword(pData.project.seoRecords[0].primaryKeyword);
        setMakeWatchPublic(Boolean(pData.project.seoRecords[0].isPublic));
      } else if (pData.project) {
        setPrimaryKeyword(pData.project.title);
      }
    }
    if (sRes.ok) {
      const sData = await sRes.json();
      setPresenters(sData.presenters ?? []);
      setGates(sData.gates ?? null);
    }
    if (pubRes.ok) {
      const pubData = await pubRes.json();
      setCapabilityMatrix(pubData.capabilityMatrix ?? {});
      setGrowthData(pubData.growth ?? null);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  async function runAction(fn: () => Promise<void>) {
    setBusy(true);
    setStatusMsg("");
    try {
      await fn();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function createProject() {
    if (!newTitle.trim()) return;
    await runAction(async () => {
      const res = await fetch("/api/production/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCategory,
          ageSuitability: newAge,
          language: newLang,
          learningObjective: newObjective.trim() || newTitle.trim(),
          involvesChild,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create project");
      setNewTitle("");
      setNewObjective("");
      await loadProjects();
      setSelectedId(data.project.id);
      setStatusMsg(`Created project "${data.project.title}".`);
    });
  }

  async function generateIdeas() {
    await runAction(async () => {
      const res = await fetch("/api/production/ideas-research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_ideas",
          seedTopic,
          category: newCategory,
          ageSuitability: newAge,
          language: newLang,
          count: 3,
        }),
      });
      const data = await res.json();
      setIdeasPack(data.ideas ?? []);
      setStatusMsg(`Generated ${(data.ideas ?? []).length} educational ideas (${data.provider}).`);
    });
  }

  async function addSourceAndClaim() {
    if (!selectedId) return;
    await runAction(async () => {
      if (sourceTitle.trim()) {
        await fetch("/api/production/ideas-research", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "add_source",
            projectId: selectedId,
            title: sourceTitle.trim(),
            url: sourceUrl.trim() || undefined,
            trustTier: "human_curated",
          }),
        });
        setSourceTitle("");
        setSourceUrl("");
      }
      if (claimText.trim()) {
        const res = await fetch("/api/production/ideas-research", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "screen_claim",
            projectId: selectedId,
            claimText: claimText.trim(),
          }),
        });
        const data = await res.json();
        setClaimText("");
        setStatusMsg(
          data.analysis?.requiresQualifiedReview
            ? "Claim flagged: requires qualified human review before publishing."
            : "Claim screened and logged."
        );
      }
      await loadDetail(selectedId);
    });
  }

  async function verifyClaim(claimId: string, verificationStatus: string) {
    if (!selectedId) return;
    await runAction(async () => {
      const firstSourceId = detail?.researchSources?.[0]?.id;
      await fetch("/api/production/ideas-research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_claim",
          claimId,
          verificationStatus,
          sourceId: firstSourceId,
        }),
      });
      await loadDetail(selectedId);
    });
  }

  async function generateScriptAndBoard() {
    if (!selectedId) return;
    await runAction(async () => {
      const res = await fetch("/api/production/scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate", projectId: selectedId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Script generation failed");
      await loadDetail(selectedId);
      setStatusMsg(`Generated script + shooting plan (${data.provider}).`);
    });
  }

  async function approveScript(scriptId: string) {
    await runAction(async () => {
      await fetch("/api/production/scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", scriptId }),
      });
      await loadDetail(selectedId);
      setStatusMsg("Script approved.");
    });
  }

  async function handleRawUpload(file: File | null) {
    if (!file || !selectedId) return;
    await runAction(async () => {
      const form = new FormData();
      form.append("projectId", selectedId);
      form.append("title", file.name);
      form.append("file", file);
      const res = await fetch("/api/production/media", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      await loadDetail(selectedId);
      setStatusMsg(`Preserved immutable original footage: ${data.asset.originalFileName}`);
    });
  }

  async function runMediaAction(payload: Record<string, unknown>, msg: string) {
    await runAction(async () => {
      const res = await fetch("/api/production/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Media processing error");
      await loadDetail(selectedId);
      setStatusMsg(msg);
    });
  }

  async function upsertPresenter() {
    if (!presenterName.trim()) return;
    await runAction(async () => {
      const res = await fetch("/api/production/safety", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_presenter",
          presenterName: presenterName.trim(),
          role: presenterRole,
          isChild: presenterIsChild,
          guardianName: guardianName.trim() || undefined,
          permittedPlatforms: ["youtube", "facebook", "tiktok"],
          consentStatus: "approved",
        }),
      });
      if (!res.ok) throw new Error("Failed to save presenter consent");
      setPresenterName("");
      setGuardianName("");
      await loadDetail(selectedId);
      setStatusMsg("Presenter & guardian consent saved.");
    });
  }

  async function updateSafetyReview(decision: {
    status: string;
    madeForKidsDecision: string;
    guardianConsentVerified: boolean;
    manualExposureCleared: boolean;
  }) {
    if (!selectedId) return;
    await runAction(async () => {
      const childIds = presenters.filter((p) => p.isChild && p.consentStatus === "approved").map((p) => p.id);
      const res = await fetch("/api/production/safety", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "scan_and_review",
          projectId: selectedId,
          involvesChild: detail?.safetyReviews?.[0]?.involvesChild ?? true,
          childParticipantIds: childIds,
          guardianConsentVerified: decision.guardianConsentVerified,
          manualExposureCleared: decision.manualExposureCleared,
          madeForKidsDecision: decision.madeForKidsDecision,
          status: decision.status,
        }),
      });
      const data = await res.json();
      await loadDetail(selectedId);
      setStatusMsg(`Child safety review updated (${data.review?.status}).`);
    });
  }

  async function saveSeoScore() {
    if (!selectedId) return;
    await runAction(async () => {
      const res = await fetch("/api/production/seo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: selectedId,
          primaryKeyword: primaryKeyword || detail?.title,
          secondaryKeywords: secondaryKeywords.split(",").map((s) => s.trim()).filter(Boolean),
          isPublic: makeWatchPublic,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "SEO scoring failed");
      await loadDetail(selectedId);
      setStatusMsg(
        `SEO Score: ${data.score?.totalScore}/100${data.publicNotice ? ` · ${data.publicNotice}` : ""}`
      );
    });
  }

  async function enqueueAndDispatch(platform: "youtube" | "facebook" | "tiktok") {
    if (!selectedId) return;
    await runAction(async () => {
      const assetId = detail?.mediaAssets?.[0]?.id;
      const thumbId = detail?.thumbnails?.find((t: any) => t.approved)?.id;
      const enq = await fetch("/api/production/publishing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enqueue_publish",
          projectId: selectedId,
          platform,
          assetId,
          thumbnailId: thumbId,
          title: detail?.title || "Learning Journey Lesson",
          caption: detail?.learningObjective || detail?.description || "",
          madeForKidsConfirmed: true,
          tiktokPrivacyLevel: platform === "tiktok" ? "SELF_ONLY" : undefined,
        }),
      });
      const enqData = await enq.json();
      if (!enq.ok) throw new Error(enqData.error || "Enqueue failed");

      const disp = await fetch("/api/production/publishing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dispatch_publish", queueItemId: enqData.item.id }),
      });
      const dispData = await disp.json();
      await loadDetail(selectedId);
      setStatusMsg(`[${platform.toUpperCase()}] ${dispData.status}: ${dispData.message || dispData.publishedUrl || "Done"}`);
    });
  }

  async function createExperiment() {
    if (!selectedId || !expTitle.trim() || !expHypothesis.trim()) return;
    await runAction(async () => {
      const res = await fetch("/api/production/publishing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_experiment",
          projectId: selectedId,
          title: expTitle.trim(),
          hypothesis: expHypothesis.trim(),
          variableType: expVarType,
        }),
      });
      if (!res.ok) throw new Error("Failed to create experiment");
      setExpTitle("");
      setExpHypothesis("");
      await loadDetail(selectedId);
      setStatusMsg("Single-variable organic growth experiment created.");
    });
  }

  const safetyReview = detail?.safetyReviews?.[0];
  const seoRecord = detail?.seoRecords?.[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Clapperboard className="h-6 w-6 text-amber-500" />
            Learning Journey Production OS
          </h1>
          <p className="text-sm text-muted-foreground">
            Real Family Presenters · Ideas → Verified Research → Script/Storyboard → Raw Footage → Shorts &amp; Subtitles → SEO → Child Safety Gate → Publishing &amp; Organic Growth
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => selectedId && loadDetail(selectedId)} disabled={busy}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
          </Button>
          <a href="/video-sitemap.xml" target="_blank" rel="noopener noreferrer">
            <Button variant="outline" size="sm">
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Video Sitemap
            </Button>
          </a>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-800 dark:text-amber-200">
          {statusMsg}
        </div>
      )}

      <GrowthControlTabs
        selectedProjectId={selectedId}
        selectedProjectTitle={detail?.title}
        onProjectCreated={async (id) => {
          await loadProjects();
          setSelectedId(id);
        }}
      />

      {/* Project Selector + New Project */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Active Production Projects ({projects.length})</CardTitle>
            <CardDescription>Select a family video project to manage its complete lifecycle.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-60 overflow-y-auto">
            {projects.length === 0 ? (
              <p className="text-sm text-muted-foreground">No production projects yet. Create your first project on the right.</p>
            ) : (
              projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left rounded-lg border p-3 transition flex items-center justify-between gap-2 ${
                    selectedId === p.id
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-border hover:bg-muted/50"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{p.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.category} · Ages {p.ageSuitability} · {p.language.toUpperCase()} · Stage: {p.stage}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant={p.safetyReviews[0]?.status === "approved" ? "default" : "secondary"}>
                      {p.safetyReviews[0]?.status === "approved" ? "Safety OK" : "Safety Pending"}
                    </Badge>
                    {p.seoRecords[0] && (
                      <Badge variant="outline">SEO {p.seoRecords[0].totalScore}/100</Badge>
                    )}
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-1.5">
              <Plus className="h-4 w-4" /> New Video Project
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Input
              placeholder="Video title (e.g. Color Sorting at Home)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <div className="grid grid-cols-3 gap-2">
              <Input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Category" />
              <Input value={newAge} onChange={(e) => setNewAge(e.target.value)} placeholder="Ages" />
              <Input value={newLang} onChange={(e) => setNewLang(e.target.value)} placeholder="bn/en" />
            </div>
            <Input
              placeholder="Learning objective"
              value={newObjective}
              onChange={(e) => setNewObjective(e.target.value)}
            />
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={involvesChild}
                onChange={(e) => setInvolvesChild(e.target.checked)}
              />
              Child presenter appears in footage (enforces Guardian Consent Gate)
            </label>
            <Button className="w-full" onClick={createProject} disabled={busy || !newTitle.trim()}>
              Create Production Project
            </Button>
          </CardContent>
        </Card>
      </div>

      {detail && (
        <Tabs defaultValue="research" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="research"><BookOpen className="h-3.5 w-3.5 mr-1" />1. Ideas &amp; Research</TabsTrigger>
            <TabsTrigger value="script"><FileText className="h-3.5 w-3.5 mr-1" />2. Script &amp; Storyboard</TabsTrigger>
            <TabsTrigger value="media"><Video className="h-3.5 w-3.5 mr-1" />3. Footage, Clips &amp; Captions</TabsTrigger>
            <TabsTrigger value="safety"><ShieldCheck className="h-3.5 w-3.5 mr-1" />4. Child Safety &amp; Consent</TabsTrigger>
            <TabsTrigger value="seo"><Search className="h-3.5 w-3.5 mr-1" />5. SEO &amp; Watch Page</TabsTrigger>
            <TabsTrigger value="publish"><Send className="h-3.5 w-3.5 mr-1" />6. Publish &amp; Growth</TabsTrigger>
          </TabsList>

          {/* 1. IDEAS & RESEARCH */}
          <TabsContent value="research" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Topic Generator &amp; Educational Claim Verification</CardTitle>
                <CardDescription>No fabricated citations or unreviewed medical/safety advice.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Input className="max-w-md" value={seedTopic} onChange={(e) => setSeedTopic(e.target.value)} />
                  <Button variant="secondary" onClick={generateIdeas} disabled={busy}>Generate Curriculum Ideas</Button>
                </div>
                {ideasPack.length > 0 && (
                  <div className="grid gap-3 md:grid-cols-3">
                    {ideasPack.map((idea, idx) => (
                      <div key={idx} className="rounded-lg border p-3 text-xs space-y-1">
                        <p className="font-semibold">{idea.title}</p>
                        <p className="text-muted-foreground">{idea.learningObjective}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2 pt-2 border-t">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Attach Verified Reference Source</p>
                    <Input placeholder="Source title (e.g. UNICEF Early Childhood Guide)" value={sourceTitle} onChange={(e) => setSourceTitle(e.target.value)} />
                    <Input placeholder="https://..." value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Screen Educational / Safety Claim</p>
                    <Textarea rows={2} placeholder="Enter factual/developmental claim from outline..." value={claimText} onChange={(e) => setClaimText(e.target.value)} />
                  </div>
                </div>
                <Button onClick={addSourceAndClaim} disabled={busy}>Save Source &amp; Screen Claim</Button>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Claims Requiring Verification ({detail.educationalClaims?.length ?? 0})</p>
                  {(detail.educationalClaims ?? []).map((c: any) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs">
                      <div>
                        <p className="font-medium">{c.claimText}</p>
                        <p className="text-muted-foreground">Type: {c.claimType} · Status: {c.verificationStatus}</p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => verifyClaim(c.id, "verified")}>Verify</Button>
                        <Button size="sm" variant="destructive" onClick={() => verifyClaim(c.id, "flagged_unsafe")}>Flag Unsafe</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 2. SCRIPT & STORYBOARD */}
          <TabsContent value="script" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Presenter-First Script &amp; Shooting Storyboard</CardTitle>
                <CardDescription>Natural spoken Bangla/English lines for real family presenters with printable shooting checklist.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button onClick={generateScriptAndBoard} disabled={busy}>Generate Script + Storyboard</Button>
                  {detail.storyboards?.[0] && (
                    <a
                      href={`/api/production/scripts?storyboardId=${encodeURIComponent(detail.storyboards[0].id)}&print=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Button variant="outline"><Printer className="h-3.5 w-3.5 mr-1.5" /> Printable Shooting Plan</Button>
                    </a>
                  )}
                </div>

                {(detail.scripts ?? []).map((sc: any) => (
                  <div key={sc.id} className="rounded-lg border p-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Version {sc.currentVersion} · {sc.provider}</span>
                      <div className="flex items-center gap-2">
                        <Badge>{sc.status}</Badge>
                        {sc.status !== "approved" && (
                          <Button size="sm" onClick={() => approveScript(sc.id)}>Approve Script</Button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground"><strong>Hook:</strong> {sc.openingHook}</p>
                    <pre className="whitespace-pre-wrap text-xs bg-muted/40 p-3 rounded-md">{sc.presenterDialogue}</pre>
                  </div>
                ))}

                {detail.storyboards?.[0]?.scenes && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Scene Checklist</p>
                    {detail.storyboards[0].scenes.map((scene: any) => (
                      <div key={scene.id} className="rounded-lg border p-3 text-xs flex flex-wrap justify-between gap-2">
                        <div>
                          <p className="font-semibold">Scene #{scene.sceneNumber}: {scene.title} ({scene.estimatedDurationSec}s)</p>
                          <p className="text-muted-foreground">Camera: {scene.cameraDirection} · Light: {scene.lightingNotes}</p>
                        </div>
                        <Badge variant="outline">{scene.recordingStatus}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 3. MEDIA, CLIPS & CAPTIONS */}
          <TabsContent value="media" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Immutable Raw Footage &amp; FFmpeg Derivatives</CardTitle>
                <CardDescription>Raw originals are preserved untouched in private storage; processed presets &amp; clips are saved as new versions.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Upload Raw Video/Audio Footage (MP4, MOV, WebM, WAV, MP3)</label>
                  <input
                    type="file"
                    accept="video/*,audio/*"
                    onChange={(e) => handleRawUpload(e.target.files?.[0] ?? null)}
                    className="text-xs"
                  />
                </div>

                {(detail.mediaAssets ?? []).map((asset: any) => (
                  <div key={asset.id} className="rounded-lg border p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">{asset.title} ({asset.mimeType})</p>
                        <p className="text-muted-foreground">
                          Duration: {asset.durationSec}s · {asset.width}x{asset.height} · Versions: {asset.versions?.length ?? 0}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => runMediaAction({ action: "render_preset", assetId: asset.id, preset: "youtube_landscape" }, "Rendered YouTube 16:9")}>
                          Render 16:9
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => runMediaAction({ action: "render_preset", assetId: asset.id, preset: "youtube_shorts" }, "Rendered Shorts 9:16")}>
                          Render 9:16
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => runMediaAction({ action: "transcribe", assetId: asset.id, language: detail.language }, "Transcript check complete")}>
                          Transcribe
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => runMediaAction({ action: "extract_thumbnail", assetId: asset.id, projectId: detail.id, platform: "youtube", atSec: 1 }, "Thumbnail extracted")}>
                          Frame Thumb
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                {(detail.thumbnails ?? []).length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Thumbnails</p>
                    <div className="flex flex-wrap gap-3">
                      {detail.thumbnails.map((th: any) => (
                        <div key={th.id} className="rounded-lg border p-2 text-xs space-y-1">
                          <img src={`/api/production/media/${th.id}`} alt="Thumbnail preview" className="w-40 h-24 object-cover rounded" />
                          <div className="flex items-center justify-between gap-2">
                            <span>{th.platform} · {th.variantTag}</span>
                            <Button
                              size="sm"
                              variant={th.approved ? "default" : "outline"}
                              onClick={() => runMediaAction({ action: "approve_thumbnail", thumbnailId: th.id, approved: !th.approved }, "Updated thumbnail approval")}
                            >
                              {th.approved ? "Approved" : "Approve"}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 4. CHILD SAFETY & CONSENT */}
          <TabsContent value="safety" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Mandatory Child Safety, Guardian Consent &amp; COPPA Gate</CardTitle>
                <CardDescription>Publishing is automatically blocked unless guardian consent, exposure scan, and Made-for-Kids classification pass.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Register Presenter / Guardian Consent</p>
                    <Input placeholder="Presenter name (e.g. Father / Child Name)" value={presenterName} onChange={(e) => setPresenterName(e.target.value)} />
                    <div className="flex gap-2">
                      <Input placeholder="Role (parent/child)" value={presenterRole} onChange={(e) => setPresenterRole(e.target.value)} />
                      <Input placeholder="Guardian name (if child)" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} />
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={presenterIsChild} onChange={(e) => setPresenterIsChild(e.target.checked)} />
                      Minor / Child presenter
                    </label>
                    <Button size="sm" onClick={upsertPresenter} disabled={busy}>Approve &amp; Save Consent</Button>
                  </div>

                  <div className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Project Safety Gate Decision</p>
                    <p className="text-xs">Current Status: <strong>{safetyReview?.status ?? "pending"}</strong> · Made-for-Kids: <strong>{safetyReview?.madeForKidsDecision ?? "undecided"}</strong></p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => updateSafetyReview({ status: "approved", madeForKidsDecision: "made_for_kids", guardianConsentVerified: true, manualExposureCleared: true })}>
                        Approve (Made for Kids)
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => updateSafetyReview({ status: "approved", madeForKidsDecision: "not_made_for_kids", guardianConsentVerified: true, manualExposureCleared: true })}>
                        Approve (Parent Audience)
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => updateSafetyReview({ status: "blocked", madeForKidsDecision: "undecided", guardianConsentVerified: false, manualExposureCleared: false })}>
                        Block Publish
                      </Button>
                    </div>
                  </div>
                </div>

                {gates && (
                  <div className="grid gap-3 md:grid-cols-3">
                    {(["youtube", "facebook", "tiktok"] as const).map((plat) => {
                      const g = gates[plat];
                      return (
                        <div key={plat} className="rounded-lg border p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold uppercase">{plat}</span>
                            {g?.allowed ? (
                              <Badge className="bg-emerald-600"><CheckCircle2 className="h-3 w-3 mr-1" /> Pass</Badge>
                            ) : (
                              <Badge variant="destructive"><Lock className="h-3 w-3 mr-1" /> Blocked</Badge>
                            )}
                          </div>
                          {(g?.reasons ?? []).map((r: string, i: number) => (
                            <p key={i} className="text-rose-500">{r}</p>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 5. SEO & PUBLIC WATCH */}
          <TabsContent value="seo" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Explainable Video SEO Studio &amp; Public Watch Page</CardTitle>
                <CardDescription>Generates deterministic 0–100 metadata completeness scores and Google VideoObject/Clip JSON-LD.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-2 md:grid-cols-2">
                  <Input placeholder="Primary keyword" value={primaryKeyword} onChange={(e) => setPrimaryKeyword(e.target.value)} />
                  <Input placeholder="Secondary keywords (comma separated)" value={secondaryKeywords} onChange={(e) => setSecondaryKeywords(e.target.value)} />
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={makeWatchPublic} onChange={(e) => setMakeWatchPublic(e.target.checked)} />
                  Publish Public Educational Watch Page (requires approved Child Safety Review)
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={saveSeoScore} disabled={busy}>Score &amp; Save SEO Metadata</Button>
                  {seoRecord?.isPublic && seoRecord?.watchSlug && (
                    <a href={`/watch/${seoRecord.watchSlug}`} target="_blank" rel="noopener noreferrer">
                      <Button variant="outline"><ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Open /watch/{seoRecord.watchSlug}</Button>
                    </a>
                  )}
                </div>
                {seoRecord && (
                  <div className="rounded-lg border p-3 text-xs space-y-1">
                    <p className="font-semibold">Total Explainable Score: {seoRecord.totalScore} / 100</p>
                    <p className="text-muted-foreground">Watch Slug: {seoRecord.watchSlug} · Public: {seoRecord.isPublic ? "Yes" : "Private"}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 6. PUBLISHING, CAPABILITIES & GROWTH */}
          <TabsContent value="publish" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Platform Publishing &amp; Capability Matrix</CardTitle>
                <CardDescription>Honest status reporting: requires valid OAuth tokens, audited TikTok client for public posting, and passed Safety Gate.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  {(["youtube", "facebook", "tiktok"] as const).map((plat) => {
                    const spec = capabilityMatrix[plat];
                    return (
                      <div key={plat} className="rounded-lg border p-3 text-xs space-y-2">
                        <p className="font-semibold">{spec?.label ?? plat.toUpperCase()}</p>
                        <p className="text-muted-foreground">{spec?.appReviewOrAudit}</p>
                        <Button size="sm" className="w-full" onClick={() => enqueueAndDispatch(plat)} disabled={busy}>
                          Queue &amp; Publish to {plat.toUpperCase()}
                        </Button>
                      </div>
                    );
                  })}
                </div>

                {(detail.publishingItems ?? []).length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Publishing Queue History</p>
                    {detail.publishingItems.map((q: any) => (
                      <div key={q.id} className="rounded-lg border p-2.5 text-xs flex flex-wrap justify-between gap-2">
                        <div>
                          <p className="font-medium">{q.platform.toUpperCase()} · {q.title}</p>
                          {q.lastError && <p className="text-amber-600">{q.lastError}</p>}
                          {q.publishedUrl && <a className="text-sky-500 underline" href={q.publishedUrl} target="_blank" rel="noopener noreferrer">{q.publishedUrl}</a>}
                        </div>
                        <Badge variant={q.status === "published" ? "default" : "secondary"}>{q.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-500" /> Organic Growth Intelligence &amp; Single-Variable Experiments</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {(growthData?.recommendations ?? []).map((r: any, i: number) => (
                  <div key={i} className="rounded-lg border p-3 space-y-1">
                    <p className="font-semibold flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" /> {r.area}</p>
                    <p className="text-muted-foreground">{r.finding}</p>
                    <p><strong>Next Experiment:</strong> {r.singleVariableTest}</p>
                  </div>
                ))}

                <div className="grid gap-2 md:grid-cols-3 pt-2 border-t">
                  <Input placeholder="Experiment title" value={expTitle} onChange={(e) => setExpTitle(e.target.value)} />
                  <Input placeholder="Single-variable hypothesis" value={expHypothesis} onChange={(e) => setExpHypothesis(e.target.value)} />
                  <div className="flex gap-2">
                    <Input placeholder="Variable (opening_hook/thumbnail)" value={expVarType} onChange={(e) => setExpVarType(e.target.value)} />
                    <Button onClick={createExperiment} disabled={busy}>Start Test</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
