import { voteOptions } from "../../vote-options.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxWritesPerMinute = 30;
const forecastTargets = ["agi", "asi"];

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function valid(data) {
  if (!data || typeof data.token !== "string" || !uuid.test(data.token)) return false;
  const keys = Object.keys(data);
  if (keys.length === 1) return true;
  if (keys.length === 2 && keys.includes("forecasts")) {
    const years = data.forecasts;
    if (!years || typeof years !== "object" || Array.isArray(years)) return false;
    return Object.keys(years).length > 0 && Object.entries(years).every(([target, year]) =>
      forecastTargets.includes(target) && (year === null || (Number.isInteger(year) && year >= 1000 && year <= 9999)));
  }
  return keys.length === 3 && keys.includes("target") && keys.includes("choice")
    && (data.target === "agi" || data.target === "asi")
    && (data.choice === null || voteOptions[data.target].includes(data.choice));
}

// The counter and vote have separate keys. Rotate the former every minute.
async function allowWrite(db, address, token) {
  const minute = Math.floor(Date.now() / 60000);
  const bucket = await digest(`limit:${minute}:${address || token}`);
  const row = await db.prepare(`
    INSERT INTO vote_limits (bucket, expires_at, hits) VALUES (?, ?, 1)
    ON CONFLICT(bucket) DO UPDATE SET hits = hits + 1 WHERE hits < ?
    RETURNING hits
  `).bind(bucket, (minute + 1) * 60000, maxWritesPerMinute).first();
  return Boolean(row);
}

async function ballot(db, voter) {
  // A single query keeps the selection and its totals consistent during changes.
  const { results } = await db.prepare(`
    SELECT target, choice, COUNT(*) AS n, MAX(voter = ?) AS mine
    FROM definition_votes
    WHERE target IN (SELECT target FROM definition_votes WHERE voter = ?)
    GROUP BY target, choice
  `).bind(voter, voter).all();
  const result = {};
  for (const target of ["agi", "asi"]) {
    const ids = voteOptions[target];
    const rows = results.filter(row => row.target === target && ids.includes(row.choice));
    const choice = rows.find(row => row.mine)?.choice ?? null;
    const counts = choice ? Object.fromEntries(ids.map(id => [id, 0])) : null;
    if (counts) for (const row of rows) counts[row.choice] = row.n;
    result[target] = { choice, counts };
  }
  return result;
}

async function saveYears(db, voter, years) {
  // Update only submitted keys. An explicit null withdraws that year.
  const assignments = forecastTargets.filter(target => Object.hasOwn(years, target))
    .map(target => `${target} = excluded.${target}`);
  await db.prepare(`
    INSERT INTO year_forecasts (voter, agi, asi) VALUES (?, ?, ?)
    ON CONFLICT(voter) DO UPDATE SET ${assignments.join(", ")}
  `).bind(voter, years.agi ?? null, years.asi ?? null).run();
  if (Object.values(years).every(year => year === null)) {
    await db.prepare("DELETE FROM year_forecasts WHERE voter = ? AND agi IS NULL AND asi IS NULL")
      .bind(voter).run();
  }
}

// One snapshot for both questions. Only read aggregates for answered questions.
// The ordered indexes allow selecting just the middle year or the two middle years.
const yearQuery = `
  WITH agi_total AS (SELECT COUNT(*) AS n FROM year_forecasts WHERE agi IS NOT NULL),
       asi_total AS (SELECT COUNT(*) AS n FROM year_forecasts WHERE asi IS NOT NULL)
  ${forecastTargets.map(target => `
    SELECT '${target}' AS target, ${target} AS year,
      (SELECT n FROM ${target}_total) AS count,
      CASE WHEN (SELECT n FROM ${target}_total) >= 5 THEN (
        SELECT AVG(${target}) FROM (
          SELECT ${target} FROM year_forecasts WHERE ${target} IS NOT NULL ORDER BY ${target}
          LIMIT 2 - (SELECT n FROM ${target}_total) % 2
          OFFSET ((SELECT n FROM ${target}_total) - 1) / 2
        )
      ) END AS median
    FROM year_forecasts WHERE voter = ? AND ${target} IS NOT NULL
  `).join(" UNION ALL ")}`;

async function forecasts(db, voter) {
  const { results } = await db.prepare(yearQuery).bind(voter, voter).all();
  const summary = {
    agi: { year: null, count: 0, median: null },
    asi: { year: null, count: 0, median: null },
  };
  for (const { target, year, count, median } of results) summary[target] = { year, count, median };
  return summary;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/votes" || url.search) return new Response(null, { status: 404 });
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim());
    if (!origin || !allowed.includes(origin)) return new Response(null, { status: 403 });
    const headers = { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Cache-Control": "no-store" };
    const fail = status => new Response(null, { status, headers });
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        ...headers, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type",
      } });
    }
    if (request.method !== "POST") return fail(405);
    const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return fail(415);

    let data;
    try {
      // Bound chunked requests even if Content-Length is missing.
      const reader = request.body?.getReader();
      if (!reader) return fail(400);
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 512) { await reader.cancel(); return fail(413); }
        chunks.push(value);
      }
      data = JSON.parse(await new Blob(chunks).text());
    } catch { return fail(400); }
    if (!valid(data)) return fail(400);

    try {
      const token = data.token.toLowerCase();
      const voter = await digest("voter:" + token);
      const forecaster = await digest("forecast:" + token);
      const { target, choice } = data;
      if (target || data.forecasts) {
        if (!await allowWrite(env.DB, request.headers.get("CF-Connecting-IP"), token)) return fail(429);
        if (data.forecasts) {
          await saveYears(env.DB, forecaster, data.forecasts);
        } else if (choice === null) {
          await env.DB.prepare("DELETE FROM definition_votes WHERE voter = ? AND target = ?")
            .bind(voter, target).run();
        } else {
          await env.DB.prepare(`
            INSERT INTO definition_votes(voter, target, choice) VALUES (?, ?, ?)
            ON CONFLICT(voter, target) DO UPDATE SET choice = excluded.choice
          `).bind(voter, target, choice).run();
        }
      }
      const results = await ballot(env.DB, voter);
      results.forecasts = await forecasts(env.DB, forecaster);
      return Response.json(results, { headers });
    } catch { return fail(503); }
  },

  async scheduled(_event, env) {
    await env.DB.prepare("DELETE FROM vote_limits WHERE expires_at <= ?").bind(Date.now()).run();
  },
};
