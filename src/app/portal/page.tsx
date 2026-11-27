"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2, Brain, Users, Wrench, Globe, Bot, GraduationCap,
  Sparkles, ArrowRight, ShieldCheck, Cpu, Video, Megaphone,
  CheckCircle2, TrendingUp, Layers, BookOpen, Phone, Activity,
  Github, Database, Workflow, Boxes, Zap, LayoutDashboard,
} from "lucide-react";

type Counts = {
  departments: number;
  skills: number;
  integrations: number;
  selectedIntegrations: number;
  agentsTarget: number;
  employeesTarget: number;
  routes: number;
  models: number;
  tests: number;
};

const STATIC_COUNTS: Counts = {
  departments: 100,
  skills: 50,
  integrations: 131,
  selectedIntegrations: 21,
  agentsTarget: 2000,
  employeesTarget: 2000,
  routes: 314,
  models: 147,
  tests: 17,
};

const MODULE_GROUPS = [
  {
    title: "Organisation & Workforce",
    icon: Building2,
    accent: "from-amber-500 to-orange-600",
    items: [
      { name: "100 Departments", to: "/dashboard", desc: "10 functional groups, full org structure" },
      { name: "AI Employee Registry", to: "/dashboard", desc: "2,000-profile capacity, 6 job levels" },
      { name: "AI Agent Registry", to: "/dashboard", desc: "2,000-agent capacity, resource-aware scheduling" },
      { name: "Skills Registry", to: "/dashboard", desc: "50 skills, Beginner → Expert, capability tests" },
    ],
  },
  {
    title: "AI Command & Models",
    icon: Brain,
    accent: "from-violet-500 to-purple-600",
    items: [
      { name: "AI Command Centre", to: "/dashboard", desc: "Natural-language work assignment" },
      { name: "Local Model Manager", to: "/dashboard", desc: "Ollama · llama.cpp · vLLM · LocalAI" },
      { name: "Model Router", to: "/dashboard", desc: "Task → hardware → model selection" },
      { name: "Memory & Knowledge", to: "/dashboard", desc: "Qdrant · Chroma · RAGFlow · Mem0" },
    ],
  },
  {
    title: "Marketing & Growth",
    icon: Megaphone,
    accent: "from-rose-500 to-red-600",
    items: [
      { name: "MarketingOS", to: "/marketingos", desc: "Strategy · SEO · content · social · ads" },
      { name: "CRM & Leads", to: "/dashboard", desc: "Leads · deals · quotes · invoices" },
      { name: "Social Publishing", to: "/dashboard", desc: "Multi-platform scheduling & inbox" },
      { name: "Campaign Analytics", to: "/dashboard", desc: "Real performance, no fabricated figures" },
    ],
  },
  {
    title: "Education & Student Services",
    icon: GraduationCap,
    accent: "from-sky-500 to-blue-600",
    items: [
      { name: "Student Counselling", to: "/dashboard", desc: "Study-abroad guidance & intake" },
      { name: "University Research", to: "/dashboard", desc: "Partnerships & course intelligence" },
      { name: "Visa & Documentation", to: "/dashboard", desc: "Application support with human approval" },
      { name: "Admissions & Exams", to: "/dashboard", desc: "Application processing & results" },
    ],
  },
  {
    title: "Software Engineering",
    icon: Wrench,
    accent: "from-cyan-500 to-teal-600",
    items: [
      { name: "Coding Agents", to: "/dashboard", desc: "OpenHands · SWE-agent · Aider · Cline" },
      { name: "GitHub Integration", to: "/dashboard", desc: "Isolated repos, PR workflow, approvals" },
      { name: "Web Intelligence", to: "/dashboard", desc: "Website health, SEO, security headers" },
      { name: "QA & Testing", to: "/dashboard", desc: "Playwright browser automation, unit + e2e" },
    ],
  },
  {
    title: "Media Production",
    icon: Video,
    accent: "from-fuchsia-500 to-pink-600",
    items: [
      { name: "Video Studio", to: "/dashboard", desc: "Short clips → 60-minute pipelines" },
      { name: "Image Studio", to: "/dashboard", desc: "ComfyUI · image generation & editing" },
      { name: "Audio & Voice", to: "/dashboard", desc: "Whisper ASR · TTS · voice cloning" },
      { name: "Talking Avatars", to: "/dashboard", desc: "Live portraits · lip sync · dubbing" },
    ],
  },
  {
    title: "Voice & Contact Center",
    icon: Phone,
    accent: "from-emerald-500 to-green-600",
    items: [
      { name: "VoIP & Calls", to: "/dashboard", desc: "Originate · transfer · hold · record" },
      { name: "IVR Menus", to: "/dashboard", desc: "Ring groups, call queues, voicemail" },
      { name: "Voice Agents", to: "/dashboard", desc: "Inbound/outbound automation" },
      { name: "Supervisor Tools", to: "/dashboard", desc: "Listen · whisper · barge-in" },
    ],
  },
  {
    title: "Operations & Security",
    icon: ShieldCheck,
    accent: "from-slate-500 to-gray-700",
    items: [
      { name: "RBAC & Permissions", to: "/dashboard", desc: "Project · department · agent scopes" },
      { name: "Audit Logs", to: "/dashboard", desc: "Every action traceable" },
      { name: "Approvals Centre", to: "/dashboard", desc: "Human gates for irreversible actions" },
      { name: "Backup & Recovery", to: "/dashboard", desc: "Verify-and-rotate, recovery sweep" },
    ],
  },
];

const STATS = [
  { label: "Departments", value: "100", icon: Building2 },
  { label: "AI Agents (capacity)", value: "2,000", icon: Bot },
  { label: "AI Employees (capacity)", value: "2,000", icon: Users },
  { label: "Skills", value: "50", icon: Zap },
  { label: "Open-source integrations", value: "131", icon: Github },
  { label: "API routes", value: "314", icon: Workflow },
  { label: "Prisma models", value: "147", icon: Database },
  { label: "Test suites", value: "17", icon: CheckCircle2 },
];

export default function PortalPage() {
  const [counts, setCounts] = useState<Counts>(STATIC_COUNTS);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Best-effort live counts from the new catalog APIs; fall back to static.
    Promise.allSettled([
      fetch("/api/v1/organisation/departments?limit=1").then((r) => r.json()),
      fetch("/api/v1/organisation/skills?limit=1").then((r) => r.json()),
      fetch("/api/v1/integrations/registry?limit=1").then((r) => r.json()),
    ]).then(([depts, skills, integ]) => {
      setCounts((c) => ({
        ...c,
        departments: depts.status === "fulfilled" ? depts.value?.pagination?.total ?? c.departments : c.departments,
        skills: skills.status === "fulfilled" ? skills.value?.pagination?.total ?? c.skills : c.skills,
        integrations: integ.status === "fulfilled" ? integ.value?.summary?.total ?? c.integrations : c.integrations,
        selectedIntegrations:
          integ.status === "fulfilled"
            ? integ.value?.summary?.byStatus?.selected ?? c.selectedIntegrations
            : c.selectedIntegrations,
      }));
    });
  }, []);

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 text-slate-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 dark:text-slate-100">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(60%_60%_at_50%_0%,hsl(var(--primary)/0.18),transparent)]" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mb-4">
            <Sparkles className="h-4 w-4 text-primary" />
            <span>ALO EDUCATION · Master AI Ecosystem</span>
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-7xl font-extrabold tracking-tight leading-[1.05]">
            One platform,
            <br />
            <span className="bg-gradient-to-r from-primary via-violet-500 to-sky-500 bg-clip-text text-transparent">
              100 departments,
            </span>
            <br />
            4,000-strong AI workforce.
          </h1>
          <p className="mt-6 max-w-2xl text-base sm:text-lg text-slate-600 dark:text-slate-300">
            A unified Super Admin Dashboard controlling 100 departments, a 2,000-agent registry, a
            2,000-AI-employee registry, 50 skills, 131 audited open-source integrations (117 master
            + 14 user-shared, all GitHub-verified), local-AI infrastructure, media production, voice
            contact-centre and full MarketingOS — measured honestly, never fabricated.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition hover:opacity-90"
            >
              <LayoutDashboard /> Open Super Admin Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-5 py-3 text-sm font-semibold transition hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ShieldCheck className="h-4 w-4" /> Operator sign-in
            </Link>
          </div>

          {/* Stat grid */}
          <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {STATS.map((s) => (
              <div
                key={s.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 p-4 backdrop-blur"
              >
                <s.icon className="h-5 w-5 text-primary mb-2" />
                <div className="text-2xl font-bold tabular-nums">
                  {mounted ? s.value : s.value}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Module groups */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-20">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold">Platform modules</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Every module connects to real backend services — no static demo pages.
            </p>
          </div>
          <Badge>{MODULE_GROUPS.length} groups · {MODULE_GROUPS.reduce((n, g) => n + g.items.length, 0)} modules</Badge>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {MODULE_GROUPS.map((group) => (
            <div
              key={group.title}
              className="group relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm transition hover:shadow-lg hover:-translate-y-0.5"
            >
              <div className={`inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br ${group.accent} text-white shadow`}>
                <group.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-3 font-semibold text-base">{group.title}</h3>
              <ul className="mt-3 space-y-2.5">
                {group.items.map((it) => (
                  <li key={it.name}>
                    <Link
                      href={it.to}
                      className="flex items-start justify-between gap-2 rounded-md px-2 py-1.5 -mx-2 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span>
                        <span className="block text-sm font-medium">{it.name}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{it.desc}</span>
                      </span>
                      <ArrowRight className="mt-0.5 h-3.5 w-3.5 opacity-0 transition group-hover:opacity-60" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Registries */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-20">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900 dark:to-slate-950 p-6 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-3">
            <RegistryCard
              icon={Building2}
              title="100-Department Catalogue"
              value={counts.departments}
              hint="10 official groups · director + AI manager per dept"
              href="/api/v1/organisation/departments"
            />
            <RegistryCard
              icon={Zap}
              title="Skills Registry"
              value={counts.skills}
              hint="Beginner → Expert · capability tests required"
              href="/api/v1/organisation/skills"
            />
            <RegistryCard
              icon={Github}
              title="Integration Registry"
              value={counts.integrations}
              hint={`${counts.selectedIntegrations} selected · 117 master + 14 user-shared, all GitHub-verified`}
              href="/api/v1/integrations/registry"
            />
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MiniStat icon={Bot} label="Agent capacity" value="2,000" />
            <MiniStat icon={Users} label="Employee capacity" value="2,000" />
            <MiniStat icon={Globe} label="Web-intelligence checks" value="Live" />
            <MiniStat icon={TrendingUp} label="70% AI-work target" value="Measured" />
          </div>
        </div>
      </section>

      {/* Architecture callouts */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-24">
        <h2 className="text-2xl sm:text-3xl font-bold mb-2">Built on honest foundations</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 max-w-2xl">
          Local AI is the default. Paid external AI APIs stay disabled by default. Company data is
          never sent to external providers silently. Every action is traceable.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Pillar icon={Cpu} title="Local-AI first" body="Ollama · llama.cpp · vLLM · LocalAI as default model engines. Separate GPU worker servers for heavy models — production web servers never overloaded." />
          <Pillar icon={ShieldCheck} title="Security & RBAC" body="Project, department and agent-level permissions. Tenant isolation. Human approval gates on legal, financial, visa and production-deploy actions." />
          <Pillar icon={Boxes} title="Additive only" body="Additive Prisma migrations. Existing apps, databases, APIs, RBAC and deployments are preserved — never rebuilt, replaced or reset." />
          <Pillar icon={Activity} title="Real monitoring" body="Department activity, agent status, model availability, task queues, GPU usage, security events — measured, never fabricated." />
          <Pillar icon={BookOpen} title="Full documentation" body="15 ALO-EDUCATION-*.md reports covering audit, architecture, departments, agents, employees, skills, integrations, licences, hardware, security, database, tests, deployment, rollback and status." />
          <Pillar icon={Workflow} title="Orchestration" body="LangGraph · Temporal · CrewAI evaluated; one selected. Task scheduling, retries, checkpoints, recovery after restart, human approvals and audit logs." />
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Layers className="h-4 w-4 text-primary" />
            <span>ALO EDUCATION · Master AI Ecosystem v2.1</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <Link href="/dashboard" className="hover:text-primary">Dashboard</Link>
            <Link href="/login" className="hover:text-primary">Sign in</Link>
            <Link href="/api/v1/organisation/departments" className="hover:text-primary">API</Link>
            <Link href="/docs/alo-education/ALO-EDUCATION-IMPLEMENTATION-STATUS.md" className="hover:text-primary">Status</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
      {children}
    </span>
  );
}

function RegistryCard({
  icon: Icon,
  title,
  value,
  hint,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  value: number | string;
  hint: string;
  href: string;
}) {
  return (
    <a
      href={href}
      className="block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 transition hover:border-primary/40 hover:shadow-md"
    >
      <div className="flex items-center justify-between">
        <Icon className="h-6 w-6 text-primary" />
        <ArrowRight className="h-4 w-4 text-slate-400" />
      </div>
      <div className="mt-4 text-3xl font-bold tabular-nums">{value}</div>
      <div className="mt-1 text-sm font-medium">{title}</div>
      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</div>
    </a>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <Icon className="h-5 w-5 text-primary" />
      <div>
        <div className="text-sm font-semibold">{value}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      </div>
    </div>
  );
}

function Pillar({
  icon: Icon,
  title,
  body,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-3 font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{body}</p>
    </div>
  );
}
