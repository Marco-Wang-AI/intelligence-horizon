export const ACTIONS = ["page_view", "radar_select", "source_open", "avatar_open", "avatar_copy_success", "avatar_download_click", "vote_cta", "survey_open"];
export const SOURCES = ["x", "xiaohongshu", "wechat_moments", "search", "referral", "direct_unknown", "other_campaign"];
export const CAMPAIGNS = ["avatar_round_2_2026_08", "research_pulse_2026_09", "none", "other"];

export function measurementBlocked(url, nav = {}) {
  const params = url.searchParams;
  return !["http:", "https:"].includes(url.protocol) || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    || params.has("test") || params.get("internal_test") === "1" || params.get("utm_source") === "internal_test"
    || params.get("analytics") === "off" || nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

export function attribution(url, referrer = "") {
  const raw = (url.searchParams.get("utm_source") || "").toLowerCase();
  const aliases = { twitter: "x", x: "x", xhs: "xiaohongshu", xiaohongshu: "xiaohongshu", wechat: "wechat_moments", wechat_moments: "wechat_moments", moments: "wechat_moments" };
  let source = raw ? aliases[raw] || "other_campaign" : "direct_unknown";
  if (!raw && referrer) {
    try {
      const host = new URL(referrer).hostname;
      if (host === url.hostname) source = "direct_unknown";
      else if (/(^|\.)(x\.com|twitter\.com|t\.co)$/.test(host)) source = "x";
      else if (/(^|\.)(xiaohongshu\.com|xhslink\.com)$/.test(host)) source = "xiaohongshu";
      else if (/(^|\.)(google\.com|bing\.com|baidu\.com)$/.test(host)) source = "search";
      else source = "referral";
    } catch { /* Invalid referrers remain unknown. */ }
  }
  const campaign = url.searchParams.get("utm_campaign") || "none";
  return { source, campaign: CAMPAIGNS.includes(campaign) ? campaign : "other" };
}

export function createTracker({ endpoint, pageId, context, send, language }) {
  const sent = new Set();
  let chain = Promise.resolve();
  return {
    enabled: Boolean(endpoint),
    track(event) {
      if (!endpoint || !ACTIONS.includes(event) || sent.has(event)) return chain;
      sent.add(event);
      const payload = { pageId, event, ...context, language: language() === "zh" ? "zh" : "en" };
      // Serial delivery establishes page_view before downstream actions without delaying navigation.
      chain = chain.then(() => send(endpoint, payload)).catch(() => { sent.delete(event); });
      return chain;
    },
  };
}

const earlyActions = new Set();
async function initialize() {
  const url = new URL(location.href);
  if (measurementBlocked(url, navigator)) return;
  try {
    const config = await fetch(new URL("./data/analytics-config.json", import.meta.url), { cache: "no-store" }).then((r) => r.json());
    if (!config.endpoint) return;
    const endpoint = new URL(config.endpoint);
    if (endpoint.protocol !== "https:") return;
    const tracker = createTracker({
      endpoint: endpoint.href, pageId: crypto.randomUUID(), context: attribution(url, document.referrer),
      language: () => document.documentElement.lang.startsWith("zh") ? "zh" : "en",
      send: async (target, data) => {
        const response = await fetch(target, { method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "text/plain" }, credentials: "omit", keepalive: true, referrerPolicy: "no-referrer" });
        if (!response.ok) throw new Error("Collection unavailable");
      },
    });
    window.radarAnalytics = tracker;
    document.dispatchEvent(new Event("radar-analytics-ready"));
    tracker.track("page_view");
    for (const event of earlyActions) tracker.track(event);
    earlyActions.clear();
  } catch { /* Measurement must never block the radar. */ }
}
if (typeof window !== "undefined") {
  window.radarAnalytics = { enabled: false, track(event) { if (ACTIONS.includes(event)) earlyActions.add(event); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
}
