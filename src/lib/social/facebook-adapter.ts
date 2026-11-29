import fs from "node:fs/promises";

export interface FacebookPublishParams {
  pageAccessToken: string;
  pageId: string;
  filePath: string;
  title: string;
  description: string;
  isReel?: boolean;
}

export interface FacebookPublishResult {
  ok: boolean;
  videoId?: string;
  publishedUrl?: string;
  httpStatus: number;
  error?: string;
}

export async function publishFacebookPageVideo(params: FacebookPublishParams): Promise<FacebookPublishResult> {
  try {
    const fileBuf = await fs.readFile(params.filePath);

    if (params.isReel) {
      // Phase 1: Initialize Reels upload session
      const startRes = await fetch(
        `https://graph.facebook.com/v26.0/${encodeURIComponent(params.pageId)}/video_reels`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(15_000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            upload_phase: "start",
            access_token: params.pageAccessToken,
          }),
        }
      );
      if (!startRes.ok) {
        return { ok: false, httpStatus: startRes.status, error: `Facebook Reels start failed (HTTP ${startRes.status})` };
      }
      const startData = (await startRes.json()) as { video_id?: string; upload_url?: string };
      if (!startData.video_id || !startData.upload_url) {
        return { ok: false, httpStatus: startRes.status, error: "Facebook Reels start did not return video_id/upload_url" };
      }

      // Phase 2: Upload binary to rupload.facebook.com
      const uploadRes = await fetch(startData.upload_url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(120_000),
        headers: {
          Authorization: `OAuth ${params.pageAccessToken}`,
          offset: "0",
          file_size: String(fileBuf.byteLength),
          "Content-Type": "application/octet-stream",
        },
        body: new Uint8Array(fileBuf),
      });
      if (!uploadRes.ok) {
        return { ok: false, httpStatus: uploadRes.status, error: `Facebook Reels binary upload failed (HTTP ${uploadRes.status})` };
      }

      // Phase 3: Finish & Publish Reel
      const finishUrl = new URL(`https://graph.facebook.com/v26.0/${encodeURIComponent(params.pageId)}/video_reels`);
      finishUrl.searchParams.set("access_token", params.pageAccessToken);
      finishUrl.searchParams.set("video_id", startData.video_id);
      finishUrl.searchParams.set("upload_phase", "finish");
      finishUrl.searchParams.set("video_state", "PUBLISHED");
      finishUrl.searchParams.set("description", params.description.slice(0, 2200));

      const finishRes = await fetch(finishUrl.toString(), {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
      if (!finishRes.ok) {
        return { ok: false, httpStatus: finishRes.status, error: `Facebook Reels finish failed (HTTP ${finishRes.status})` };
      }
      return {
        ok: true,
        videoId: startData.video_id,
        publishedUrl: `https://www.facebook.com/reel/${encodeURIComponent(startData.video_id)}`,
        httpStatus: finishRes.status,
      };
    }

    // Standard Page Video multipart upload
    const form = new FormData();
    form.append("access_token", params.pageAccessToken);
    form.append("title", params.title.slice(0, 255));
    form.append("description", params.description.slice(0, 5000));
    form.append("source", new Blob([new Uint8Array(fileBuf)], { type: "video/mp4" }), "video.mp4");

    const res = await fetch(
      `https://graph-video.facebook.com/v25.0/${encodeURIComponent(params.pageId)}/videos`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(120_000),
        body: form,
      }
    );
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, error: `Facebook Page video upload failed (HTTP ${res.status})` };
    }
    const data = (await res.json()) as { id?: string };
    if (!data.id) {
      return { ok: false, httpStatus: res.status, error: "Facebook video upload returned no id" };
    }
    return {
      ok: true,
      videoId: data.id,
      publishedUrl: `https://www.facebook.com/${encodeURIComponent(params.pageId)}/videos/${encodeURIComponent(data.id)}`,
      httpStatus: res.status,
    };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "Facebook upload network failure" };
  }
}

export async function fetchFacebookVideoInsights(params: {
  pageAccessToken: string;
  videoId: string;
}) {
  try {
    const url = new URL(`https://graph.facebook.com/v25.0/${encodeURIComponent(params.videoId)}/video_insights`);
    url.searchParams.set("metric", "total_video_views,total_video_views_unique,total_video_avg_time_watched");
    url.searchParams.set("access_token", params.pageAccessToken);

    const res = await fetch(url.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ok: false, httpStatus: res.status, error: `Facebook Insights HTTP ${res.status}` };
    const json = (await res.json()) as { data?: Array<{ name: string; values?: Array<{ value: number }> }> };
    const map = new Map<string, number>();
    for (const entry of json.data ?? []) {
      map.set(entry.name, Number(entry.values?.[0]?.value ?? 0));
    }
    return {
      ok: true,
      httpStatus: res.status,
      metrics: {
        views: map.get("total_video_views") ?? 0,
        reach: map.get("total_video_views_unique") ?? 0,
        avgViewDurationSec: Math.round((map.get("total_video_avg_time_watched") ?? 0) / 1000),
      },
    };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "Facebook Insights request failed" };
  }
}

export async function publishInstagramReel(params: {
  pageAccessToken: string;
  igUserId: string;
  publicVideoUrl: string;
  caption: string;
}): Promise<FacebookPublishResult> {
  try {
    const createUrl = new URL(`https://graph.facebook.com/v26.0/${encodeURIComponent(params.igUserId)}/media`);
    createUrl.searchParams.set("media_type", "REELS");
    createUrl.searchParams.set("video_url", params.publicVideoUrl);
    createUrl.searchParams.set("caption", params.caption.slice(0, 2200));
    createUrl.searchParams.set("access_token", params.pageAccessToken);

    const createRes = await fetch(createUrl.toString(), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!createRes.ok) {
      return { ok: false, httpStatus: createRes.status, error: `Instagram Reel container failed (HTTP ${createRes.status})` };
    }
    const created = (await createRes.json()) as { id?: string };
    if (!created.id) {
      return { ok: false, httpStatus: createRes.status, error: "Instagram Reel container returned no creation_id" };
    }

    const publishUrl = new URL(`https://graph.facebook.com/v26.0/${encodeURIComponent(params.igUserId)}/media_publish`);
    publishUrl.searchParams.set("creation_id", created.id);
    publishUrl.searchParams.set("access_token", params.pageAccessToken);

    const pubRes = await fetch(publishUrl.toString(), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    if (!pubRes.ok) {
      return { ok: false, httpStatus: pubRes.status, error: `Instagram Reel publish failed (HTTP ${pubRes.status})` };
    }
    const published = (await pubRes.json()) as { id?: string };
    return {
      ok: true,
      videoId: published.id || created.id,
      publishedUrl: published.id ? `https://www.instagram.com/reel/${encodeURIComponent(published.id)}/` : undefined,
      httpStatus: pubRes.status,
    };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : "Instagram Reel publish failed" };
  }
}
