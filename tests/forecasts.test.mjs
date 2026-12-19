import assert from "node:assert/strict";
import test from "node:test";
import { openVotes } from "../scripts/local-db.mjs";
import { voteOptions } from "../vote-options.mjs";
import worker from "../workers/votes/worker.mjs";

const origin = "https://radar.test";
const empty = { year: null, count: 0, median: null };
const one = year => ({ year, count: 1, median: null });

function setup(t) {
  const { DB, close } = openVotes(":memory:");
  t.after(close);
  async function request(token, fields = {}, expected = 200, headers = {}) {
    const req = new Request("https://votes.test/votes", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ token, ...fields }),
    });
    const response = await worker.fetch(req, { DB, ALLOWED_ORIGINS: origin });
    assert.equal(response.status, expected);
    if (expected === 200) return response.json();
  }
  const forecast = async (token, forecasts) => (await request(token, { forecasts })).forecasts;
  return { DB, request, forecast };
}

test("saving, revising and withdrawing years keeps definition votes and identifiers separate", async t => {
  const { DB, request, forecast } = setup(t);
  const token = crypto.randomUUID();
  assert.deepEqual(await forecast(token), { agi: empty, asi: empty });
  const definition = { target: "agi", choice: voteOptions.agi[1] };
  const ballot = await request(token, definition);
  assert.deepEqual(await forecast(token, { asi: 2033 }), { agi: empty, asi: one(2033) });
  const pair = { agi: one(2028), asi: one(2033) };
  assert.deepEqual(await forecast(token, { agi: 2028 }), pair);
  assert.deepEqual(await forecast(token.toUpperCase(), { agi: 2028, asi: 2033 }), pair);
  const stored = DB.prepare("SELECT voter FROM year_forecasts").bind().first().voter;
  assert.notEqual(stored, token);
  assert.notEqual(stored, DB.prepare("SELECT voter FROM definition_votes").bind().first().voter);
  assert.deepEqual((await request(token)).agi, ballot.agi);
  assert.deepEqual((await request(token, { target: "agi", choice: null })).forecasts, pair);
  assert.deepEqual(await forecast(token, { agi: 2030, asi: 2038 }), { agi: one(2030), asi: one(2038) });
  assert.deepEqual(await forecast(token, { asi: null }), { agi: one(2030), asi: empty });
  assert.deepEqual(await forecast(token, { agi: null, asi: 2041 }), { agi: empty, asi: one(2041) });
  assert.deepEqual(await forecast(token, { asi: null }), { agi: empty, asi: empty });
  assert.deepEqual(await forecast(token, { asi: null, agi: null }), { agi: empty, asi: empty });
  assert.equal(DB.prepare("SELECT COUNT(*) AS n FROM year_forecasts").bind().first().n, 0);
});

test("medians use distinct browsers per question, gate at five, and update on changes", async t => {
  const { forecast } = setup(t);
  const users = Array.from({ length: 7 }, () => crypto.randomUUID());
  const years = [2043, 2028, 2027, 2029, 2028, 2031];
  for (let i = 0; i < 4; i++) {
    const answer = await forecast(users[i], { agi: years[i], asi: 2050 });
    assert.deepEqual(answer.agi, { year: years[i], count: i + 1, median: null });
  }
  const fifth = await forecast(users[4], { agi: years[4] });
  assert.deepEqual(fifth, { agi: { year: 2028, count: 5, median: 2028 }, asi: empty });
  await forecast(users[5], { agi: years[5], asi: 2090 });
  assert.deepEqual(await forecast(users[0]), {
    agi: { year: 2043, count: 6, median: 2028.5 },
    asi: { year: 2050, count: 5, median: 2050 },
  });
  assert.deepEqual(await forecast(users[6]), { agi: empty, asi: empty });
  const updated = await forecast(users[0], { agi: 2026, asi: null });
  assert.deepEqual(updated, { agi: { year: 2026, count: 6, median: 2028 }, asi: empty });
  assert.deepEqual((await forecast(users[1])).asi, { year: 2050, count: 4, median: null });
  await forecast(users[1], { agi: null });
  await forecast(users[2], { agi: null });
  assert.deepEqual((await forecast(users[0])).agi, { year: 2026, count: 4, median: null });
});

test("one invalid field rejects the entire request, with no partial update", async t => {
  const { request, forecast } = setup(t);
  const user = crypto.randomUUID();
  const pair = { agi: one(1000), asi: one(9999) };
  assert.deepEqual(await forecast(user, { agi: 1000, asi: 9999 }), pair);
  for (const forecasts of [
    null, 2029, [], {}, { agi: 999 }, { asi: 10000 }, { agi: 2032.5 }, { asi: "2030" },
    { agi: 2030, asi: false }, { agi: null, asi: {} }, { agi: 2040, other: 2000 }, { agi: [] },
  ]) {
    await request(user, { forecasts }, 400);
  }
  await request(user, { forecasts: { agi: 2050 }, target: "agi", choice: voteOptions.agi[0] }, 400);
  await request(user, { forecasts: { agi: 2050 } }, 403, { Origin: "https://other.test" });
  assert.deepEqual(await forecast(user), pair);
  assert.equal((await request(user)).agi.choice, null);
});

test("forecasts and definitions share the existing write rate limit", async t => {
  t.mock.method(Date, "now", () => 120000);
  const { request, forecast } = setup(t);
  const user = crypto.randomUUID();
  await request(user, { target: "asi", choice: voteOptions.asi[0] });
  for (let i = 0; i < 29; i++) await forecast(user, { agi: 2030 });
  await request(user, { forecasts: { agi: 2035, asi: 2040 } }, 429);
  assert.deepEqual(await forecast(user), { agi: one(2030), asi: empty });
});
