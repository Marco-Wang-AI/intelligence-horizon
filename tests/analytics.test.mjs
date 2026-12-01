import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { measurementBlocked, attribution, createTracker } from "../analytics.js";
import worker from "../workers/analytics/worker.mjs";

export function testEnvironment() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../workers/analytics/schema.sql", import.meta.url), "utf8"));
  const DB = { prepare(sql) {
    let values = [];
    return { bind(...args) { values = args; return this; },
      async all() { return { results: db.prepare(sql).all(...values) }; },
      async first() { return db.prepare(sql).get(...values) || null; },
      async run() { return db.prepare(sql).run(...values); },
    };
  } };
  return { db, DB, REPORT_TOKEN: "local-test-only", ALLOWED_ORIGINS: "https://radar.test" };
}
const payload = (event = "page_view") => ({ pageId: "12345678-1234-4123-8123-123456789abc", event, source: "x", campaign: "research_pulse_2026_09", language: "zh" });
const collect = (env, data, origin = "https://radar.test") => worker.fetch(new Request("https://collector.test/collect", { method: "POST", headers: { Origin: origin }, body: JSON.stringify(data) }), env);
test("attribution keeps only coarse allowlisted values", () => {
  assert.deepEqual(attribution(new URL("https://radar.test/?utm_source=twitter&utm_campaign=private-email@example.com")), { source: "x", campaign: "other" });
  assert.equal(attribution(new URL("https://radar.test"), "https://t.co/secret").source, "x");
  assert.equal(attribution(new URL("https://radar.test"), "https://not-t.co.evil.test").source, "referral");
});
test("local, internal, DNT and GPC traffic is excluded", () => {
  for (const path of ["http://localhost", "http://127.0.0.1", "file:///tmp/index.html", "https://radar.test/?test", "https://radar.test/?internal_test=1", "https://radar.test/?utm_source=internal_test", "https://radar.test/?analytics=off"]) assert.equal(measurementBlocked(new URL(path)), true);
  assert.equal(measurementBlocked(new URL("https://radar.test"), { globalPrivacyControl: true }), true);
  assert.equal(measurementBlocked(new URL("https://radar.test"), { doNotTrack: "1" }), true);
  assert.equal(measurementBlocked(new URL("https://radar.test")), false);
});
test("client serializes and deduplicates actions", async () => {
  const calls = [];
  const tracker = createTracker({ endpoint: "https://collector.test/collect", pageId: payload().pageId, context: attribution(new URL("https://radar.test")), language: () => "zh", send: async (_, body) => { calls.push(body.event); } });
  tracker.track("page_view"); tracker.track("avatar_open"); tracker.track("avatar_open"); await tracker.track("survey_open");
  assert.deepEqual(calls, ["page_view", "avatar_open", "survey_open"]);
});
test("collector persists actions, authenticates reports and preserves funnel meaning", async () => {
  const env = testEnvironment();
  assert.equal((await collect(env, payload("survey_open"))).status, 409);
  for (const name of ["page_view", "avatar_open", "avatar_open", "survey_open"]) assert.equal((await collect(env, payload(name))).status, 204);
  assert.equal((await collect(env, { ...payload(), email: "private" })).status, 400);
  assert.equal((await collect(env, payload(), "https://evil.test")).status, 403);
  assert.equal((await collect(env, { ...payload(), event: "survey_completed" })).status, 400);
  assert.equal((await worker.fetch(new Request("https://collector.test/report"), env)).status, 401);
  // The reports use an exclusive end, including when events share a millisecond.
  const end = new Date(Date.now() + 1).toISOString();
  const report = await worker.fetch(new Request(`https://collector.test/report?end=${end}`, { headers: { Authorization: "Bearer local-test-only" } }), env).then((r) => r.json());
  assert.equal(report.rows[0].page_views, 1); assert.equal(report.rows[0].avatar_open, 1); assert.equal(report.rows[0].avatar_then_survey, 1);
  assert.equal(report.surveyCompletion, "unavailable");
  assert.equal((await collect(env, { ...payload(), padding: "x".repeat(2000) })).status, 413);
  env.db.close();
});
test("later-period survey actions are excluded and old data expires", async () => {
  const env = testEnvironment();
  await collect(env, payload()); await collect(env, payload("survey_open"));
  env.db.prepare("UPDATE actions SET received_at = ? WHERE event = 'page_view'").run(Date.now() - 10000);
  const end = new Date(Date.now() - 5000).toISOString();
  const report = await worker.fetch(new Request(`https://collector.test/report?end=${end}`, { headers: { Authorization: "Bearer local-test-only" } }), env).then((r) => r.json());
  assert.equal(report.rows[0].survey_open, 0);
  env.db.prepare("UPDATE actions SET received_at = 0").run(); await worker.scheduled({}, env);
  assert.equal(env.db.prepare("SELECT COUNT(*) AS n FROM actions").get().n, 0);
  env.db.close();
});
