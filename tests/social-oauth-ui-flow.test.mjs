import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

const dashboard = read("src/app/dashboard/page.tsx");
const socialAccountsView = read("src/components/views/social-accounts-view.tsx");
const legacySocialView = read("src/components/alo/SocialView.tsx");
const callbackRoute = read("src/app/api/v1/integrations/[provider]/callback/route.ts");

/** The ids the dashboard can actually render — the allowlist a deep link needs. */
function viewIds() {
  const block = /const views: Record<ViewId, React\.LazyExoticComponent<React\.ComponentType>> = \{([\s\S]*?)\n\};/.exec(dashboard);
  assert.ok(block, "the `views` registry must exist in src/app/dashboard/page.tsx");
  return [...block[1].matchAll(/^\s*'?([a-z-]+)'?:/gm)].map((m) => m[1]);
}

test("the dashboard reads ?view= and refuses ids it cannot render", () => {
  // Every redirect into the dashboard carries ?view=…; before this, nothing read
  // it, so the OAuth callback and the legacy social link both landed on the
  // default view.
  assert.match(dashboard, /new URLSearchParams\(window\.location\.search\)\.get\("view"\)/);
  assert.match(
    dashboard,
    /Object\.prototype\.hasOwnProperty\.call\(views, requested\)/,
    "an unknown ?view= must be ignored, not passed to setActiveView",
  );
  assert.match(dashboard, /setActiveView\(requested as ViewId\)/);
});

test("every view target used by a redirect is a real view id", () => {
  const ids = new Set(viewIds());
  assert.ok(ids.size > 10, `expected the registry to list many views, found ${ids.size}`);

  // Collect `<path>/dashboard?view=<id>` out of source and check each one.
  const redirects = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(?:ts|tsx)$/.test(entry)) {
        for (const match of readFileSync(full, "utf8").matchAll(/\/dashboard\?view=([a-z-]+)/g)) {
          redirects.add(match[1]);
        }
      }
    }
  };
  walk(path.join(root, "src"));

  assert.ok(redirects.size > 0, "expected at least one /dashboard?view= redirect in src/");
  for (const id of redirects) {
    assert.ok(ids.has(id), `a redirect targets ?view=${id}, which the dashboard cannot render`);
  }
});

test("the OAuth callback returns to the social-accounts surface", () => {
  // The callback redirects here whenever it is not a popup completion — blocked
  // popups, cancelled consent, expired state. Sending the operator to a view
  // that does not hold the Connect button loses the flow.
  assert.match(callbackRoute, /const redirectBase = '\/dashboard\?view=social-accounts';/);
});

test("the Connect button opens a popup inside the click gesture", () => {
  // Opening after an await is what browsers block, so the order matters: the
  // popup must exist before the authorize request is made.
  const handler = /const startAuthorization = async[\s\S]*?\n  \};/.exec(socialAccountsView);
  assert.ok(handler, "startAuthorization must exist");
  const body = handler[0];
  const popupAt = body.indexOf('window.open("about:blank"');
  const fetchAt = body.indexOf("/authorize");
  assert.ok(popupAt > -1, "the popup must be opened with window.open");
  assert.ok(fetchAt > -1, "the authorize endpoint must be called");
  assert.ok(
    popupAt < fetchAt,
    "window.open must run BEFORE the authorize request, or the popup is blocked",
  );
});

test("popup completion is accepted only from the expected origin, popup and state", () => {
  // The callback posts { type: 'alo-oauth-complete', state_id, status }. A page
  // that accepted it from any origin or for any state would let another tab
  // mark a connection as returned.
  const handler = /const onMessage = \(event: MessageEvent\) => \{[\s\S]*?\n      \};/.exec(socialAccountsView);
  assert.ok(handler, "the postMessage listener must exist");
  const body = handler[0];
  assert.match(body, /event\.origin !== expectedOrigin/, "must reject a foreign origin");
  assert.match(body, /event\.source !== popup/, "must reject a message from another window");
  assert.match(body, /event\.data\.type !== "alo-oauth-complete"/, "must require the completion type");
  assert.match(body, /event\.data\?\.state_id !== stateId/, "must reject a stale or forged state");
});

test("the callback page posts to the opener with a fixed origin and no HTML injection", () => {
  const popup = /function popupCompletion\([\s\S]*?\n\}/.exec(callbackRoute);
  assert.ok(popup, "popupCompletion must exist");
  const body = popup[0];
  assert.match(body, /window\.opener\.postMessage/, "the popup must notify the opener");
  assert.match(body, /JSON\.stringify\(origin\)/, "postMessage must carry an explicit target origin");
  assert.match(body, /replace\(\/<\/g, '\\\\u003c'\)|replace\(\/<\/g, "\\\\u003c"\)/, "the payload must be escaped against HTML injection");
});

test("an unsupported platform cannot present a working Connect button", () => {
  // The legacy view renders every platform; only OAuth-capable ones may enable
  // the button, otherwise a card advertises a flow that returns 400.
  assert.match(legacySocialView, /disabled=\{!p\.oauth_supported\}/);
  assert.match(legacySocialView, /No OAuth available/);
});

test("the canonical view disables Connect when the provider has no credentials", () => {
  // A configured-provider check must gate the button; otherwise clicking Connect
  // produces a 503 not_configured after opening a blank popup.
  assert.match(socialAccountsView, /!provider\.configured \?/);
  assert.match(socialAccountsView, /Credentials missing/);
});

test("a blocked popup keeps the operator on the dashboard and says so", () => {
  // The fallback used to navigate away silently; the message must be surfaced.
  assert.match(
    socialAccountsView,
    /Your browser blocked the sign-in window/,
    "the blocked-popup path must explain itself",
  );
});

test("the social view does not claim OAuth for platforms that cannot do it", () => {
  // The header used to render a fixed "OAuth + PKCE" badge across all 11
  // platforms, and the per-card button says "No OAuth available" for the rest.
  // Those two statements contradicted each other on the same screen.
  assert.doesNotMatch(
    legacySocialView,
    /<ShieldCheck className="h-3 w-3 mr-1" \/> OAuth \+ PKCE/,
    "the header must derive the count instead of hardcoding the claim",
  );
  assert.match(legacySocialView, /list\.filter\(\(p\) => p\.oauth_supported\)\.length/);
  assert.match(legacySocialView, /oauthSupported\} of \$\{list\.length\} support OAuth/);
});

test("the social view never invents a provider status it cannot receive", () => {
  // /api/social emits `integration.status` or the literal "not_connected".
  // A branch on any other value is dead code that would mislead an operator.
  assert.doesNotMatch(legacySocialView, /p\.provider_status === "not_configured"/);
});

test("the social view reports how many OAuth platforms still need work", () => {
  assert.match(
    legacySocialView,
    /list\.filter\(\(p\) => p\.oauth_supported && !p\.provider_verified\)\.length/,
  );
  assert.match(legacySocialView, /are not provider-verified yet/);
});
