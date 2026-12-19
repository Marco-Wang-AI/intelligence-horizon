import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("a new edition preserves previous bilingual pages and updates the discovery files", t => {
  const cwd = mkdtempSync(join(tmpdir(), "radar-edition-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [dir, files] of Object.entries({
    scripts: ["build-site.mjs", "content.mjs", "home.mjs", "markdown.mjs", "page.mjs", "render.mjs"],
    data: ["pulse.json", "events.json", "recent-signals.json", "definitions.json", "vote-config.json", "fiction-timeline.json"],
  })) {
    mkdirSync(join(cwd, dir));
    for (const file of files) copyFileSync(new URL(`../${dir}/${file}`, import.meta.url), join(cwd, dir, file));
  }
  const read = path => readFileSync(join(cwd, path), "utf8");
  const save = (path, value) => writeFileSync(join(cwd, path), JSON.stringify(value));
  const build = (...args) => execFileSync(process.execPath, ["scripts/build-site.mjs", ...args], { cwd, stdio: "pipe" });
  const pulse = JSON.parse(read("data/pulse.json"));
  const recent = JSON.parse(read("data/recent-signals.json"));
  const [first, second] = recent;
  const earlier = "2026-12-01", later = "2026-12-30";
  save("data/pulse.json", { ...pulse, reviewedOn: earlier, nextReview: later, selectedSignals: [first.id] });
  build();
  const frozen = ["data/issues/" + earlier + ".json", ...["", "zh/"].flatMap(prefix =>
    ["html", "md"].map(ext => `${prefix}issues/${earlier}/index.${ext}`))].map(path => [path, read(path)]);

  // Correct the live record while moving the selection to a different signal.
  first.title = { zh: "新版标题", en: "Revised title" };
  save("data/recent-signals.json", recent);
  save("data/pulse.json", { ...pulse, reviewedOn: later, nextReview: "2027-01-01", selectedSignals: [second.id] });
  assert.throws(() => build("--check"), /Out of date/);
  build();
  build("--check");
  for (const [path, content] of frozen) assert.equal(read(path), content, path);
  assert.match(read("zh/index.html"), /计划复核 1月1日/);
  assert.match(read("zh/index.md"), /计划复核 2027-01-01/);

  const base = "https://marco-wang-ai.github.io/intelligence-horizon/";
  for (const prefix of ["", "zh/"]) {
    const title = first.title[prefix ? "zh" : "en"];
    for (const ext of ["html", "md"]) assert(read(prefix + "archive/index." + ext).includes(title));
    assert(read(prefix + "index.md").includes(`${base}${prefix}issues/${later}/#${second.id}`));
    for (const route of ["", "archive/", `issues/${earlier}/`, `issues/${later}/`]) {
      const path = prefix + route;
      assert(read("sitemap.xml").includes(`<loc>${base}${path}</loc>`));
      assert(read("llms.txt").includes(`(${base}${path}index.md)`));
      assert(read(path + "index.html").includes(`rel="canonical" href="${base}${path}"`));
      assert(read(path + "index.md").includes(`(${base}${path})`));
    }
  }
});
