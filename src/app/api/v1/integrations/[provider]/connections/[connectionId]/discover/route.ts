/**
 * Resource Discovery — POST /api/v1/integrations/{provider}/connections/{connection_id}/discover
 *
 * Calls the provider's discovery API server-to-server using the encrypted
 * access token or manual credentials from the vault via `requestProviderJson`
 * (HTTPS/public DNS only, DNS-pinned sockets, no redirects, bounded response,
 * timeout). Returns only non-secret resources the user is authorized to access.
 */
import { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { getSessionContext, unauthorized, notFound, badRequest, ok } from '@/lib/v1-middleware';
import { decryptSecret } from '@/lib/vault';
import { getProvider } from '@/lib/providers';
import {
  requestProviderJson,
  validateMailchimpServerPrefix,
  validateShopifyShopDomain,
  validateWordpressSiteUrl,
  validateProviderDestination,
} from '@/lib/provider-http';

export const dynamic = 'force-dynamic';

type IntegrationRecord = {
  id: string;
  provider: string;
  companyId: string;
  secrets: Array<{ kind: string; ciphertext: string }>;
};

type DiscoveredItem = {
  id: string;
  name?: string | null;
  type?: string;
  permission?: string | null;
  metadata?: Record<string, unknown>;
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string; connectionId: string }> }
) {
  const ctx = await getSessionContext(request);
  if (!('authenticated' in ctx && ctx.authenticated)) return unauthorized();

  const { provider: providerSlug, connectionId } = await params;
  const integration = await db.integration.findFirst({
    where: { id: connectionId, companyId: ctx.companyId, provider: providerSlug },
    include: { secrets: true },
  });
  if (!integration) return notFound('integration not found');
  // Discovery is exactly how a freshly-authorized (action_required) connection
  // learns which pages/channels/boards the administrator controls. It needs a
  // stored credential, not a pre-existing `connected` verdict — but a revoked or
  // expired connection must not be probed.
  const hasCredential = integration.secrets.some((secret) => secret.kind === 'access_token');
  if (!hasCredential && integration.authMethod === 'oauth') {
    return badRequest('no stored credential; complete OAuth authorization or submit credentials first');
  }
  if (integration.status === 'revoked') {
    return badRequest('integration is revoked; re-authorize before discovering resources');
  }
  if (integration.status === 'expired') {
    return badRequest('integration credential is expired; refresh or re-authorize before discovering resources');
  }

  const provider = getProvider(integration.provider);
  if (!provider) return notFound(`unknown provider: ${integration.provider}`);

  const accessTokenRow = integration.secrets.find((s) => s.kind === 'access_token');
  const accessToken = accessTokenRow ? decryptSecret(accessTokenRow.ciphertext) : null;

  let discovered: Record<string, unknown>;
  try {
    discovered = await runDiscovery(provider.discoverer, integration, accessToken);
  } catch (err) {
    const safeMsg = err instanceof Error && /HTTPS|public DNS|non-public|redirects|domain|prefix|site_url|HTTP \d+/i.test(err.message)
      ? err.message
      : 'Provider discovery request failed';
    await db.integrationLog.create({
      data: {
        integrationId: integration.id,
        action: 'discover',
        outcome: 'failure',
        message: safeMsg,
        actorUserId: ctx.userId,
        source: 'api',
      },
    });
    return Response.json(
      { ok: false, error: 'discovery_failed', message: safeMsg },
      { status: 502 }
    );
  }

  for (const [type, items] of Object.entries(discovered)) {
    if (!Array.isArray(items)) continue;
    for (const rawItem of items) {
      const item = rawItem as DiscoveredItem;
      if (!item || item.id === undefined || item.id === null) continue;
      const resourceId = String(item.id);
      const name = item.name || null;
      const permission = item.permission || null;
      const metadata = JSON.stringify(item.metadata || {});
      const existing = await db.integrationResource.findUnique({
        where: { integrationId_type_resourceId: { integrationId: integration.id, type, resourceId } },
      });
      if (existing) {
        await db.integrationResource.update({
          where: { id: existing.id },
          data: { name, permission, metadata, status: 'valid' },
        });
      } else {
        await db.integrationResource.create({
          data: { integrationId: integration.id, type, resourceId, name, permission, metadata, status: 'valid', selected: false },
        });
      }
    }
  }

  await db.integrationLog.create({
    data: {
      integrationId: integration.id,
      action: 'discover',
      outcome: 'success',
      message: `discovered ${Object.values(discovered).reduce<number>((n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0)} resources`,
      actorUserId: ctx.userId,
      source: 'api',
    },
  });

  return ok({ provider: integration.provider, resources: discovered });
}

async function providerGetJson(url: string, headers: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await requestProviderJson(url, {
    method: 'GET',
    headers: { Accept: 'application/json', ...headers },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`provider HTTP ${res.status}`);
  }
  return (res.data ?? {}) as Record<string, unknown>;
}

async function runDiscovery(
  discoverer: string,
  integration: IntegrationRecord,
  accessToken: string | null
): Promise<Record<string, unknown>> {
  switch (discoverer) {
    case 'google_search_console':
    case 'google_youtube':
    case 'google_ga4':
    case 'google_gtm':
    case 'google_ads':
    case 'google_business':
      return discoverGoogle(accessToken);
    case 'meta_pages':
    case 'meta_ad_accounts':
    case 'meta_pixels':
    case 'meta_whatsapp':
      return discoverMeta(accessToken);
    case 'linkedin_organizations':
      return discoverLinkedin(accessToken);
    case 'x_account':
      return discoverX(accessToken);
    case 'tiktok_account':
      return discoverTiktok(accessToken);
    case 'pinterest_boards':
      return discoverPinterest(accessToken);
    case 'threads_account':
      return discoverThreads(accessToken);
    case 'telegram_bot':
      return discoverTelegram(integration);
    case 'wordpress_site':
      return discoverWordPress(integration);
    case 'shopify_store':
      return discoverShopify(integration, accessToken);
    case 'stripe_account':
      return discoverStripe(accessToken);
    case 'hubspot_account':
      return discoverHubspot(accessToken);
    case 'mailchimp_audiences':
      return discoverMailchimp(integration);
    case 'sendgrid_sender_identities':
      return discoverSendgrid(integration);
    case 'apilayer_account':
      return discoverApilayer(integration);
    case 'infobip_senders':
      return discoverInfobip(integration);
    case 'livekit_rooms':
      return discoverLivekit(integration);
    default:
      return { error: `no discoverer implemented for "${discoverer}"` };
  }
}

async function discoverGoogle(accessToken: string | null): Promise<Record<string, unknown>> {
  if (!accessToken) return { error: 'no access token — connect via OAuth first' };
  const [searchConsole, youtube, ga4, gtm] = await Promise.allSettled([
    discoverGoogleSearchConsole(accessToken),
    discoverYouTube(accessToken),
    discoverGA4(accessToken),
    discoverGTM(accessToken),
  ]);
  return {
    search_console_sites: settled(searchConsole),
    youtube_channels: settled(youtube),
    ga4_properties: settled(ga4),
    gtm_containers: settled(gtm),
  };
}

function settled<T>(p: PromiseSettledResult<T>): T | { error: string } {
  return p.status === 'fulfilled'
    ? p.value
    : { error: p.reason instanceof Error ? p.reason.message : 'request failed' };
}

async function discoverGoogleSearchConsole(token: string) {
  const data = await providerGetJson('https://www.googleapis.com/webmasters/v3/sites', {
    Authorization: `Bearer ${token}`,
  });
  const siteEntry = Array.isArray(data.siteEntry) ? data.siteEntry : [];
  return siteEntry.map((s: Record<string, unknown>) => ({
    id: String(s.siteUrl || ''),
    name: String(s.siteUrl || ''),
    permission: typeof s.permissionLevel === 'string' ? s.permissionLevel : null,
    type: 'search_console_site',
    metadata: { siteUrl: s.siteUrl, permissionLevel: s.permissionLevel },
  }));
}

async function discoverYouTube(token: string) {
  const data = await providerGetJson('https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&mine=true', {
    Authorization: `Bearer ${token}`,
  });
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((c: Record<string, any>) => ({
    id: String(c.id || ''),
    name: c.snippet?.title,
    type: 'youtube_channel',
    permission: 'owner',
    metadata: { country: c.snippet?.country, uploadsPlaylist: c.contentDetails?.relatedPlaylists?.uploads },
  }));
}

async function discoverGA4(token: string) {
  const data = await providerGetJson('https://analyticsadmin.googleapis.com/v1beta/properties?show_deleted=false', {
    Authorization: `Bearer ${token}`,
  });
  const props = Array.isArray(data.properties) ? data.properties : [];
  return props.map((p: Record<string, any>) => ({
    id: String(p.name || '').replace('properties/', ''),
    name: p.displayName,
    type: 'ga4_property',
    permission: 'reader',
    metadata: { industry: p.industryCategory, timeZone: p.timeZone, currencyCode: p.currencyCode },
  }));
}

async function discoverGTM(token: string) {
  const data = await providerGetJson('https://tagmanager.googleapis.com/tagmanager/v2/accounts', {
    Authorization: `Bearer ${token}`,
  });
  const accounts = Array.isArray(data.account) ? data.account : [];
  const out: DiscoveredItem[] = [];
  for (const a of accounts as Array<Record<string, any>>) {
    const accountId = encodeURIComponent(String(a.accountId || ''));
    if (!accountId) continue;
    const cs = await providerGetJson(`https://tagmanager.googleapis.com/tagmanager/v2/accounts/${accountId}/containers`, {
      Authorization: `Bearer ${token}`,
    }).catch(() => null);
    const containers = Array.isArray(cs?.container) ? cs.container : [];
    for (const c of containers as Array<Record<string, any>>) {
      out.push({
        id: `${a.accountId}-${c.publicId}`,
        name: `${a.name} / ${c.name}`,
        type: 'gtm_container',
        permission: a.tagManagerId ? 'owner' : 'user',
        metadata: { publicId: c.publicId, usageContext: c.usageContext },
      });
    }
  }
  return out;
}

async function discoverMeta(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const [pages, adAccounts] = await Promise.allSettled([
    providerGetJson('https://graph.facebook.com/v19.0/me/accounts?fields=id,name,category,access_token', {
      Authorization: `Bearer ${accessToken}`,
    }),
    providerGetJson('https://graph.facebook.com/v19.0/me/adaccounts?fields=id,name,account_id,currency', {
      Authorization: `Bearer ${accessToken}`,
    }),
  ]);
  const pagesList = pages.status === 'fulfilled' && Array.isArray(pages.value.data) ? (pages.value.data as Array<Record<string, any>>) : [];
  const adsList = adAccounts.status === 'fulfilled' && Array.isArray(adAccounts.value.data) ? (adAccounts.value.data as Array<Record<string, any>>) : [];

  const instagramAccounts: Array<Record<string, any>> = [];
  const pixels: Array<{ id: string; name: string; page_id: string }> = [];
  await Promise.all(
    pagesList.map(async (page) => {
      const pageId = encodeURIComponent(String(page.id || ''));
      const pageToken = typeof page.access_token === 'string' && page.access_token ? page.access_token : accessToken;
      const igRes = await providerGetJson(
        `https://graph.facebook.com/v19.0/${pageId}?fields=connected_instagram_account{username,name,followers_count}`,
        { Authorization: `Bearer ${pageToken}` }
      ).catch(() => null);
      if (igRes?.connected_instagram_account && typeof igRes.connected_instagram_account === 'object') {
        instagramAccounts.push({ ...(igRes.connected_instagram_account as Record<string, any>), page_id: String(page.id) });
      }
      const pxRes = await providerGetJson(
        `https://graph.facebook.com/v19.0/${pageId}/adaccounts?fields=pixels`,
        { Authorization: `Bearer ${pageToken}` }
      ).catch(() => null);
      const pxAccounts = Array.isArray(pxRes?.data) ? (pxRes.data as Array<Record<string, any>>) : [];
      for (const acct of pxAccounts) {
        const pxData = Array.isArray(acct.pixels?.data) ? (acct.pixels.data as Array<Record<string, any>>) : [];
        for (const px of pxData) {
          pixels.push({ id: String(px.id || ''), name: String(px.name || ''), page_id: String(page.id) });
        }
      }
    })
  );

  return {
    facebook_pages: pagesList.map((p) => ({
      id: String(p.id || ''),
      name: p.name,
      type: 'fb_page',
      permission: p.category || 'page',
      metadata: { category: p.category },
    })),
    instagram_accounts: instagramAccounts.map((ig) => ({
      id: String(ig.id || ''),
      name: ig.username || ig.name,
      type: 'ig_account',
      permission: 'admin',
      metadata: { followers: ig.followers_count, page_id: ig.page_id },
    })),
    ad_accounts: adsList.map((a) => ({
      id: String(a.id || ''),
      name: a.name,
      type: 'ad_account',
      permission: 'advertiser',
      metadata: { accountId: a.account_id, currency: a.currency },
    })),
    pixels: pixels.map((p) => ({
      id: p.id,
      name: p.name,
      type: 'pixel',
      permission: 'reader',
      metadata: { page_id: p.page_id },
    })),
  };
}

async function discoverLinkedin(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  // The former `q=organizationRoleAssignments` query is not a valid LinkedIn
  // API parameter and always failed. Org discovery goes through
  // organizationalEntityAcls filtered by the authenticated member, which is the
  // documented way for the Community Management API to list administered pages.
  const res = await requestProviderJson(
    'https://api.linkedin.com/v2/organizationalEntityAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=100',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
        'LinkedIn-Version': '202405',
      },
      timeoutMs: 12_000,
    }
  );
  if (res.status < 200 || res.status >= 300) return { error: `linkedin HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  const entries = Array.isArray(data.elements) ? (data.elements as Array<Record<string, any>>) : [];
  const organizations = entries
    .map((entry) => {
      const urn = String(entry.organizationalTarget ?? entry['organizationalTarget~'] ?? '');
      const id = urn.includes(':') ? urn.slice(urn.lastIndexOf(':') + 1) : urn;
      if (!id) return null;
      return {
        id,
        name: entry.name || entry.localizedName || urn,
        type: 'linkedin_page',
        // ACLs are the authority: this entry exists because this member holds
        // ADMINISTRATOR on the organization.
        permission: typeof entry.role === 'string' ? entry.role : 'ADMINISTRATOR',
        metadata: { urn },
      };
    })
    .filter(Boolean);
  return { linkedin_organizations: organizations };
}

async function discoverX(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const res = await requestProviderJson('https://api.twitter.com/2/users/me', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `x HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    x_accounts: [
      {
        id: data.data?.id,
        name: data.data?.name,
        type: 'x_account',
        permission: 'owner',
        metadata: { username: data.data?.username },
      },
    ],
  };
}

async function discoverTiktok(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const res = await requestProviderJson('https://open.tiktokapis.com/v2/user/info/', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `tiktok HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    tiktok_accounts: [
      {
        id: data.data?.user?.open_id,
        name: data.data?.user?.display_name || data.data?.user?.username,
        type: 'tiktok_account',
        permission: 'owner',
      },
    ],
  };
}

async function discoverPinterest(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const res = await requestProviderJson('https://api.pinterest.com/v5/boards?page_size=50', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `pinterest HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    pinterest_boards: (Array.isArray(data.items) ? data.items : []).map((b: any) => ({
      id: b.id,
      name: b.name,
      type: 'pinterest_board',
      permission: 'owner',
    })),
  };
}

async function discoverThreads(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  // Threads is its own Graph surface (graph.threads.net), not the Facebook or
  // Instagram Graph API. /me exposes the professional profile behind the token.
  const res = await requestProviderJson(
    'https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url',
    { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }, timeoutMs: 12_000 }
  );
  if (res.status < 200 || res.status >= 300) return { error: `threads HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  if (!data.id) return { error: 'threads returned no user id' };
  const handle = typeof data.username === 'string' ? data.username : null;
  return {
    threads_accounts: [
      {
        id: String(data.id),
        name: handle ? `@${handle}` : data.name || String(data.id),
        type: 'threads_account',
        permission: 'publish',
        metadata: { username: handle, profile_picture_url: data.threads_profile_picture_url ?? null },
      },
    ],
  };
}

async function discoverTelegram(integration: IntegrationRecord) {
  // Telegram has no OAuth. The operator stores a @BotFather bot token plus the
  // target chat; discovery proves both by calling getMe and getChat server-side,
  // so a stored token is never reported as a working channel without evidence.
  const secretRow = integration.secrets.find((s) => s.kind === 'bot_token');
  const chatRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'chat_id' },
  });
  if (!secretRow || !chatRow?.name) return { error: 'telegram credentials incomplete' };

  const botToken = decryptSecret(secretRow.ciphertext);
  const base = `https://api.telegram.org/bot${botToken}`;

  const me = await requestProviderJson(`${base}/getMe`, { method: 'GET', timeoutMs: 10_000 });
  const meData = (me.data ?? {}) as Record<string, any>;
  if (me.status < 200 || me.status >= 300 || meData.ok !== true || !meData.result?.id) {
    return { error: `telegram getMe failed (HTTP ${me.status})` };
  }
  const bot = meData.result as Record<string, any>;

  // getChat confirms the bot can actually see the destination AND its type.
  // A bot can resolve a chat it cannot post to, so the permission field records
  // the discovered type rather than asserting administrator rights.
  const chat = await requestProviderJson(`${base}/getChat?chat_id=${encodeURIComponent(chatRow.name)}`, {
    method: 'GET',
    timeoutMs: 10_000,
  }).catch(() => ({ status: 0, data: null }) as { status: number; data: unknown });
  const chatData = (chat.data ?? {}) as Record<string, any>;
  if (chat.status < 200 || chat.status >= 300 || chatData.ok !== true || !chatData.result?.id) {
    return {
      error: `telegram getChat failed (HTTP ${chat.status}) — the bot must be a member/administrator of ${chatRow.name}`,
      telegram_bots: [
        { id: String(bot.id), name: `@${bot.username ?? bot.first_name}`, type: 'telegram_bot', permission: 'unverified' },
      ],
    };
  }
  const target = chatData.result as Record<string, any>;
  return {
    telegram_bots: [
      {
        id: String(target.id),
        name: target.title || target.username || String(target.id),
        type: 'telegram_chat',
        permission: typeof target.type === 'string' ? target.type : 'channel',
        metadata: { bot_id: bot.id, bot_username: bot.username ?? null, chat_type: target.type ?? null },
      },
    ],
  };
}

async function discoverWordPress(integration: IntegrationRecord) {
  const siteUrlRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'site_url' },
  });
  const usernameRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'username' },
  });
  const secretRow = integration.secrets.find((s) => s.kind === 'application_password');
  if (!siteUrlRow?.name || !usernameRow?.name || !secretRow) {
    return { error: 'wordpress credentials incomplete' };
  }

  const siteUrl = validateWordpressSiteUrl(siteUrlRow.name);
  const username = usernameRow.name;
  const appPassword = decryptSecret(secretRow.ciphertext).replace(/\s/g, '');
  const auth = Buffer.from(`${username}:${appPassword}`).toString('base64');

  const res = await requestProviderJson(`${siteUrl}/wp-json/wp/v2/users/me`, {
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `wordpress HTTP ${res.status}` };
  const user = (res.data ?? {}) as Record<string, any>;
  return {
    wordpress_sites: [
      {
        id: siteUrl,
        name: siteUrl,
        type: 'wp_site',
        permission: user.roles?.[0] || 'user',
        metadata: { currentUserId: user.id, username: user.slug, roles: user.roles },
      },
    ],
  };
}

async function discoverShopify(integration: IntegrationRecord, accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const shopRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'shop' },
  });
  if (!shopRow?.name) return { error: 'shop domain missing' };
  const shopDomain = validateShopifyShopDomain(shopRow.name);
  const res = await requestProviderJson(`https://${shopDomain}/admin/api/2024-10/shop.json`, {
    headers: { 'X-Shopify-Access-Token': accessToken, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `shopify HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    shopify_stores: [
      {
        id: data.shop?.id?.toString(),
        name: data.shop?.name,
        type: 'shopify_store',
        permission: 'owner',
        metadata: { domain: data.shop?.domain, currency: data.shop?.currency, country: data.shop?.country },
      },
    ],
  };
}

async function discoverStripe(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const res = await requestProviderJson('https://api.stripe.com/v1/accounts', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `stripe HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    stripe_accounts: (Array.isArray(data.data) ? data.data : []).map((a: any) => ({
      id: a.id,
      name: a.business_profile?.name || a.id,
      type: 'stripe_account',
      permission: a.payouts_enabled ? 'owner' : 'reader',
      metadata: { country: a.country, defaultCurrency: a.default_currency },
    })),
  };
}

async function discoverHubspot(accessToken: string | null) {
  if (!accessToken) return { error: 'no access token' };
  const res = await requestProviderJson(`https://api.hubapi.com/oauth/v1/access-tokens/${encodeURIComponent(accessToken)}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `hubspot HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    hubspot_accounts: [
      {
        id: data.user_id?.toString() || data.hub_id?.toString(),
        name: data.user,
        type: 'hubspot_account',
        permission: 'owner',
        metadata: { hubId: data.hub_id, scopes: data.scopes },
      },
    ],
  };
}

async function discoverMailchimp(integration: IntegrationRecord) {
  const apiKeyRow = integration.secrets.find((s) => s.kind === 'api_key');
  const dcRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'server_prefix' },
  });
  if (!apiKeyRow || !dcRow?.name) return { error: 'mailchimp credentials incomplete' };
  const apiKey = decryptSecret(apiKeyRow.ciphertext);
  const dc = validateMailchimpServerPrefix(dcRow.name);
  const res = await requestProviderJson(`https://${dc}.api.mailchimp.com/3.0/lists`, {
    headers: { Authorization: `Basic ${Buffer.from(`any:${apiKey}`).toString('base64')}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `mailchimp HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    mailchimp_audiences: (Array.isArray(data.lists) ? data.lists : []).map((l: any) => ({
      id: l.id,
      name: l.name,
      type: 'mailchimp_audience',
      permission: 'owner',
      metadata: { memberCount: l.stats?.member_count },
    })),
  };
}

async function discoverSendgrid(integration: IntegrationRecord) {
  const apiKeyRow = integration.secrets.find((s) => s.kind === 'api_key');
  if (!apiKeyRow) return { error: 'sendgrid api key missing' };
  const apiKey = decryptSecret(apiKeyRow.ciphertext);
  const res = await requestProviderJson('https://api.sendgrid.com/v3/senders?limit=50', {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `sendgrid HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  return {
    sendgrid_sender_identities: (Array.isArray(data.senders) ? data.senders : []).map((s: any) => ({
      id: s.id?.toString(),
      name: s.nickname || s.from?.email,
      type: 'sendgrid_sender',
      permission: 'owner',
      metadata: { email: s.from?.email, verified: s.verified },
    })),
  };
}

/**
 * APILayer / AbstractAPI — list the account's subscriptions so the operator can
 * pick which REST endpoints ALO proxies. AbstractAPI exposes the account and its
 * active subscriptions under /v1/account. The api_key is passed as a query param.
 */
async function discoverApilayer(integration: IntegrationRecord) {
  const apiKeyRow = integration.secrets.find((s) => s.kind === 'api_key');
  if (!apiKeyRow) return { error: 'apilayer api key missing' };
  const apiKey = decryptSecret(apiKeyRow.ciphertext);
  const res = await requestProviderJson(
    `https://app.abstractapi.com/v1/account?api_key=${encodeURIComponent(apiKey)}`,
    { headers: { Accept: 'application/json' }, timeoutMs: 12_000 },
  );
  if (res.status < 200 || res.status >= 300) return { error: `apilayer HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  // AbstractAPI groups active products under subscriptions: [{ api_type, plan, status }]
  const subs = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  return {
    apilayer_products: subs
      .filter((s: any) => s && (s.status === 'active' || s.status === 'trialing'))
      .map((s: any, i: number) => ({
        id: String(s.api_type || s.product || `apilayer-${i}`),
        name: String(s.api_type || s.product || 'APILayer product'),
        type: 'apilayer_product',
        permission: 'owner',
        metadata: { plan: s.plan, status: s.status },
      })),
  };
}

/**
 * Infobip — list registered sender IDs / numbers via the /senders endpoint so the
 * operator can pick the outbound identity. The api_key is sent as
 * `Authorization: App <key>`. The base URL is a non-secret manual field, validated
 * through validateProviderDestination for SSRF safety (HTTPS, public DNS, no
 * redirects).
 */
async function discoverInfobip(integration: IntegrationRecord) {
  const apiKeyRow = integration.secrets.find((s) => s.kind === 'api_key');
  if (!apiKeyRow) return { error: 'infobip api key missing' };
  const baseUrlRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'base_url' },
  });
  if (!baseUrlRow?.name) return { error: 'infobip base url missing' };
  const apiKey = decryptSecret(apiKeyRow.ciphertext);
  const base = validateProviderDestination(baseUrlRow.name).toString().replace(/\/$/, '');
  const res = await requestProviderJson(`${base}/sms/1/senders`, {
    headers: { Authorization: `App ${apiKey}`, Accept: 'application/json' },
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `infobip HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  const senders = Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : [];
  return {
    infobip_senders: senders.map((s: any, i: number) => ({
      id: String(s.senderId || s.name || `infobip-sender-${i}`),
      name: String(s.senderId || s.name || 'Infobip sender'),
      type: 'infobip_sender',
      permission: 'owner',
      metadata: { country: s.country, type: s.type || 'sender' },
    })),
  };
}

/**
 * LiveKit Cloud — list existing rooms via the List Rooms admin endpoint so the
 * operator can pick which room a voice agent joins. The api_key/api_secret pair is
 * sent as HTTP Basic auth (LiveKit's standard admin auth). The base URL is a
 * non-secret manual field, validated through validateProviderDestination.
 */
async function discoverLivekit(integration: IntegrationRecord) {
  const apiKeyRow = integration.secrets.find((s) => s.kind === 'api_secret');
  const apiSecretRow = integration.secrets.find((s) => s.kind === 'api_secret');
  // api_key is non-secret (manualField secret:false) → stored as a manual_field resource.
  const apiKeyResource = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'api_key' },
  });
  if (!apiKeyResource?.name || !apiSecretRow) return { error: 'livekit api key/secret missing' };
  const baseUrlRow = await db.integrationResource.findFirst({
    where: { integrationId: integration.id, type: 'manual_field', resourceId: 'base_url' },
  });
  if (!baseUrlRow?.name) return { error: 'livekit base url missing' };
  const apiKey = apiKeyResource.name;
  const apiSecret = decryptSecret(apiSecretRow.ciphertext);
  const base = validateProviderDestination(baseUrlRow.name).toString().replace(/\/$/, '');
  // LiveKit's twirp ListRooms endpoint expects Basic auth with key:secret.
  const basic = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
  const res = await requestProviderJson(`${base}/twirp/livekit.RoomService/ListRooms`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({}),
    timeoutMs: 12_000,
  });
  if (res.status < 200 || res.status >= 300) return { error: `livekit HTTP ${res.status}` };
  const data = (res.data ?? {}) as Record<string, any>;
  const rooms = Array.isArray(data.rooms) ? data.rooms : [];
  return {
    livekit_rooms: rooms.map((r: any) => ({
      id: String(r.name || r.sid || ''),
      name: String(r.name || 'LiveKit room'),
      type: 'livekit_room',
      permission: 'admin',
      metadata: { sid: r.sid, numParticipants: r.numParticipants, createdAt: r.createdAt },
    })),
  };
}
