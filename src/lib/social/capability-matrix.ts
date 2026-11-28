import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/vault";

export interface PlatformCapabilitySpec {
  platform: "youtube" | "facebook" | "tiktok";
  label: string;
  oauthSupported: boolean;
  requiredScopes: string[];
  appReviewOrAudit: string;
  supportedOperations: string[];
  rateAndQuotaNotes: string;
  publishingRestrictions: string[];
  analyticsMetrics: string[];
  manualStudioSteps: string[];
}

export const PLATFORM_CAPABILITY_MATRIX: Record<"youtube" | "facebook" | "tiktok", PlatformCapabilitySpec> = {
  youtube: {
    platform: "youtube",
    label: "YouTube (Data API v3 & Analytics API)",
    oauthSupported: true,
    requiredScopes: [
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.force-ssl",
      "https://www.googleapis.com/auth/yt-analytics.readonly",
    ],
    appReviewOrAudit: "Google OAuth app verification & YouTube API audit required for unverified-project public quota/visibility.",
    supportedOperations: [
      "OAuth 2.0 + PKCE channel connection",
      "Resumable video upload (videos.insert)",
      "Processing status check (videos.list part=processingDetails)",
      "Custom thumbnail upload (thumbnails.set)",
      "Timed SRT/VTT captions upload (captions.insert)",
      "Channel & video analytics sync (youtubeanalytics v2/reports)",
    ],
    rateAndQuotaNotes: "10,000 default quota units/day; videos.insert consumes 100 units (Video Uploads bucket).",
    publishingRestrictions: [
      "status.selfDeclaredMadeForKids must reflect explicit human decision.",
      "Made for Kids videos disable YouTube comments, end screens, info cards, and bell notifications.",
      "Custom thumbnails require a phone-verified YouTube channel.",
    ],
    analyticsMetrics: ["views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained"],
    manualStudioSteps: [
      "Confirm final Made for Kids COPPA setting and monetization/checks in YouTube Studio after processing completes.",
      "Link end-screens (only if Not Made for Kids) or pinned playlist manually in Studio if needed.",
    ],
  },
  facebook: {
    platform: "facebook",
    label: "Facebook Page (Meta Graph API v25/v26)",
    oauthSupported: true,
    requiredScopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "read_insights"],
    appReviewOrAudit: "Meta App Review required for pages_manage_posts, pages_read_engagement, and read_insights; user needs CREATE_CONTENT Page task.",
    supportedOperations: [
      "Facebook Login OAuth Page connection & Page token discovery",
      "Page Video upload (graph-video.facebook.com/v25.0/{page-id}/videos)",
      "Page Reels 3-phase upload (graph.facebook.com/v26.0/{page-id}/video_reels)",
      "Video & Page Insights sync (/{video-id}/video_insights)",
    ],
    rateAndQuotaNotes: "Graph API Business Use Case rate limits apply per app/page.",
    publishingRestrictions: [
      "Requires Page Access Token derived from an admin/editor with CREATE_CONTENT Page task.",
      "Graph API has no COPPA Made-for-Kids flag; enforce Child Safety Gate locally prior to upload.",
    ],
    analyticsMetrics: ["post_video_views", "post_impressions_unique", "post_video_avg_time_watched", "reactions", "comments", "shares"],
    manualStudioSteps: [
      "Verify Page role/task permissions in Meta Business Suite if Page token lacks CREATE_CONTENT.",
    ],
  },
  tiktok: {
    platform: "tiktok",
    label: "TikTok (Content Posting API v2)",
    oauthSupported: true,
    requiredScopes: ["user.info.basic", "video.upload", "video.publish", "video.list"],
    appReviewOrAudit: "TikTok API Client Audit REQUIRED for public visibility. Unaudited clients are restricted to SELF_ONLY private viewing and <= 5 users/24h.",
    supportedOperations: [
      "TikTok Login Kit v2 OAuth + PKCE",
      "Creator info & privacy options query (/v2/post/publish/creator_info/query/)",
      "Direct Post init (/v2/post/publish/video/init/) & Inbox Upload (/v2/post/publish/inbox/video/init/)",
      "Publish status polling (/v2/post/publish/status/fetch/)",
      "Video list metrics (/v2/video/list/)",
    ],
    rateAndQuotaNotes: "Unaudited client cap: max 5 users/24h, SELF_ONLY privacy enforced by TikTok.",
    publishingRestrictions: [
      "MUST fetch creator_info/query before publishing and require explicit user privacy selection (no silent default).",
      "Video duration must not exceed creator's max_video_post_duration_sec.",
      "Public posting is blocked locally unless TIKTOK_CLIENT_AUDITED=true.",
    ],
    analyticsMetrics: ["view_count", "like_count", "comment_count", "share_count"],
    manualStudioSteps: [
      "For unaudited TikTok apps, review private draft in TikTok app and publish publicly manually after final check.",
    ],
  },
};

export interface ResolvedPlatformCredential {
  configured: boolean;
  source: "integration_vault" | "social_account_vault" | "none";
  accessToken: string | null;
  accountId: string | null;
  accountName: string | null;
  reason?: string;
}

/**
 * Resolves a server-side decrypted access token for YouTube / Facebook / TikTok
 * from either the v1 `Integration` vault or `SocialAccount` vault.
 * Never returns plaintext tokens in any API response.
 */
export async function resolvePlatformCredential(
  platform: "youtube" | "facebook" | "tiktok",
  companyId?: string
): Promise<ResolvedPlatformCredential> {
  const providerSlugs = platform === "youtube" ? ["youtube", "google"] : platform === "facebook" ? ["meta"] : ["tiktok"];

  const integration = await db.integration.findFirst({
    where: {
      provider: { in: providerSlugs },
      status: "connected",
      ...(companyId ? { companyId } : {}),
    },
    include: {
      secrets: true,
      resources: { where: { selected: true } },
    },
  });

  if (integration) {
    const tokenRow = integration.secrets.find((s) => s.kind === "access_token");
    if (tokenRow) {
      try {
        const accessToken = decryptSecret(tokenRow.ciphertext);
        const primaryResource = integration.resources[0];
        return {
          configured: true,
          source: "integration_vault",
          accessToken,
          accountId: primaryResource?.resourceId ?? null,
          accountName: primaryResource?.name ?? integration.provider,
        };
      } catch {
        // Fall through to SocialAccount check
      }
    }
  }

  const acct = await db.socialAccount.findFirst({
    where: {
      platform: { in: [platform, platform.charAt(0).toUpperCase() + platform.slice(1)] },
      status: "active",
      ...(companyId ? { companyId } : {}),
    },
    orderBy: { connectedAt: "desc" },
  });

  if (acct?.accessToken) {
    try {
      const accessToken = decryptSecret(acct.accessToken);
      return {
        configured: true,
        source: "social_account_vault",
        accessToken,
        accountId: acct.accountId ?? null,
        accountName: acct.accountName,
      };
    } catch {
      return {
        configured: false,
        source: "social_account_vault",
        accessToken: null,
        accountId: acct.accountId ?? null,
        accountName: acct.accountName,
        reason: "Stored SocialAccount token could not be decrypted with current VAULT_MASTER_KEY.",
      };
    }
  }

  return {
    configured: false,
    source: "none",
    accessToken: null,
    accountId: null,
    accountName: null,
    reason: `No active OAuth token configured for ${platform}. Connect the account via Social Connections / OAuth first.`,
  };
}
