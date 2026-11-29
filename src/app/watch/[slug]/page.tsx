import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://learn.alolabs.net").replace(/\/+$/, "");

function toTopicSlug(category: string): string {
  return category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "early-learning";
}

function safeParseTitleDesc(seo: { youtubeMetaJson: string | null }, fallbackTitle: string, fallbackDesc: string) {
  let youtubeMeta: { title?: string; description?: string } = {};
  try {
    youtubeMeta = JSON.parse(seo.youtubeMetaJson || "{}") as { title?: string; description?: string };
  } catch {
    youtubeMeta = {};
  }
  return {
    title: youtubeMeta.title || fallbackTitle,
    description: youtubeMeta.description || fallbackDesc,
  };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const seo = await db.videoSeoRecord.findUnique({
    where: { watchSlug: slug },
    include: {
      project: {
        include: {
          safetyReviews: { orderBy: { updatedAt: "desc" }, take: 1 },
        },
      },
    },
  });
  const safetyApproved = seo?.project?.safetyReviews[0]?.status === "approved";
  if (!seo || !seo.isPublic || !safetyApproved) {
    return { title: "Lesson Not Available | ALO Learning Journey", robots: { index: false, follow: false } };
  }
  const project = seo.project;
  const { title, description } = safeParseTitleDesc(
    seo,
    project.title,
    project.description || project.learningObjective || ""
  );
  const canonicalUrl = `${SITE_URL}/watch/${slug}`;
  return {
    title: `${title} | ALO Learning Journey`,
    description: description.slice(0, 160),
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description: description.slice(0, 200),
      url: canonicalUrl,
      type: "video.other",
      locale: project.language === "bn" ? "bn_BD" : "en_US",
      siteName: "ALO Learning Journey",
    },
  };
}

export default async function PublicWatchPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const seo = await db.videoSeoRecord.findUnique({
    where: { watchSlug: slug },
    include: {
      project: {
        include: {
          safetyReviews: { orderBy: { updatedAt: "desc" }, take: 1 },
          researchSources: true,
          clips: { orderBy: { startSec: "asc" } },
          mediaAssets: { include: { transcripts: { where: { reviewed: true }, take: 1 } }, take: 1 },
          publishingItems: { where: { status: "published" }, orderBy: { publishedAt: "desc" } },
        },
      },
    },
  });

  const safetyApproved = seo?.project?.safetyReviews[0]?.status === "approved";
  if (!seo || !seo.isPublic || !safetyApproved) {
    notFound();
  }

  const project = seo.project;
  const transcript = project.mediaAssets[0]?.transcripts[0];
  const { title, description } = safeParseTitleDesc(
    seo,
    project.title,
    project.description || project.learningObjective || ""
  );
  const topicSlug = toTopicSlug(project.category);
  const canonicalUrl = `${SITE_URL}/watch/${slug}`;
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: project.category, item: `${SITE_URL}/topics/${topicSlug}` },
      { "@type": "ListItem", position: 3, name: title, item: canonicalUrl },
    ],
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-10" lang={project.language === "bn" ? "bn" : "en"}>
      {seo.jsonLdString && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: seo.jsonLdString }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <div className="mx-auto max-w-4xl space-y-8">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
          <Link href="/" className="hover:text-white">Home</Link>
          <span>/</span>
          <Link href={`/topics/${topicSlug}`} className="hover:text-white">{project.category}</Link>
          <span>/</span>
          <span className="text-slate-200">{title}</span>
        </nav>

        <header className="space-y-3 border-b border-slate-800 pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300">
            <span className="rounded-full bg-emerald-950/80 border border-emerald-700/60 px-3 py-1">
              Learning Journey · Ages {project.ageSuitability}
            </span>
            <Link
              href={`/topics/${topicSlug}`}
              className="rounded-full bg-slate-900 border border-slate-700 px-3 py-1 hover:border-slate-500"
            >
              Topic: {project.category}
            </Link>
            <span className="rounded-full bg-slate-900 border border-slate-700 px-3 py-1">
              Language: {project.language === "bn" ? "Bengali (bn)" : "English (en)"}
            </span>
            <span className="rounded-full bg-slate-900 border border-slate-700 px-3 py-1">
              Safety &amp; Guardian Verified
            </span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">{title}</h1>
          {project.learningObjective && (
            <p className="text-base text-slate-300">{project.learningObjective}</p>
          )}
        </header>

        {project.publishingItems.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-3">
            <h2 className="text-lg font-semibold text-white">Watch on Official Channels</h2>
            <div className="flex flex-wrap gap-3">
              {project.publishingItems.map((pub) =>
                pub.publishedUrl ? (
                  <a
                    key={pub.id}
                    href={pub.publishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition"
                  >
                    Watch on {pub.platform.toUpperCase()}
                  </a>
                ) : null
              )}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Lesson Guide for Parents &amp; Children</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{description}</p>
        </section>

        {project.clips.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3">
            <h2 className="text-lg font-semibold text-white">Key Moments</h2>
            <ul className="space-y-2 text-sm text-slate-300">
              {project.clips.map((c) => (
                <li key={c.id} className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <span>{c.title}</span>
                  <span className="font-mono text-xs text-slate-400">
                    {Math.floor(c.startSec / 60)}:{String(Math.floor(c.startSec % 60)).padStart(2, "0")} –{" "}
                    {Math.floor(c.endSec / 60)}:{String(Math.floor(c.endSec % 60)).padStart(2, "0")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {transcript?.fullText && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3">
            <h2 className="text-lg font-semibold text-white">Reviewed Transcript &amp; Captions</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{transcript.fullText}</p>
            {transcript.vttContent && (
              <details className="text-xs text-slate-400 pt-2">
                <summary className="cursor-pointer hover:text-slate-200">View accessible WebVTT caption cues</summary>
                <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 text-slate-300">{transcript.vttContent}</pre>
              </details>
            )}
          </section>
        )}

        {project.researchSources.length > 0 && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3">
            <h2 className="text-lg font-semibold text-white">Educational References</h2>
            <ul className="space-y-1.5 text-sm text-slate-300">
              {project.researchSources.map((src) => (
                <li key={src.id}>
                  {src.url ? (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 hover:underline"
                    >
                      {src.title}
                    </a>
                  ) : (
                    <span>{src.title}</span>
                  )}
                  {src.publisher ? <span className="text-slate-500"> · {src.publisher}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="pt-4 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>Original educational video by Learning Journey · Real family presenters</span>
          <div className="flex gap-4">
            <Link href={`/topics/${topicSlug}`} className="text-slate-400 hover:text-white">
              More in {project.category}
            </Link>
            <Link href="/contact" className="text-slate-400 hover:text-white">
              Parent Updates &amp; Contact
            </Link>
            <Link href="/" className="text-slate-400 hover:text-white">
              Learning Journey Home
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
