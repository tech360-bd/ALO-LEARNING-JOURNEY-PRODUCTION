import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/vault";
import { refreshOAuthConnectionToken } from "@/lib/oauth-lifecycle";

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
    if (
      integration.refreshSupported &&
      integration.tokenExpiresAt &&
      integration.tokenExpiresAt.getTime() < Date.now() + 60_000
    ) {
      await refreshOAuthConnectionToken({
        integrationId: integration.id,
        companyId: integration.companyId,
      }).catch(() => undefined);
    }

    const tokenRow =
      (await db.integrationSecret.findUnique({
        where: { integrationId_kind: { integrationId: integration.id, kind: "access_token" } },
      })) ?? integration.secrets.find((s) => s.kind === "access_token");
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

export type SocialImplementationStatus =
  | "catalog_only"
  | "oauth_not_implemented"
  | "connected"
  | "read_only"
  | "publishing_supported"
  | "analytics_supported"
  | "restricted"
  | "provider_review_required"
  | "temporarily_unavailable";

export interface ExtendedPlatformCapability {
  platform: string;
  label: string;
  priorityOrder: number;
  oauthAvailable: boolean;
  requiredAccountType: string;
  requiredScopes: string[];
  appReviewRequired: boolean;
  publishSupported: boolean;
  videoUploadSupported: boolean;
  reelsOrShortsSupported: boolean;
  analyticsAvailable: boolean;
  commentsAvailable: boolean;
  inboxAvailable: boolean;
  apiQuota: string;
  knownRestrictions: string;
  defaultStatus: SocialImplementationStatus;
}

export const EXTENDED_SOCIAL_MATRIX: ExtendedPlatformCapability[] = [
  {
    platform: "facebook",
    label: "Facebook Pages & Reels",
    priorityOrder: 1,
    oauthAvailable: true,
    requiredAccountType: "Facebook Page with CREATE_CONTENT task",
    requiredScopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "read_insights"],
    appReviewRequired: true,
    publishSupported: true,
    videoUploadSupported: true,
    reelsOrShortsSupported: true,
    analyticsAvailable: true,
    commentsAvailable: true,
    inboxAvailable: true,
    apiQuota: "Graph API Business Use Case rate limits",
    knownRestrictions: "Personal profiles cannot be published via Graph API; Page token required.",
    defaultStatus: "provider_review_required",
  },
  {
    platform: "instagram",
    label: "Instagram Professional & Reels",
    priorityOrder: 2,
    oauthAvailable: true,
    requiredAccountType: "Instagram Business or Creator linked to Facebook Page",
    requiredScopes: ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"],
    appReviewRequired: true,
    publishSupported: true,
    videoUploadSupported: true,
    reelsOrShortsSupported: true,
    analyticsAvailable: true,
    commentsAvailable: true,
    inboxAvailable: true,
    apiQuota: "25–50 API-published posts per 24h",
    knownRestrictions: "Requires public HTTPS media URL for container fetch + Meta App Review.",
    defaultStatus: "provider_review_required",
  },
  {
    platform: "youtube",
    label: "YouTube Shorts & Long-Form",
    priorityOrder: 3,
    oauthAvailable: true,
    requiredAccountType: "Google / YouTube Channel (phone-verified for custom thumbnails)",
    requiredScopes: ["youtube.readonly", "youtube.upload", "youtube.force-ssl", "yt-analytics.readonly"],
    appReviewRequired: true,
    publishSupported: true,
    videoUploadSupported: true,
    reelsOrShortsSupported: true,
    analyticsAvailable: true,
    commentsAvailable: true,
    inboxAvailable: false,
    apiQuota: "10,000 units/day (100 units per videos.insert)",
    knownRestrictions: "Unaudited apps upload privately until YouTube API audit.",
    defaultStatus: "provider_review_required",
  },
  {
    platform: "linkedin",
    label: "LinkedIn Pages & Profiles",
    priorityOrder: 4,
    oauthAvailable: true,
    requiredAccountType: "LinkedIn Member / Organization Admin",
    requiredScopes: ["r_organization_social", "w_organization_social", "w_member_social"],
    appReviewRequired: true,
    publishSupported: false,
    videoUploadSupported: false,
    reelsOrShortsSupported: false,
    analyticsAvailable: false,
    commentsAvailable: false,
    inboxAvailable: false,
    apiQuota: "Marketing Developer Platform approval required",
    knownRestrictions: "Organization discovery wired in providers.ts; Community Management API review required for page posts.",
    defaultStatus: "oauth_not_implemented",
  },
  {
    platform: "pinterest",
    label: "Pinterest",
    priorityOrder: 5,
    oauthAvailable: true,
    requiredAccountType: "Pinterest Business Account",
    requiredScopes: ["boards:read", "pins:read", "pins:write"],
    appReviewRequired: true,
    publishSupported: false,
    videoUploadSupported: false,
    reelsOrShortsSupported: false,
    analyticsAvailable: false,
    commentsAvailable: false,
    inboxAvailable: false,
    apiQuota: "Pinterest API v5 standard tier",
    knownRestrictions: "Boards discovery supported; pin upload adapter not yet implemented.",
    defaultStatus: "oauth_not_implemented",
  },
  {
    platform: "x",
    label: "X (Twitter)",
    priorityOrder: 6,
    oauthAvailable: true,
    requiredAccountType: "X Developer App",
    requiredScopes: ["tweet.read", "tweet.write", "users.read", "offline.access"],
    appReviewRequired: false,
    publishSupported: false,
    videoUploadSupported: false,
    reelsOrShortsSupported: false,
    analyticsAvailable: false,
    commentsAvailable: false,
    inboxAvailable: false,
    apiQuota: "X Free tier heavily restricted (write-only 500 posts/mo, no read analytics)",
    knownRestrictions: "Read & analytics endpoints require Basic/Pro paid tiers.",
    defaultStatus: "restricted",
  },
  {
    platform: "tiktok",
    label: "TikTok",
    priorityOrder: 7,
    oauthAvailable: true,
    requiredAccountType: "TikTok Creator / Business",
    requiredScopes: ["user.info.basic", "video.upload", "video.publish", "video.list"],
    appReviewRequired: true,
    publishSupported: true,
    videoUploadSupported: true,
    reelsOrShortsSupported: true,
    analyticsAvailable: true,
    commentsAvailable: false,
    inboxAvailable: false,
    apiQuota: "Unaudited client capped at SELF_ONLY & 5 users/24h",
    knownRestrictions: "Requires TikTok API Client Audit (TIKTOK_CLIENT_AUDITED=true) for public visibility.",
    defaultStatus: "provider_review_required",
  },
  {
    platform: "threads",
    label: "Threads",
    priorityOrder: 8,
    // OAuth is implemented as its OWN provider ("threads"), not through the Meta
    // provider: Threads authorizes at threads.net, exchanges at graph.threads.net
    // and uses its own app id/secret. The 1-hour token is upgraded to a 60-day
    // long-lived token inside the callback.
    oauthAvailable: true,
    requiredAccountType: "Threads Professional Profile",
    requiredScopes: ["threads_basic", "threads_content_publish"],
    appReviewRequired: true,
    publishSupported: false,
    videoUploadSupported: false,
    reelsOrShortsSupported: false,
    analyticsAvailable: false,
    commentsAvailable: false,
    inboxAvailable: false,
    apiQuota: "Threads API 250 posts/24h",
    knownRestrictions:
      "OAuth + identity discovery implemented; publishing adapter not wired. Every threads_* permission requires Meta App Review before accounts outside your org can grant it.",
    defaultStatus: "provider_review_required",
  },
  {
    platform: "telegram",
    label: "Telegram Bot & Channels",
    priorityOrder: 9,
    oauthAvailable: false,
    requiredAccountType: "Telegram Bot Token + Channel Admin",
    requiredScopes: ["bot_token"],
    appReviewRequired: false,
    publishSupported: true,
    videoUploadSupported: false,
    reelsOrShortsSupported: false,
    analyticsAvailable: false,
    commentsAvailable: false,
    inboxAvailable: true,
    apiQuota: "30 messages/sec",
    knownRestrictions:
      "No OAuth exists for Telegram. A bot token from @BotFather plus the target chat id are stored through the manual-credential path and proven with getMe/getChat; the dashboard never offers an OAuth button for it.",
    defaultStatus: "catalog_only",
  },
];

export async function getFullSocialCapabilityReport(companyId?: string) {
  // Only the canonical Integration ledger decides "connected". `SocialAccount`
  // rows are display metadata with no credential behind them, so reading them
  // here used to report a platform as connected on the strength of a seeded row.
  const integrations = await db.integration.findMany({
    where: companyId ? { companyId } : {},
    select: { provider: true, status: true, lastValidatedAt: true },
  });

  const checkedAt = new Date().toISOString();
  return EXTENDED_SOCIAL_MATRIX.map((entry) => {
    const providerMatch =
      entry.platform === "facebook" || entry.platform === "instagram"
        ? integrations.find((i) => i.provider === "meta" && i.status === "connected")
        : entry.platform === "youtube"
        ? integrations.find((i) => (i.provider === "youtube" || i.provider === "google") && i.status === "connected")
        : integrations.find((i) => i.provider === entry.platform && i.status === "connected");

    // A SocialAccount row is display metadata with no credential behind it, and
    // an env var is not a verified connection. Connectivity comes only from the
    // canonical Integration ledger, confirmed by a provider call.
    const telegramIntegration =
      entry.platform === "telegram"
        ? integrations.find((i) => i.provider === "telegram" && i.status === "connected")
        : undefined;
    const threadsIntegration =
      entry.platform === "threads"
        ? integrations.find((i) => i.provider === "threads" && i.status === "connected")
        : undefined;

    const connected = Boolean(providerMatch || telegramIntegration || threadsIntegration);

    let status: SocialImplementationStatus = entry.defaultStatus;
    if (connected) {
      status = entry.analyticsAvailable && entry.publishSupported
        ? "publishing_supported"
        : "connected";
    }

    return {
      ...entry,
      connected,
      // Account identity comes from the verified integration, never from an
      // unbacked SocialAccount metadata row.
      accountName: connected ? entry.label : null,
      status,
      lastTestedAt: (providerMatch?.lastValidatedAt ?? telegramIntegration?.lastValidatedAt ?? threadsIntegration?.lastValidatedAt)?.toISOString() ?? null,
      checkedAt,
    };
  });
}
