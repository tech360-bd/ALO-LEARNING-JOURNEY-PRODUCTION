import fs from "node:fs/promises";

export interface YouTubeUploadParams {
  accessToken: string;
  filePath: string;
  title: string;
  description: string;
  tags?: string[];
  privacyStatus: "private" | "unlisted" | "public";
  selfDeclaredMadeForKids: boolean;
  defaultLanguage?: string;
  publishAtIso?: string;
}

export interface YouTubeUploadResult {
  ok: boolean;
  videoId?: string;
  publishedUrl?: string;
  processingStatus?: string;
  httpStatus: number;
  error?: string;
  manualStudioNote: string;
}

export async function uploadYouTubeVideo(params: YouTubeUploadParams): Promise<YouTubeUploadResult> {
  const manualStudioNote =
    "Confirm final COPPA Made-for-Kids declaration and checks in YouTube Studio once processing completes.";

  try {
    const fileBuf = await fs.readFile(params.filePath);
    const metadata = {
      snippet: {
        title: params.title.slice(0, 100),
        description: params.description.slice(0, 5000),
        tags: (params.tags ?? []).slice(0, 15),
        categoryId: "27", // Education
        defaultLanguage: params.defaultLanguage || "bn",
      },
      status: {
        privacyStatus: params.publishAtIso ? "private" : params.privacyStatus,
        selfDeclaredMadeForKids: params.selfDeclaredMadeForKids,
        ...(params.publishAtIso ? { publishAt: params.publishAtIso } : {}),
      },
    };

    const initRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(fileBuf.byteLength),
          "X-Upload-Content-Type": "video/mp4",
        },
        body: JSON.stringify(metadata),
      }
    );

    if (!initRes.ok) {
      const errText = (await initRes.text().catch(() => "")).slice(0, 300);
      return {
        ok: false,
        httpStatus: initRes.status,
        error: `YouTube upload init failed (HTTP ${initRes.status}): ${errText}`,
        manualStudioNote,
      };
    }

    const uploadUrl = initRes.headers.get("location");
    if (!uploadUrl) {
      return {
        ok: false,
        httpStatus: initRes.status,
        error: "YouTube resumable upload response did not return an upload Location header.",
        manualStudioNote,
      };
    }

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      redirect: "error",
      signal: AbortSignal.timeout(120_000),
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "video/mp4",
        "Content-Length": String(fileBuf.byteLength),
      },
      body: new Uint8Array(fileBuf),
    });

    if (!putRes.ok) {
      const errText = (await putRes.text().catch(() => "")).slice(0, 300);
      return {
        ok: false,
        httpStatus: putRes.status,
        error: `YouTube media PUT failed (HTTP ${putRes.status}): ${errText}`,
        manualStudioNote,
      };
    }

    const uploaded = (await putRes.json()) as { id?: string };
    if (!uploaded.id) {
      return {
        ok: false,
        httpStatus: putRes.status,
        error: "YouTube upload succeeded without returning a video ID.",
        manualStudioNote,
      };
    }

    const proc = await checkYouTubeProcessingStatus(params.accessToken, uploaded.id);
    return {
      ok: true,
      videoId: uploaded.id,
      publishedUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(uploaded.id)}`,
      processingStatus: proc.processingStatus ?? "processing",
      httpStatus: putRes.status,
      manualStudioNote,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 0,
      error: err instanceof Error ? err.message : "YouTube upload network failure",
      manualStudioNote,
    };
  }
}

export async function checkYouTubeProcessingStatus(
  accessToken: string,
  videoId: string
): Promise<{ ok: boolean; processingStatus?: string; failureReason?: string; httpStatus: number }> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=processingDetails,status&id=${encodeURIComponent(videoId)}`,
      {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      }
    );
    if (!res.ok) return { ok: false, httpStatus: res.status };
    const data = (await res.json()) as {
      items?: Array<{ processingDetails?: { processingStatus?: string; processingFailureReason?: string } }>;
    };
    const item = data.items?.[0];
    return {
      ok: true,
      processingStatus: item?.processingDetails?.processingStatus ?? "unknown",
      failureReason: item?.processingDetails?.processingFailureReason,
      httpStatus: res.status,
    };
  } catch {
    return { ok: false, httpStatus: 0 };
  }
}

export async function setYouTubeThumbnail(params: {
  accessToken: string;
  videoId: string;
  imagePath: string;
}): Promise<{ ok: boolean; httpStatus: number; error?: string }> {
  try {
    const imgBuf = await fs.readFile(params.imagePath);
    const mime = params.imagePath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    const res = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(params.videoId)}`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": mime,
        },
        body: new Uint8Array(imgBuf),
      }
    );
    return { ok: res.ok, httpStatus: res.status, error: res.ok ? undefined : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "Thumbnail upload failed" };
  }
}

export async function addVideoToYouTubePlaylist(params: {
  accessToken: string;
  videoId: string;
  playlistId: string;
}): Promise<{ ok: boolean; playlistItemId?: string; httpStatus: number; error?: string }> {
  try {
    const res = await fetch("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        snippet: {
          playlistId: params.playlistId,
          resourceId: { kind: "youtube#video", videoId: params.videoId },
        },
      }),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, error: `YouTube playlistItems HTTP ${res.status}` };
    }
    const data = (await res.json()) as { id?: string };
    return { ok: true, playlistItemId: data.id, httpStatus: res.status };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "Playlist insert failed" };
  }
}

export async function fetchYouTubeAnalytics(params: {
  accessToken: string;
  startDate: string;
  endDate: string;
}) {
  try {
    const url = new URL("https://youtubeanalytics.googleapis.com/v2/reports");
    url.searchParams.set("ids", "channel==MINE");
    url.searchParams.set("startDate", params.startDate);
    url.searchParams.set("endDate", params.endDate);
    url.searchParams.set(
      "metrics",
      "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,shares,subscribersGained,subscribersLost"
    );

    const res = await fetch(url.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${params.accessToken}`, Accept: "application/json" },
    });
    if (!res.ok) return { ok: false, httpStatus: res.status, error: `YouTube Analytics HTTP ${res.status}` };
    const data = (await res.json()) as { rows?: number[][] };
    const row = data.rows?.[0] ?? [];
    return {
      ok: true,
      httpStatus: res.status,
      metrics: {
        views: Number(row[0] ?? 0),
        watchTimeSec: Math.round(Number(row[1] ?? 0) * 60),
        avgViewDurationSec: Number(row[2] ?? 0),
        retentionPct: Number(row[3] ?? 0),
        shares: Number(row[4] ?? 0),
        subscribersGained: Number(row[5] ?? 0),
        subscribersLost: Number(row[6] ?? 0),
        followerDelta: Number(row[5] ?? 0) - Number(row[6] ?? 0),
      },
    };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "YouTube Analytics request failed" };
  }
}
