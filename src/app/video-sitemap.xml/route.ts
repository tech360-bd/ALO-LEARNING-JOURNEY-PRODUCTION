import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

function escXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://learn.alolabs.net").replace(/\/+$/, "");

  const records = await db.videoSeoRecord.findMany({
    where: {
      isPublic: true,
      watchSlug: { not: null },
      project: {
        safetyReviews: {
          some: { status: "approved" },
        },
      },
    },
    include: {
      project: true,
    },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });

  const urlNodes = records
    .filter((r) => Boolean(r.watchSlug))
    .map((r) => {
      const loc = `${siteUrl}/watch/${r.watchSlug}`;
      const thumb = `${siteUrl}/icon.png`;
      const title = escXml(r.project.title);
      const desc = escXml(r.project.learningObjective || r.project.description || r.project.title);
      const pubDate = r.updatedAt.toISOString();
      const dur = Math.max(1, r.project.estimatedDurationSec || 180);
      return `  <url>
    <loc>${escXml(loc)}</loc>
    <video:video>
      <video:thumbnail_loc>${escXml(thumb)}</video:thumbnail_loc>
      <video:title>${title}</video:title>
      <video:description>${desc}</video:description>
      <video:publication_date>${pubDate}</video:publication_date>
      <video:duration>${dur}</video:duration>
    </video:video>
  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urlNodes}
</urlset>`;

  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
