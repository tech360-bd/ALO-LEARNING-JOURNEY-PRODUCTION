import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwnerOrResponse } from "@/lib/auth";
import { resolvePrivateProductionPath } from "@/lib/production/media-pipeline";

export async function GET(_req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { response } = await requireOwnerOrResponse();
  if (response) return response;

  const { versionId } = await params;

  // Support serving either MediaAssetVersion, VideoClip, or ThumbnailAsset cleanly via private path guard
  let storedPath: string | null = null;
  let contentType = "video/mp4";

  const version = await db.mediaAssetVersion.findUnique({ where: { id: versionId } });
  if (version) {
    storedPath = version.filePath;
  } else {
    const clip = await db.videoClip.findUnique({ where: { id: versionId } });
    if (clip?.outputFilePath) {
      storedPath = clip.outputFilePath;
    } else {
      const thumb = await db.thumbnailAsset.findUnique({ where: { id: versionId } });
      if (thumb?.imagePath) {
        storedPath = thumb.imagePath;
        contentType = "image/jpeg";
      }
    }
  }

  if (!storedPath) {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }

  const safePath = await resolvePrivateProductionPath(storedPath);
  if (!safePath) {
    return NextResponse.json({ error: "Media file path outside private production vault." }, { status: 403 });
  }

  const buf = await fs.readFile(safePath);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buf.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}
