import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { resolve, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import worker from "../workers/analytics/worker.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const shots = resolve(root, "screenshots/research-2026-09-07");
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
const db = new DatabaseSync(":memory:");
db.exec(await readFile(resolve(root, "workers/analytics/schema.sql"), "utf8"));
const env = {
  ALLOWED_ORIGINS: "https://radar.test", REPORT_TOKEN: "local-only-browser-qa",
  DB: { prepare(sql) { let args = []; return {
    bind(...values) { args = values; return this; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async first() { return db.prepare(sql).get(...args) || null; },
    async run() { return db.prepare(sql).run(...args); },
  }; } },
};
const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
let collectionEnabled = false;
let dataUnavailable = false;
const delivered = [];
const unexpected = [];
await context.route("**/*", async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  if (url.hostname === "collector.test") {
    const response = await worker.fetch(new Request(url, { method: req.method(), headers: req.headers(), body: req.postData() || undefined }), env);
    if (req.method() === "POST") delivered.push({ event: JSON.parse(req.postData()).event, status: response.status });
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  }
  if (url.hostname !== "radar.test") {
    if (url.hostname !== "static.cloudflareinsights.com") unexpected.push(req.url());
    return route.abort();
  }
  if (url.pathname === "/data/analytics-config.json") return route.fulfill({ json: { endpoint: collectionEnabled ? "https://collector.test/collect" : null } });
  if (dataUnavailable && ["/data/pulse.json", "/data/definitions.json"].includes(url.pathname)) return route.fulfill({ status: 503, body: "Unavailable" });
  const path = resolve(root, `.${url.pathname === "/" ? "/index.html" : url.pathname}`);
  if (!path.startsWith(root + "/")) return route.abort();
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
  try { return route.fulfill({ body: await readFile(path), contentType: types[extname(path)] || "application/octet-stream" }); }
  catch { return route.fulfill({ status: 404, body: "Not found" }); }
});
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => assert(!r.url().includes("starter-votes.json"), "Demo votes must not load"));
  for (const width of [1440, 900, 390, 320]) {
    for (const lang of ["zh", "en"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`https://radar.test/?test&lang=${lang}`);
      await page.waitForSelector(".signal-card");
      assert.equal(await page.locator(".issue-band").count(), 0);
      assert.equal(await page.locator("#asi-beads img").count(), 4);
      assert.equal(await page.locator("#asi-beads .clock-bead-fallback").count(), 0);
      await page.waitForFunction(() => [...document.querySelectorAll("#asi-beads img")].every((img) => img.complete && img.naturalWidth > 0));
      assert.equal(await page.locator("#agi-public").innerText(), "—");
      assert.equal(await page.locator("#asi-public").innerText(), "—");
      assert((await page.locator('[data-i18n="definitionResultNote"]').innerText()).includes("5"));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Document overflow ${width}/${lang}`);
      await page.screenshot({ path: `${shots}/${width}-${lang}-top.png` });
      await page.locator("[data-signal-filter=science]").click();
      assert.equal(await page.locator(".signal-column").count(), 1);
      await page.locator("#claude-riemann-2026-08").waitFor();
      await page.locator("#claude-riemann-2026-08 details").evaluate((el) => { el.open = true; });
      await page.locator("#claude-riemann-2026-08").screenshot({ path: `${shots}/${width}-${lang}-math.png` });
      await page.locator("[data-signal-filter=safety]").click();
      assert.equal(await page.locator(".observation").count(), 1);
      assert(!(await page.locator(".observation .delta").innerText()).includes("0"));
      await page.locator("[data-signal-filter=all]").click();
      await page.locator("[data-show-signals=AGI]").click();
      assert((await page.locator(".signal-column").first().locator(".signal-card").count()) > 4);
    }
  }
  assert.equal(delivered.length, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("https://radar.test/?test&lang=zh");
  await page.waitForSelector("#asi-beads img");
  await page.locator(".clock-panel.asi").scrollIntoViewIfNeeded();
  const scanned = new Set();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500);
    const active = await page.locator("#asi-beads .active").getAttribute("data-event-id");
    if (active) scanned.add(active);
  }
  assert.equal(scanned.size, 4, "Mobile ASI sweep must focus all four portraits");
  await page.screenshot({ path: `${shots}/390-zh-asi-restored.png` });
  collectionEnabled = true;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("https://radar.test/?lang=zh&utm_source=x&utm_campaign=research_pulse_2026_09");
  await page.waitForFunction(() => window.radarAnalytics?.enabled);
  await page.waitForSelector(".signal-avatar.has-image");
  await page.locator(".clock-bead").first().click();
  const sourceLink = page.locator(".signal-card-source").first();
  await sourceLink.evaluate((link) => link.addEventListener("click", (event) => event.preventDefault()));
  await sourceLink.click();
  await page.locator(".signal-avatar.has-image").first().click();
  assert((await page.locator("#avatar-lightbox-image").getAttribute("src")).includes("avatar-originals"));
  await page.locator("#avatar-copy-link").click();
  await page.waitForFunction(() => document.querySelector("#avatar-copy-link").textContent === "已复制");
  const download = page.waitForEvent("download");
  await page.locator("#avatar-download").click();
  await download;
  await page.keyboard.press("Escape");
  await page.locator("[data-survey=primary]").evaluate((el) => el.removeAttribute("target"));
  await page.route("https://v.wjx.cn/**", (route) => route.fulfill({ body: "Local survey destination fixture" }));
  await page.locator("[data-survey=primary]").click();
  await page.waitForTimeout(300);
  assert(delivered.every((row) => row.status === 204), JSON.stringify(delivered));
  for (const action of ["page_view", "radar_select", "source_open", "avatar_open", "avatar_copy_success", "avatar_download_click", "survey_open"]) assert(delivered.some((row) => row.event === action), `Missing ${action}`);
  assert.equal(delivered.filter((row) => row.event === "radar_select").length, 1, "Only the manual selection should be counted");
  const report = await worker.fetch(new Request("https://collector.test/report", { headers: { Authorization: `Bearer ${env.REPORT_TOKEN}` } }), env).then((r) => r.json());
  assert.equal(report.rows[0].avatar_then_survey, 1);
  assert.equal(report.rows[0].page_views, 1);
  const countBeforeTest = delivered.length;
  await page.goto("https://radar.test/?test");
  await page.waitForSelector(".signal-card");
  await page.locator(".signal-avatar.has-image").first().click();
  await page.waitForTimeout(200);
  assert.equal(delivered.length, countBeforeTest);
  dataUnavailable = true;
  await page.goto("https://radar.test/?test&lang=zh");
  await page.waitForSelector(".signal-card");
  assert.equal(await page.locator("#agi-date").innerText(), "—");
  assert.equal(await page.locator('[data-i18n="definitionResultNote"]').innerText(), "数据暂不可用");
  assert.equal(await page.locator(".definition-list li").count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log(JSON.stringify({ status: "PASS", viewports: 4, languages: 2, delivered, report, screenshots: shots }, null, 2));
} finally { await browser.close(); db.close(); }
