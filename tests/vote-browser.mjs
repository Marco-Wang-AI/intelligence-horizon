import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const dir = await mkdtemp(join(tmpdir(), "radar-vote-"));
const server = spawn(process.execPath, ["scripts/preview.mjs"], {
  cwd: new URL("../", import.meta.url),
  env: { ...process.env, PORT: "0", VOTE_DB: join(dir, "test.sqlite") },
  stdio: ["ignore", "pipe", "inherit"],
});
const exited = once(server, "exit");
const errors = [];
let browser;

const list = (page, target) => page.locator(`#${target}-definition-list`);
const choices = (page, target) => list(page, target).locator("button[data-choice]");
const retract = (page, target) => page.locator(`[data-retract="${target}"]`);

async function unvoted(page, target) {
  await list(page, target).locator("button[data-choice]:enabled").first().waitFor();
  assert.equal(await choices(page, target).count(), 5);
  assert.equal(await list(page, target).locator('[aria-pressed="true"], .vote-count:visible').count(), 0);
  assert.equal(await retract(page, target).isVisible(), false);
}

async function results(page, target, selected, counts) {
  const block = list(page, target);
  await block.locator(`[data-choice="${selected}"][aria-pressed=true]`).waitFor();
  assert.equal(await block.locator("[aria-pressed=true]").count(), 1);
  assert(await retract(page, target).isVisible());
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  assert((await page.locator(`[data-vote-status="${target}"]`).innerText()).includes(String(total)));
  const ids = await choices(page, target).evaluateAll(nodes => nodes.map(n => n.dataset.choice));
  const labels = await block.locator(".vote-count:visible").allTextContents();
  assert.equal(labels.length, 5);
  for (const [i, id] of ids.entries()) {
    const count = counts[id] || 0;
    assert.deepEqual(labels[i].match(/\d+/g)?.map(Number), [count, Math.round(count * 100 / total)], labels[i]);
  }
}

async function checkLayout(page, width) {
  await page.setViewportSize({ width, height: 850 });
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll(".definition-card")].every(card => card.scrollWidth <= card.clientWidth + 1));
  assert(fits, `Definition card overflow at ${width}px on ${page.url()}`);
}

try {
  const [banner] = await once(server.stdout, "data", { signal: AbortSignal.timeout(10000) });
  const origin = String(banner).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert(origin && !origin.endsWith(":4187"), "Tests require an isolated preview");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  async function visit(language, width) {
    // Each page gets its own browser storage. Never send votes or navigation to external hosts.
    const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(8000);
    page.on("pageerror", error => errors.push(error.message));
    await page.context().route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push(url.host);
      return route.abort();
    });
    await page.goto(origin + (language === "zh" ? "/zh/" : "/") + "#definitions");
    for (const kind of ["agi", "asi"]) await unvoted(page, kind);
    assert.equal(new URL(await page.locator("[data-survey=primary]").getAttribute("href")).host,
      language === "zh" ? "v.wjx.cn" : "docs.google.com");
    return page;
  }
  const first = await visit("zh", 390);
  const history = first.locator(".survey-history");
  const snapshot = await history.textContent();
  assert(snapshot.trim() && !(await history.isVisible()));
  const source = list(first, "agi").locator("a.definition-source").first();
  const writes = [];
  first.on("request", request => {
    if (request.url() === origin + "/votes" && request.method() === "POST") {
      const { target, choice } = request.postDataJSON();
      if (target) writes.push({ target, choice });
    }
  });
  assert.match(await source.getAttribute("href"), /^https:\/\//);
  await source.evaluate(a => a.addEventListener("click", event => event.preventDefault(), { once: true }));
  await source.click();
  await unvoted(first, "agi");

  const [a, b] = await choices(first, "agi").evaluateAll(nodes => nodes.map(n => n.dataset.choice));
  const c = await choices(first, "asi").first().getAttribute("data-choice");
  const option = (page, id) => page.locator(`button[data-choice="${id}"]`);
  await option(first, a).click();
  await results(first, "agi", a, { [a]: 1 });
  await unvoted(first, "asi");
  if (await option(first, a).isEnabled()) await option(first, a).click();
  await first.locator("[data-switch-ballot=asi]").click();
  await first.waitForFunction(() => document.querySelector(".definition-grid").scrollLeft > innerWidth / 2);
  await option(first, c).press("Enter");
  await results(first, "asi", c, { [c]: 1 });
  assert.deepEqual(writes, [{ target: "agi", choice: a }, { target: "asi", choice: c }]);
  assert.equal(await history.textContent(), snapshot, "Quick votes must not alter survey results");
  for (const target of ["agi", "asi"]) assert.equal(await first.locator(`#${target}-public`).innerText(), "—");
  await checkLayout(first, 320);
  await first.locator("[data-switch-ballot=agi]").click();
  await first.waitForFunction(() => document.querySelector(".definition-grid").scrollLeft < 3);
  await first.locator("[data-lang=en]").click();
  await first.waitForURL(origin + "/#definitions");
  await results(first, "agi", a, { [a]: 1 });
  await results(first, "asi", c, { [c]: 1 });
  for (const width of [320, 390, 900]) await checkLayout(first, width);

  const second = await visit("en", 1440);
  await option(second, b).click();
  await results(second, "agi", b, { [a]: 1, [b]: 1 });
  await checkLayout(second, 1440);
  await first.reload();
  await results(first, "agi", a, { [a]: 1, [b]: 1 });
  await first.route(origin + "/votes", route => route.fulfill({ status: 503 }), { times: 1 });
  await option(first, b).click();
  const error = first.locator("[data-vote-error=agi]");
  await error.waitFor();
  assert((await error.innerText()).trim());
  await results(first, "agi", a, { [a]: 1, [b]: 1 });
  await error.locator("button").click();
  await results(first, "agi", b, { [b]: 2 });
  assert(!(await error.isVisible()));
  await second.reload();
  await results(second, "agi", b, { [b]: 2 });
  await retract(first, "agi").click();
  await retract(first, "agi").waitFor({ state: "hidden" });
  await unvoted(first, "agi");
  await results(first, "asi", c, { [c]: 1 });
  await second.reload();
  await results(second, "agi", b, { [b]: 1 });
  await unvoted(second, "asi");
  assert.deepEqual(errors, []);
  console.log("PASS: isolated bilingual votes, shared totals, retry, change, withdrawal and responsive layout");
} finally {
  await browser?.close();
  server.kill();
  await exited;
  await rm(dir, { recursive: true, force: true });
}
