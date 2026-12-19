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
const pulse = JSON.parse(await readFile(resolve(root, "data/pulse.json"), "utf8"));
const records = (await Promise.all(["events", "recent-signals"].map(async (file) =>
  JSON.parse(await readFile(resolve(root, `data/${file}.json`), "utf8"))
))).flat();
const historyIds = records.map(({ id }) => id).filter((id) => !pulse.selectedSignals.includes(id)).sort();
const shots = resolve(root, `screenshots/research-${pulse.reviewedOn}`);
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
async function serveLocal(route) {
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
  const pathname = url.pathname.replace(/^\/intelligence-horizon\//, "/");
  if (pathname === "/data/analytics-config.json") return route.fulfill({ json: { endpoint: collectionEnabled ? "https://collector.test/collect" : null } });
  if (dataUnavailable && pathname.startsWith("/data/")) return route.fulfill({ status: 503, body: "Unavailable" });
  const path = resolve(root, `.${pathname}${pathname.endsWith("/") ? "index.html" : ""}`);
  if (!path.startsWith(root + "/")) return route.abort();
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
  try { return route.fulfill({ body: await readFile(path), contentType: types[extname(path)] || "application/octet-stream" }); }
  catch { return route.fulfill({ status: 404, body: "Not found" }); }
}
await context.route("**/*", serveLocal);
try {
  const noScripts = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  await noScripts.route("**/*", serveLocal);
  const reader = await noScripts.newPage();
  const project = "https://radar.test/intelligence-horizon/";
  const signal = "navier-stokes-2026-11";
  for (const lang of ["zh", "en"]) {
    const home = project + (lang === "zh" ? "zh/" : "");
    await reader.goto(home);
    assert.equal(await reader.locator("html").getAttribute("lang"), lang === "zh" ? "zh-CN" : "en");
    assert.equal(await reader.locator(".signal-card-source").count(), pulse.selectedSignals.length);
    assert.equal(await reader.locator("#agi-date").textContent(), String(pulse.baseline.agi));
    assert.equal(await reader.locator("#asi-public").textContent(), "—");
    assert.equal(new URL(await reader.locator("[data-survey=primary]").getAttribute("href")).host, lang === "zh" ? "v.wjx.cn" : "docs.google.com");
    assert.equal(await reader.locator('[rel=alternate][type="text/markdown"]').getAttribute("href"), "index.md");
    await reader.locator(`#${signal} .signal-date`).click();
    assert.equal(reader.url(), `${home}issues/${pulse.reviewedOn}/#${signal}`);
    assert.equal(await reader.locator(`#${signal} .signal-card-source`).getAttribute("href"), records.find(row => row.id === signal).source.url);
    const archive = await reader.locator(".log-nav a[href$='archive/']").getAttribute("href");
    await reader.goto(new URL(archive, reader.url()).href);
    assert.equal(reader.url(), home + "archive/");
    assert.equal(await reader.locator(".signal-card").count(), historyIds.length);
  }
  await noScripts.close();
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => assert(!r.url().includes("starter-votes.json"), "Demo votes must not load"));
  for (const width of [1440, 900, 390, 320]) {
    for (const lang of ["zh", "en"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`https://radar.test/${lang === "zh" ? "zh/" : ""}?test`);
      await page.waitForSelector(".signal-card");
      assert.equal(await page.locator(".issue-band").count(), 0);
      const schedule = page.locator(width <= 540 ? ".panel-update-mobile" : ".radar-status");
      assert(await schedule.isVisible());
      assert.equal(await schedule.locator('[data-i18n="updateCadence"]').innerText(), lang === "zh" ? "每月更新" : "Monthly updates");
      const nextLabel = pulse.reviewLabels?.[pulse.nextReview]?.[lang] || (lang === "zh" ? "计划复核" : "Planned review");
      assert((await schedule.textContent()).includes(nextLabel));
      assert.equal(await page.locator('[data-i18n="nextIssueDate"]').getAttribute("datetime"), pulse.nextReview);
      assert.equal(await page.locator("#asi-beads img").count(), 4);
      assert.equal(await page.locator("#asi-beads .clock-bead-fallback").count(), 0);
      await page.waitForFunction(() => [...document.querySelectorAll("#asi-beads img")].every((img) => img.complete && img.naturalWidth > 0));
      assert.equal(await page.locator("#agi-public").innerText(), "—");
      assert.equal(await page.locator("#asi-public").innerText(), "—");
      const ballotHeading = page.locator("#definitions .section-heading");
      assert.deepEqual(await ballotHeading.locator("p:not(.eyebrow)").allTextContents(), [
        lang === "zh" ? "为你最认同的 AGI 定义和 ASI 定义各投一票。" : "Vote for the AGI and ASI definitions you agree with most.",
      ]);
      assert((await page.locator('.definition-grid + [data-i18n="definitionResultNote"]').innerText()).includes(String(pulse.definitionBallot.responses)));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Document overflow ${width}/${lang}`);
      await page.screenshot({ path: `${shots}/${width}-${lang}-top.png` });
      if (lang === "zh" && [390, 1440].includes(width)) {
        await ballotHeading.screenshot({ path: `${shots}/${width}-zh-ballot.png` });
        await page.locator(".signal-filters").screenshot({ path: `${shots}/${width}-zh-filters.png` });
      }
      const filters = page.locator("[data-signal-filter]");
      assert.deepEqual(await filters.allTextContents(), lang === "zh" ? ["本期新增", "历史信号"] : ["New this issue", "Past signals"]);
      const displayedIds = () => page.locator(".signal-card[data-signal-id]:visible").evaluateAll(cards =>
        cards.map(card => card.dataset.signalId).sort());
      assert.equal(await filters.first().getAttribute("aria-current"), "true");
      assert.deepEqual(await displayedIds(), [...pulse.selectedSignals].sort());
      assert.equal(await page.locator('#asi-beads [data-event-id="amodei-geniuses-datacenter-2026-09"] img').count(), 1);
      assert.equal(await page.locator("#amodei-geniuses-datacenter-2026-09 .evidence-label").innerText(), lang === "zh" ? "专家观点" : "Expert view");
      await page.locator("#claude-riemann-2026-11 details").evaluate((el) => { el.open = true; });
      await page.locator("#claude-riemann-2026-11").screenshot({ path: `${shots}/${width}-${lang}-math.png` });
      await filters.last().click();
      await page.waitForSelector('[data-signal-filter=history][aria-current=true]');
      assert.equal((await displayedIds()).length, 8);
      for (const target of ["AGI", "ASI"]) await page.locator(`[data-show-signals=${target}]`).click();
      assert.deepEqual(await displayedIds(), historyIds);
      assert(!(await page.locator("#metr-hf-incident-2026-08 .delta").innerText()).includes("0"));
      await filters.first().click();
      assert.deepEqual(await displayedIds(), [...pulse.selectedSignals].sort());
    }
  }
  assert.equal(delivered.length, 0);
  await page.goto(project + "?lang=zh&test&utm_source=x#signals");
  await page.waitForURL(project + "zh/?test=&utm_source=x#signals");
  await page.locator(`#${signal} .signal-date`).click();
  await page.locator("[data-lang=en]").click();
  assert.equal(page.url(), `${project}issues/${pulse.reviewedOn}/?test=#${signal}`);
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("https://radar.test/zh/?test");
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
  await page.waitForURL("https://radar.test/zh/?utm_source=x&utm_campaign=research_pulse_2026_09");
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
  await page.goto("https://radar.test/zh/?test");
  await page.waitForSelector(".signal-card");
  assert.equal(await page.locator(".signal-filters").isVisible(), true);
  assert.equal(await page.locator(".signal-card").count(), pulse.selectedSignals.length);
  assert.equal(await page.locator("#agi-date").innerText(), String(pulse.baseline.agi));
  assert((await page.locator('[data-i18n="definitionResultNote"]').innerText()).includes("核验"));
  assert((await page.locator(".definition-list li").count()) > 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log(JSON.stringify({ status: "PASS", viewports: 4, languages: 2, delivered, report, screenshots: shots }, null, 2));
} finally { await browser.close(); db.close(); }
