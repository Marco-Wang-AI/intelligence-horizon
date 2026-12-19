import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { markdownFiles } from "./markdown.mjs";
import { renderPage } from "./page.mjs";
import { sortedEvents } from "./render.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const siteUrl = "https://marco-wang-ai.github.io/intelligence-horizon/";
const read = path => JSON.parse(readFileSync(join(root, "data", path), "utf8"));
const pulse = read("pulse.json");
const definitions = read("definitions.json");
const { endpoint: voteEndpoint } = read("vote-config.json");
if (voteEndpoint !== null) {
  const url = new URL(voteEndpoint);
  if (url.protocol !== "https:" || url.pathname !== "/votes" || url.origin + "/votes" !== voteEndpoint) {
    throw new Error("Use a public HTTPS voting endpoint ending in /votes");
  }
}
const fiction = read("fiction-timeline.json");
const previous = read("events.json");
const recent = read("recent-signals.json");
const events = [...recent.map(item => {
  if (!item.personaFrom) return item;
  const portrait = previous.find(entry => entry.id === item.personaFrom);
  if (!portrait) throw new Error(`Unknown portrait source: ${item.personaFrom}`);
  return { ...item, persona: portrait.persona };
}), ...previous];

// A build must never replace a published page with empty or inconsistent data.
function validateIssue({ date, baseline, events }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || ![baseline.agi, baseline.asi].every(Number.isInteger)) {
    throw new Error(`Invalid issue metadata for ${date}`);
  }
  const ids = new Set();
  for (const item of events) {
    if (!/^[a-z0-9-]+$/.test(item.id) || ids.has(item.id) || !["AGI", "ASI"].includes(item.target)) {
      throw new Error(`Duplicate or invalid signal: ${item.id}`);
    }
    ids.add(item.id);
    for (const lang of ["zh", "en"]) {
      if (!item.title[lang] || !item.body[lang]) throw new Error(`Missing ${lang} text: ${item.id}`);
    }
    for (const source of [item.source, ...(item.sources || [])]) {
      if (new URL(source.url).protocol !== "https:") throw new Error(`Invalid source: ${item.id}`);
    }
  }
}

const ballot = pulse.definitionBallot;
const voteOptions = {};
for (const target of ["agi", "asi"]) {
  const ids = definitions[target].map(row => row.id);
  if (new Set(ids).size !== ids.length || ids.some(id => !id || !/^[a-z0-9-]+$/.test(id))) {
    throw new Error(`Invalid ${target} vote options`);
  }
  if (definitions[target].filter(row => row.current).length !== 1) throw new Error(`Missing current ${target} definition`);
  voteOptions[target] = ids;
  const count = definitions[target].reduce((total, item) => total + item.votes, 0);
  if (ballot.status !== "snapshot" || count !== ballot.responses) throw new Error(`Check ${target} ballot totals`);
}
const current = {
  date: pulse.reviewedOn,
  baseline: pulse.baseline,
  events: pulse.selectedSignals.map(id => {
    const item = events.find(record => record.id === id);
    if (!item) throw new Error(`Unknown selected signal: ${id}`);
    return item;
  }),
};
validateIssue({ ...current, events });
validateIssue(current);
const history = sortedEvents(events.filter(item => !pulse.selectedSignals.includes(item.id)));
const issues = [current];
const snapshotDir = join(root, "data/issues");
const snapshotName = current.date + ".json";
if (existsSync(snapshotDir)) {
  for (const name of readdirSync(snapshotDir)) {
    if (!name.endsWith(".json") || name === snapshotName) continue;
    const stored = read("issues/" + name);
    validateIssue(stored);
    if (name !== stored.date + ".json" || stored.date >= current.date) throw new Error(`Check issue date: ${name}`);
    issues.push(stored);
  }
}
issues.sort((a, b) => b.date.localeCompare(a.date));

// Freeze the selected text and resolved portraits so a later issue cannot rewrite earlier editions.
const data = { siteUrl, pulse, events, definitions, voteEndpoint, fiction, current, history, issues };
const files = markdownFiles(data);
files.set("vote-options.mjs", `// Generated from data/definitions.json. Keep IDs stable across languages and editions.
export const voteOptions = ${JSON.stringify(voteOptions, null, 2)};
`);
files.set("data/issues/" + snapshotName, JSON.stringify(current, null, 2) + "\n");
const urls = [];
for (const language of ["en", "zh"]) {
  const prefix = language === "zh" ? "zh/" : "";
  function page(route, issue) {
    const path = prefix + route;
    const html = renderPage(data, language, route, issue);
    if (!files.has(path + "index.md") || html.includes("undefined")) throw new Error(`Incomplete page: ${path}`);
    files.set(path + "index.html", html.replace(/[ \t]+$/gm, ""));
    urls.push(`  <url><loc>${siteUrl + path}</loc></url>`);
  }
  page("");
  page("archive/");
  for (const issue of issues) page(`issues/${issue.date}/`, issue);
}
files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`);

const check = process.argv.includes("--check");
for (const [file, content] of files) {
  const path = join(root, file);
  if (existsSync(path) && readFileSync(path, "utf8") === content) continue;
  if (check) throw new Error(`Out of date: ${file}. Run node scripts/build-site.mjs`);
  mkdirSync(dirname(path), { recursive: true });
  const temp = path + ".tmp-" + process.pid;
  writeFileSync(temp, content);
  renameSync(temp, path);
}
console.log(`${check ? "Verified" : "Built"} ${urls.length} pages for ${current.date}, ${current.events.length} current and ${history.length} past signals.`);
