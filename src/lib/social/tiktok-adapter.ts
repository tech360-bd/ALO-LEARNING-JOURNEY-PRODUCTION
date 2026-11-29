import fs from "node:fs/promises";

export type TikTokPrivacyLevel =
  | "PUBLIC_TO_EVERYONE"
  | "MUTUAL_FOLLOW_FRIENDS"
  | "FOLLOWER_OF_CREATOR"
  | "SELF_ONLY";

export function isTikTokClientAudited(): boolean {
  return process.env.TIKTOK_CLIENT_AUDITED === "true";
}

export async function queryTikTokCreatorInfo(accessToken: string): Promise<{
  ok: boolean;
  privacyLevelOptions: TikTokPrivacyLevel[];
  maxVideoDurationSec?: number;
  httpStatus: number;
  error?: string;
}> {
  try {
    const res = await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: "{}",
    });
    if (!res.ok) {
      return { ok: false, privacyLevelOptions: [], httpStatus: res.status, error: `TikTok creator_info HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      data?: { privacy_level_options?: TikTokPrivacyLevel[]; max_video_post_duration_sec?: number };
    };
    return {
      ok: true,
      privacyLevelOptions: json.data?.privacy_level_options ?? ["SELF_ONLY"],
      maxVideoDurationSec: json.data?.max_video_post_duration_sec,
      httpStatus: res.status,
    };
  } catch (err) {
    return {
      ok: false,
      privacyLevelOptions: [],
      httpStatus: 0,
      error: err instanceof Error ? err.message : "TikTok creator_info request failed",
    };
  }
}

export async function publishTikTokVideo(params: {
  accessToken: string;
  filePath: string;
  title: string;
  privacyLevel?: TikTokPrivacyLevel;
  durationSec?: number;
}): Promise<{
  ok: boolean;
  publishId?: string;
  effectivePrivacyLevel?: TikTokPrivacyLevel;
  httpStatus: number;
  error?: string;
}> {
  // Never claim public posting works when TikTok API client is unaudited
  if (!params.privacyLevel) {
    return {
      ok: false,
      httpStatus: 400,
      error: "TikTok requires an explicit user-selected privacy_level (no silent default allowed).",
    };
  }
  if (!isTikTokClientAudited() && params.privacyLevel !== "SELF_ONLY") {
    return {
      ok: false,
      httpStatus: 403,
      error:
        "TikTok API client is unaudited (TIKTOK_CLIENT_AUDITED != true): public posting is blocked by TikTok API rules; only SELF_ONLY private uploads are permitted until audit approval.",
    };
  }

  try {
    const creatorInfo = await queryTikTokCreatorInfo(params.accessToken);
    if (!creatorInfo.ok) {
      return { ok: false, httpStatus: creatorInfo.httpStatus, error: creatorInfo.error };
    }
    if (
      creatorInfo.maxVideoDurationSec &&
      params.durationSec &&
      params.durationSec > creatorInfo.maxVideoDurationSec
    ) {
      return {
        ok: false,
        httpStatus: 400,
        error: `Video duration (${params.durationSec}s) exceeds TikTok creator max_video_post_duration_sec (${creatorInfo.maxVideoDurationSec}s).`,
      };
    }

    const fileBuf = await fs.readFile(params.filePath);
    const initRes = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        post_info: {
          title: params.title.slice(0, 150),
          privacy_level: params.privacyLevel,
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false,
        },
        source_info: {
          source: "FILE_UPLOAD",
          video_size: fileBuf.byteLength,
          chunk_size: fileBuf.byteLength,
          total_chunk_count: 1,
        },
      }),
    });
    if (!initRes.ok) {
      return { ok: false, httpStatus: initRes.status, error: `TikTok Direct Post init HTTP ${initRes.status}` };
    }
    const initData = (await initRes.json()) as {
      data?: { publish_id?: string; upload_url?: string };
      error?: { code?: string; message?: string };
    };
    const publishId = initData.data?.publish_id;
    const uploadUrl = initData.data?.upload_url;
    if (!publishId || !uploadUrl) {
      return {
        ok: false,
        httpStatus: initRes.status,
        error: initData.error?.message || "TikTok init did not return publish_id/upload_url",
      };
    }

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      redirect: "error",
      signal: AbortSignal.timeout(120_000),
      headers: {
        "Content-Type": "video/mp4",
        "Content-Range": `bytes 0-${fileBuf.byteLength - 1}/${fileBuf.byteLength}`,
        "Content-Length": String(fileBuf.byteLength),
      },
      body: new Uint8Array(fileBuf),
    });

    if (!putRes.ok) {
      return { ok: false, httpStatus: putRes.status, error: `TikTok chunk upload failed (HTTP ${putRes.status})` };
    }

    return {
      ok: true,
      publishId,
      effectivePrivacyLevel: params.privacyLevel,
      httpStatus: putRes.status,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 0,
      error: err instanceof Error ? err.message : "TikTok publish network failure",
    };
  }
}

export async function initTikTokInboxDraftUpload(params: {
  accessToken: string;
  filePath: string;
}): Promise<{ ok: boolean; publishId?: string; httpStatus: number; error?: string }> {
  try {
    const fileBuf = await fs.readFile(params.filePath);
    const initRes = await fetch("https://open.tiktokapis.com/v2/post/publish/inbox/video/init/", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        source_info: {
          source: "FILE_UPLOAD",
          video_size: fileBuf.byteLength,
          chunk_size: fileBuf.byteLength,
          total_chunk_count: 1,
        },
      }),
    });
    if (!initRes.ok) {
      return { ok: false, httpStatus: initRes.status, error: `TikTok inbox draft init HTTP ${initRes.status}` };
    }
    const initData = (await initRes.json()) as { data?: { publish_id?: string; upload_url?: string } };
    if (!initData.data?.publish_id || !initData.data?.upload_url) {
      return { ok: false, httpStatus: initRes.status, error: "TikTok inbox init returned no upload_url" };
    }
    const putRes = await fetch(initData.data.upload_url, {
      method: "PUT",
      redirect: "error",
      signal: AbortSignal.timeout(120_000),
      headers: {
        "Content-Type": "video/mp4",
        "Content-Range": `bytes 0-${fileBuf.byteLength - 1}/${fileBuf.byteLength}`,
        "Content-Length": String(fileBuf.byteLength),
      },
      body: new Uint8Array(fileBuf),
    });
    return putRes.ok
      ? { ok: true, publishId: initData.data.publish_id, httpStatus: putRes.status }
      : { ok: false, httpStatus: putRes.status, error: `TikTok draft upload HTTP ${putRes.status}` };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "TikTok inbox draft upload failed" };
  }
}

export function buildManualPublishingPackage(params: {
  platform: "youtube" | "facebook" | "tiktok" | "instagram";
  title: string;
  caption: string;
  tags: string[];
  videoRelPath: string;
  srtRelPath?: string;
  thumbnailRelPath?: string;
  reason: string;
}) {
  return {
    mode: "manual_native_export",
    platform: params.platform,
    reason: params.reason,
    title: params.title,
    caption: params.caption,
    tags: params.tags,
    files: {
      video: params.videoRelPath,
      subtitlesSrt: params.srtRelPath ?? null,
      thumbnail: params.thumbnailRelPath ?? null,
    },
    checklist: [
      "Verify human/guardian approval before uploading manually.",
      `Upload ${params.videoRelPath} in the official ${params.platform} creator app/studio.`,
      params.srtRelPath ? `Attach closed captions (${params.srtRelPath}).` : "Verify on-screen captions are legible.",
      "Set accurate audience / Made for Kids declaration.",
    ],
  };
}
