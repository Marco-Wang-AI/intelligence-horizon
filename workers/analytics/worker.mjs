import { ACTIONS, SOURCES, CAMPAIGNS } from "../../analytics.js";

export const REPORT_SQL = `
WITH pages AS (
  SELECT page_id, source, campaign, received_at FROM actions
  WHERE event = 'page_view' AND received_at >= ? AND received_at < ?
), flags AS (
  SELECT p.page_id, p.source, p.campaign,
    MAX(a.event = 'avatar_open') AS avatar_open,
    MAX(a.event = 'survey_open') AS survey_open,
    MAX(a.event = 'source_open') AS source_open,
    MAX(a.event = 'avatar_download_click') AS download_click,
    MAX(a.event = 'avatar_copy_success') AS copy_success,
    MAX(a.event = 'radar_select') AS radar_select,
    MAX(a.event = 'vote_cta') AS vote_cta,
    MIN(CASE WHEN a.event = 'avatar_open' THEN a.received_at END) AS avatar_at,
    MIN(CASE WHEN a.event = 'survey_open' THEN a.received_at END) AS survey_at
  FROM pages p LEFT JOIN actions a ON p.page_id = a.page_id AND a.received_at >= p.received_at AND a.received_at < ?
  GROUP BY p.page_id
)
SELECT source, campaign, COUNT(*) AS page_views,
  SUM(avatar_open) AS avatar_open, SUM(survey_open) AS survey_open,
  SUM(source_open) AS source_open, SUM(download_click) AS download_click,
  SUM(copy_success) AS copy_success, SUM(radar_select) AS radar_select, SUM(vote_cta) AS vote_cta,
  SUM(CASE WHEN survey_at >= avatar_at THEN 1 ELSE 0 END) AS avatar_then_survey
FROM flags GROUP BY source, campaign ORDER BY page_views DESC`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/report" && request.method === "GET") {
      if (!env.REPORT_TOKEN || request.headers.get("Authorization") !== `Bearer ${env.REPORT_TOKEN}`) return new Response("Unauthorized", { status: 401 });
      const end = url.searchParams.has("end") ? Date.parse(url.searchParams.get("end")) : Date.now();
      const start = url.searchParams.has("start") ? Date.parse(url.searchParams.get("start")) : end - 7 * 86400000;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 30 * 86400000) return new Response("Invalid range (max 30 days)", { status: 400 });
      const { results } = await env.DB.prepare(REPORT_SQL).bind(start, end, end).all();
      return Response.json({ start, end, unit: "page_view_not_unique_person", surveyCompletion: "unavailable", rows: results }, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname !== "/collect") return new Response("Not found", { status: 404 });
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
    if (!origin || !allowed.includes(origin)) return new Response("Forbidden", { status: 403 });
    const headers = { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Cache-Control": "no-store" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" } });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers });
    // A bounded stream also handles chunked requests with no Content-Length.
    const reader = request.body?.getReader();
    if (!reader) return new Response("Missing body", { status: 400, headers });
    let size = 0;
    const chunks = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) { await reader.cancel(); return new Response("Too large", { status: 413, headers }); }
      chunks.push(value);
    }
    let data;
    try { data = JSON.parse(await new Blob(chunks).text()); } catch { return new Response("Invalid JSON", { status: 400, headers }); }
    if (!data || typeof data !== "object" || Object.keys(data).some((key) => !["pageId", "event", "source", "campaign", "language"].includes(key))
      || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(data.pageId)
      || !ACTIONS.includes(data.event) || !SOURCES.includes(data.source) || !CAMPAIGNS.includes(data.campaign) || !["zh", "en"].includes(data.language)) {
      return new Response("Invalid event", { status: 400, headers });
    }
    if (data.event !== "page_view") {
      const page = await env.DB.prepare("SELECT source, campaign, received_at FROM actions WHERE page_id = ? AND event = 'page_view'").bind(data.pageId).first();
      if (!page || page.source !== data.source || page.campaign !== data.campaign || Date.now() - page.received_at > 86400000) return new Response("Page context missing or expired", { status: 409, headers });
    }
    await env.DB.prepare("INSERT OR IGNORE INTO actions(page_id,event,source,campaign,language,received_at) VALUES(?,?,?,?,?,?)")
      .bind(data.pageId, data.event, data.source, data.campaign, data.language, Date.now()).run();
    return new Response(null, { status: 204, headers });
  },
  async scheduled(_event, env) {
    await env.DB.prepare("DELETE FROM actions WHERE received_at < ?").bind(Date.now() - 30 * 86400000).run();
  },
};
