import assert from "node:assert/strict";
import test from "node:test";
import { openVotes } from "../scripts/local-db.mjs";
import { voteOptions } from "../vote-options.mjs";
import worker from "../workers/votes/worker.mjs";

const origin = "https://radar.test";
const first = crypto.randomUUID(), second = crypto.randomUUID();
const [agiA, agiB] = voteOptions.agi;
const [asiA] = voteOptions.asi;
const empty = { choice: null, counts: null };
const noYear = { year: null, count: 0, median: null };
const forecasts = { agi: noYear, asi: noYear };

function setup(t) {
  const { DB, close } = openVotes(":memory:");
  t.after(close);
  const env = { DB, ALLOWED_ORIGINS: "https://another.test, " + origin };
  function send(body, headers = {}, method = "POST", path = "/votes") {
    const request = new Request("https://votes.test" + path, {
      method, headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    return worker.fetch(request, env);
  }
  async function vote(token, target, choice) {
    const reply = await send({ token, target, choice });
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get("Cache-Control"), "no-store");
    assert.equal(reply.headers.get("Access-Control-Allow-Origin"), origin);
    return reply.json();
  }
  return { env, send, vote };
}

test("each definition ballot is independent, repeatable and reversible", async t => {
  const { vote } = setup(t);
  assert.deepEqual(await vote(first), { agi: empty, asi: empty, forecasts });
  const original = await vote(first, "agi", agiA);
  assert.deepEqual(original.asi, empty);
  assert.deepEqual(original.agi.counts, Object.fromEntries(voteOptions.agi.map(id => [id, Number(id === agiA)])));
  const retries = await Promise.all([first, first.toUpperCase()].map(token => vote(token, "agi", agiA)));
  for (const retry of retries) assert.deepEqual(retry, original);
  assert.deepEqual(await vote(second), { agi: empty, asi: empty, forecasts });
  assert.equal((await vote(second, "agi", agiA)).agi.counts[agiA], 2);
  const changed = await vote(first, "agi", agiB);
  assert.equal(changed.agi.choice, agiB);
  assert.equal(changed.agi.counts[agiA], 1);
  assert.equal(changed.agi.counts[agiB], 1);
  const both = await vote(first, "asi", asiA);
  assert.deepEqual(both.agi, changed.agi);
  assert.equal(both.asi.choice, asiA);
  assert.equal((await vote(first)).asi.counts[asiA], 1);
  assert.deepEqual((await vote(second)).asi, empty);
  for (let repeat = 0; repeat < 2; repeat++) {
    assert.deepEqual(await vote(first, "agi", null), { agi: empty, asi: both.asi, forecasts });
  }
  assert.deepEqual(await vote(second), original);
  assert.deepEqual(await vote(first, "asi", null), { agi: empty, asi: empty, forecasts });
});

test("origin, method, content and option checks keep invalid writes out", async t => {
  const { send, vote } = setup(t);
  const valid = { token: first, target: "agi", choice: agiA };
  const preflight = await send(undefined, {}, "OPTIONS");
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "POST");
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal((await send(undefined, {}, "GET")).status, 405);
  assert.equal((await send(valid, {}, "POST", "/other")).status, 404);
  assert.equal((await send(valid, { Origin: "https://unknown.test" })).status, 403);
  assert.equal((await send(valid, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await send("x".repeat(513))).status, 413);
  for (const invalid of [
    "bad JSON", null, [], {}, { ...valid, token: "invalid" }, { ...valid, email: "extra" },
    { ...valid, target: "year" }, { ...valid, choice: "not-an-option" }, { ...valid, choice: 2028 },
    { ...valid, choice: asiA },
    { token: first, target: "asi" }, { token: first, choice: agiA },
  ]) {
    assert.equal((await send(invalid)).status, 400);
  }
  assert.deepEqual(await vote(first), { agi: empty, asi: empty, forecasts });
});

test("throttle writes by a temporary bucket even across tokens, never record raw credentials", async t => {
  const { env, send, vote } = setup(t);
  let now = 120000;
  t.mock.method(Date, "now", () => now);
  const address = "192.0.2.73";
  const headers = { "CF-Connecting-IP": address };
  const ballot = { token: first, target: "agi", choice: agiA };
  for (let i = 0; i < 30; i++) assert.equal((await send(ballot, headers)).status, 200);
  assert.equal((await send({ ...ballot, token: second }, headers)).status, 429);
  assert.equal((await send({ token: first }, headers)).status, 200);
  assert.deepEqual((await vote(second)).agi, empty);
  const rows = async table => (await env.DB.prepare("SELECT * FROM " + table).bind().all()).results;
  const stored = JSON.stringify([await rows("definition_votes"), await rows("vote_limits")]);
  assert(!stored.includes(first) && !stored.includes(address));
  now += 60000;
  await worker.scheduled({}, env);
  assert.equal((await rows("vote_limits")).length, 0);
  assert.equal((await send({ ...ballot, token: second }, headers)).status, 200);
  assert.equal((await vote(first)).agi.counts[agiA], 2);
});

test("a database failure never confirms a vote", async t => {
  const { env, send } = setup(t);
  env.DB = null;
  assert.equal((await send({ token: first, target: "agi", choice: agiA })).status, 503);
});
