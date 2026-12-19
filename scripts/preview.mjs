import { mkdirSync, realpathSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import votes from "../workers/votes/worker.mjs";
import { openVotes } from "./local-db.mjs";

const root = realpathSync(new URL("../", import.meta.url));
const host = "127.0.0.1";

function previewDatabase() {
  if (process.env.VOTE_DB) return process.env.VOTE_DB;
  const dir = join(tmpdir(), "agi-radar-preview-" + (process.getuid?.() ?? "local"));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return join(dir, "votes.sqlite");
}

const { DB, close } = openVotes(previewDatabase());
await votes.scheduled({}, { DB });
const types = {
  ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html",
  ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain",
  ".md": "text/markdown", ".png": "image/png", ".svg": "image/svg+xml",
};

// Serve only the public site, never directory listings, local drafts or database files.
function isPublished(path) {
  return /^\/(zh\/)?(archive\/|issues\/\d{4}-\d{2}-\d{2}\/)?index\.(html|md)$/.test(path)
    || /^\/(concepts\.css|concepts\.html|test\.html|styles\.css|app\.js|analytics\.js|vote\.js|forecast\.js|vote-options\.mjs|llms(-full)?\.txt|sitemap\.xml)$/.test(path)
    || /^\/assets\/[\w/-]+\.(png|svg)$/.test(path)
    || /^\/data\/(analytics-config|vote-config|definitions|events|fiction-timeline|pulse|recent-signals|issues\/\d{4}-\d{2}-\d{2})\.json$/.test(path);
}

async function serve(req, res) {
  const origin = "http://" + host + ":" + server.address().port;
  const url = new URL(req.url, origin);
  const fail = code => res.writeHead(code).end();
  res.setHeader("Cache-Control", "no-store");
  if (url.origin !== origin || req.headers.host !== url.host) return fail(403);
  if (url.pathname === "/votes") {
    if (req.headers.origin !== origin) return fail(403);
    if (req.method !== "POST" && req.method !== "OPTIONS") return fail(405);
    const request = new Request(url, {
      method: req.method,
      headers: { Origin: origin, "Content-Type": req.headers["content-type"] || "" },
      body: req.method === "POST" ? req : undefined,
      duplex: "half",
    });
    const response = await votes.fetch(request, { DB, ALLOWED_ORIGINS: origin });
    return res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
  }
  if (!["GET", "HEAD"].includes(req.method)) return fail(405);
  const { pathname } = url;
  if (!pathname.endsWith("/") && isPublished(pathname + "/index.html")) {
    return res.writeHead(301, { Location: pathname + "/" + url.search }).end();
  }
  const name = pathname.endsWith("/") ? pathname + "index.html" : pathname;
  if (!isPublished(name)) return fail(404);
  const file = join(root, name);
  if (await realpath(file) !== file) return fail(404);
  const ext = extname(file);
  const mime = ext === ".md" && req.headers.accept?.includes("text/html") ? "text/plain" : types[ext];
  const content = await readFile(file);
  res.writeHead(200, {
    "Content-Type": mime + (ext === ".png" ? "" : "; charset=utf-8"),
    "Content-Length": content.length,
  }).end(content);
}

const server = createServer((req, res) => {
  serve(req, res).catch(error => {
    if (error.code === "ENOENT" || error.code === "EISDIR") return res.writeHead(404).end();
    if (error.code === "ERR_INVALID_URL") return res.writeHead(400).end();
    console.error(error.message);
    res.writeHead(500).end();
  });
});
server.on("close", close);
server.listen(Number(process.env.PORT ?? 4187), host, () => {
  console.log(`AGI Radar · http://${host}:${server.address().port}/zh/`);
});
