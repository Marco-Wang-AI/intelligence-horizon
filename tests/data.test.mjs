import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => JSON.parse(readFileSync(resolve(root, file), "utf8"));

test("new signals have sources, bilingual boundaries and non-additive weights", () => {
  const old = read("data/events.json"), recent = read("data/recent-signals.json");
  const ids = [...old, ...recent].map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const item of recent) {
    assert(["AGI", "ASI"].includes(item.target));
    assert.equal(new URL(item.source.url).protocol, "https:");
    for (const lang of ["zh", "en"]) for (const field of ["title", "body", "caveat"]) assert(item[field][lang]);
    if (item.supersedes) {
      assert(ids.includes(item.supersedes) && item.supersedes !== item.id);
    }
    for (const source of item.sources || []) assert.equal(new URL(source.url).protocol, "https:");
    if (item.kind === "forecast") {
      assert.equal(item.evidence, "opinion");
      for (const lang of ["zh", "en"]) assert(item.forecastLabel[lang]);
    }
    if (item.personaFrom) assert(old.some((record) => record.id === item.personaFrom));
    if (item.kind === "observation" || item.kind === "forecast") assert.equal(item.deltaMeters, 0);
    else assert(Number.isFinite(item.deltaMeters) && item.deltaMeters < 0);
  }
  for (const item of [...old, ...recent]) for (const key of ["image", "imageFull"]) {
    if (item.persona?.[key]) assert(existsSync(resolve(root, item.persona[key].split("?")[0])));
  }
});
test("definition ballot is a dated snapshot; no manufactured year forecasts", () => {
  const pulse = read("data/pulse.json"), definitions = read("data/definitions.json");
  for (const key of ["agi", "asi"]) assert.equal(definitions[key].reduce((sum, item) => sum + item.votes, 0), pulse.definitionBallot.responses);
  assert.equal(pulse.definitionBallot.asOf, "2026-08-01");
  assert.equal(pulse.publicForecast.agi, null);
  assert.equal(pulse.publicForecast.asi, null);
  assert.equal(pulse.baseline.kind, "editorial_reference");
  assert.equal(read("data/analytics-config.json").endpoint, null, "Keep production gated until approval");
});
