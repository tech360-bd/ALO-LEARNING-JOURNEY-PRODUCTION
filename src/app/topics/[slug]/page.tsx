import type { Metadata } from "next";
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

function humanizeSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const label = humanizeSlug(slug);
  const canonicalUrl = `${SITE_URL}/topics/${slug}`;
  return {
    title: `${label} — Family & Early Learning Guides | ALO Learning Journey`,
    description: `Safety-reviewed educational videos and parent guides for ${label} from ALO Learning Journey.`,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: `${label} | ALO Learning Journey`,
      description: `Original parent-guided lessons on ${label}.`,
      url: canonicalUrl,
      type: "website",
      siteName: "ALO Learning Journey",
    },
  };
}

export default async function TopicLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const label = humanizeSlug(slug);

  const records = await db.videoSeoRecord.findMany({
    where: { isPublic: true },
    include: {
      project: {
        include: {
          safetyReviews: { orderBy: { updatedAt: "desc" }, take: 1 },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 60,
  });

  const approvedVideos = records.filter(
    (r) =>
      r.project?.safetyReviews[0]?.status === "approved" &&
      toTopicSlug(r.project.category) === slug
  );

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: label, item: `${SITE_URL}/topics/${slug}` },
    ],
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <div className="mx-auto max-w-4xl space-y-8">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400 flex items-center gap-2">
          <Link href="/" className="hover:text-white">Home</Link>
          <span>/</span>
          <span className="text-slate-200">{label}</span>
        </nav>

        <header className="space-y-3 border-b border-slate-800 pb-6">
          <h1 className="text-3xl font-bold tracking-tight text-white">{label}</h1>
          <p className="text-sm text-slate-300">
            Parent-guided, safety-reviewed educational lessons and practical home learning activities from ALO Learning Journey.
          </p>
        </header>

        {approvedVideos.length === 0 ? (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3">
            <h2 className="text-lg font-semibold text-white">Upcoming Safety-Reviewed Lessons</h2>
            <p className="text-sm text-slate-300">
              No public safety-approved lessons are published in this topic yet. Only guardian- and safety-approved videos appear on public Learning Journey pages.
            </p>
            <Link href="/contact" className="inline-block rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-medium text-white">
              Request a Parent Topic Guide
            </Link>
          </section>
        ) : (
          <section className="grid gap-4 sm:grid-cols-2">
            {approvedVideos.map((item) => (
              <Link
                key={item.id}
                href={`/watch/${item.watchSlug}`}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 hover:border-indigo-500/60 transition space-y-2"
              >
                <div className="text-xs text-emerald-300">
                  Ages {item.project.ageSuitability} · {item.project.language.toUpperCase()}
                </div>
                <h2 className="text-lg font-semibold text-white">{item.project.title}</h2>
                {item.project.learningObjective && (
                  <p className="text-xs text-slate-300 line-clamp-3">{item.project.learningObjective}</p>
                )}
              </Link>
            ))}
          </section>
        )}

        <footer className="pt-4 text-xs text-slate-500 flex justify-between">
          <span>ALO Learning Journey · Safety-reviewed educational resources</span>
          <Link href="/" className="text-slate-400 hover:text-white">Home</Link>
        </footer>
      </div>
    </main>
  );
}
