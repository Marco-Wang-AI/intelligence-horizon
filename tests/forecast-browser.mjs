import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const server = spawn(process.execPath, ["scripts/preview.mjs"], {
  cwd: new URL("../", import.meta.url),
  env: { ...process.env, PORT: "0", VOTE_DB: ":memory:" },
  stdio: ["ignore", "pipe", "inherit"],
});
const exited = once(server, "exit");
const errors = [];
let browser;

const dialog = page => page.locator("dialog#forecast-dialog");
const input = (page, type) => page.locator(`#forecast-${type}`);
const own = (page, type) => page.locator(`[data-own-year=${type}]`);
const save = page => page.locator("#forecast-save");

async function open(page, type, agi = "", asi = "") {
  await page.locator(`[data-forecast-open=${type}]`).click();
  await dialog(page).waitFor();
  assert.equal(await input(page, "agi").inputValue(), agi);
  assert.equal(await input(page, "asi").inputValue(), asi);
}

async function fit(page, width) {
  await page.setViewportSize({ width, height: 800 });
  assert(await dialog(page).evaluate(element => {
    const rect = element.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= innerWidth + 1 &&
      element.scrollWidth <= element.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth;
  }), `Forecast dialog must fit ${width}px`);
}

async function submit(page) {
  await save(page).click();
  await dialog(page).waitFor({ state: "hidden" });
}

async function saved(page, type, year) {
  await own(page, type).filter({ hasText: String(year) }).waitFor();
}

try {
  const [banner] = await once(server.stdout, "data", { signal: AbortSignal.timeout(10000) });
  const origin = String(banner).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert(origin && !origin.endsWith(":4187"), "Require isolated test origin");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  async function visit(path, width) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(8000);
    page.on("pageerror", error => errors.push(error.message));
    await page.context().route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push(url.host);
      return route.abort();
    });
    await page.goto(origin + path);
    return page;
  }

  const page = await visit("/zh/", 390);
  const forecasts = [];
  page.on("request", req => {
    if (req.url() === origin + "/votes" && req.method() === "POST") {
      const body = req.postDataJSON();
      if (body.forecasts) forecasts.push(body.forecasts);
    }
  });
  const references = () => page.locator("#agi-date, #asi-date").allTextContents();
  const initial = await references();
  assert(await page.locator(".clock-panel").evaluateAll(cards =>
    cards.every(card => card.scrollWidth <= card.clientWidth + 1)));
  const survey = page.locator("[data-survey=primary]");
  assert.equal(new URL(await survey.getAttribute("href")).host, "v.wjx.cn");
  await open(page, "agi");
  for (const width of [320, 390]) await fit(page, width);
  await input(page, "agi").fill("203");
  if (await save(page).isEnabled()) await save(page).click();
  assert(await dialog(page).isVisible());
  assert(await save(page).isDisabled() || await page.locator("#forecast-error").isVisible()
    || await input(page, "agi").evaluate(el => !el.validity.valid));
  await input(page, "agi").fill("2036");
  await page.locator("#forecast-close").click();
  await dialog(page).waitFor({ state: "hidden" });
  assert.deepEqual(forecasts, [], "Invalid and cancelled drafts must never be sent");

  await open(page, "agi");
  await input(page, "agi").fill("2031");
  await submit(page);
  await saved(page, "agi", 2031);
  assert.equal(forecasts.length, 1);
  assert.equal(forecasts[0].agi, 2031);
  assert.equal(forecasts[0].asi ?? null, null);

  // The same anonymous browser can hold two definitions and two forecasts.
  const selections = [];
  for (const type of ["agi", "asi"]) {
    const first = page.locator(`#${type}-definition-list button[data-choice]`).first();
    const id = await first.getAttribute("data-choice");
    await first.click();
    const selected = page.locator(`button[data-choice="${id}"][aria-pressed=true]`);
    await selected.waitFor();
    selections.push(selected);
  }
  await open(page, "asi", "2031");
  await input(page, "asi").fill("2042");
  await submit(page);
  await saved(page, "agi", 2031);
  await saved(page, "asi", 2042);
  await page.locator("[data-lang=en]").click();
  await page.waitForURL(url => url.pathname === "/");
  await saved(page, "agi", 2031);
  await saved(page, "asi", 2042);
  for (const selected of selections) await selected.waitFor();
  assert.equal(new URL(await survey.getAttribute("href")).host, "docs.google.com");

  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page, "both", "2031", "2042");
  for (const width of [320, 390, 900, 1440]) await fit(page, width);
  await input(page, "agi").fill("2034");
  await input(page, "asi").fill("2047");
  await page.route(origin + "/votes", route => route.abort("internetdisconnected"), { times: 1 });
  await save(page).click();
  await page.locator("#forecast-error").waitFor();
  assert(await dialog(page).isVisible());
  assert.equal(await input(page, "agi").inputValue(), "2034");
  assert.equal(await input(page, "asi").inputValue(), "2047");
  await saved(page, "agi", 2031);
  await saved(page, "asi", 2042);
  await submit(page);
  await saved(page, "agi", 2034);
  await saved(page, "asi", 2047);

  await open(page, "agi", "2034", "2047");
  await page.locator("[data-forecast-clear=agi]").click();
  assert.equal(await input(page, "agi").inputValue(), "");
  await submit(page);
  await page.reload();
  await saved(page, "asi", 2047);
  await open(page, "both", "", "2047");
  await page.keyboard.press("Escape");
  await dialog(page).waitFor({ state: "hidden" });
  assert.deepEqual(await references(), initial);
  for (const selected of selections) await selected.waitFor();
  assert.equal(await page.locator("button[data-choice][aria-pressed=true]").count(), 2);

  // A failed restore must not permit an empty draft to replace an existing forecast.
  await page.setViewportSize({ width: 390, height: 815 });
  await page.route(origin + "/votes", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.reload();
  await page.locator("[data-forecast-open=agi]").click();
  await page.locator("#forecast-error").waitFor();
  assert(await input(page, "asi").isDisabled());
  await save(page).click();
  await page.waitForFunction(() => document.querySelector("#forecast-asi").value === "2047");
  assert(await input(page, "asi").isEnabled());
  await page.locator("#forecast-close").click();
  assert.equal(forecasts.length, 5, "Only explicit saves including the failed attempt should write");

  // Five separate browsers contributed to ASI. AGI still has no active prediction.
  const median = (visitor, type) => visitor.locator(`[data-years=${type}] [data-median]`);
  for (const year of [2040, 2042, 2046, 2048]) {
    const other = await visit("/", 1440);
    await open(other, "both");
    assert.equal(await other.locator("button[data-choice][aria-pressed=true]").count(), 0);
    await input(other, "asi").fill(String(year));
    await submit(other);
    await saved(other, "asi", year);
    assert.equal(await median(other, "asi").innerText(), year === 2048 ? "2046" : "—");
    assert.equal(await median(other, "agi").innerText(), "—");
    await other.close();
  }
  await page.reload();
  await saved(page, "asi", 2047);
  assert.equal(await median(page, "asi").innerText(), "2046");
  assert.equal(await median(page, "agi").innerText(), "—");
  assert.deepEqual(errors, []);
  console.log("PASS: anonymous year entry, drafts, retries, persistence, withdrawal, ballot isolation and layout");
} finally {
  await browser?.close();
  server.kill();
  await exited;
}
