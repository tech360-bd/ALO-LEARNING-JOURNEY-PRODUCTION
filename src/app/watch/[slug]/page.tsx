import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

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
  let youtubeMeta: { title?: string; description?: string } = {};
  try {
    youtubeMeta = JSON.parse(seo.youtubeMetaJson || "{}") as { title?: string; description?: string };
  } catch {
    youtubeMeta = {};
  }

  const title = youtubeMeta.title || project.title;
  const description = youtubeMeta.description || project.description || project.learningObjective || "";

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-10">
      {seo.jsonLdString && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: seo.jsonLdString }}
        />
      )}

      <div className="mx-auto max-w-4xl space-y-8">
        <header className="space-y-3 border-b border-slate-800 pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300">
            <span className="rounded-full bg-emerald-950/80 border border-emerald-700/60 px-3 py-1">
              Learning Journey · Ages {project.ageSuitability}
            </span>
            <span className="rounded-full bg-slate-900 border border-slate-700 px-3 py-1">
              Category: {project.category}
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
            <h2 className="text-lg font-semibold text-white">Reviewed Transcript</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{transcript.fullText}</p>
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

        <footer className="pt-4 text-xs text-slate-500 flex justify-between">
          <span>Original educational video by Learning Journey · Real family presenters</span>
          <Link href="/" className="text-slate-400 hover:text-white">
            Learning Journey Home
          </Link>
        </footer>
      </div>
    </main>
  );
}
