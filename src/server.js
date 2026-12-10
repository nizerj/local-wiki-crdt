import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildBacklinkGraph } from "./graph.js";
import { renderMarkdown } from "./markdown.js";
import { searchNotes } from "./search.js";
import { syncLwwStores } from "./sync.js";
import { NoteVault } from "./vault.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const DEFAULT_VAULT_DIR = path.join(ROOT_DIR, "fixtures", "vault");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8") || "{}"));
      } catch (err) {
        reject(err);
      }
    });
  });
}

export function createWikiServer({ vaultDir = DEFAULT_VAULT_DIR, publicDir = PUBLIC_DIR } = {}) {
  const vault = new NoteVault(vaultDir);

  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;

    if (req.method === "GET" && pathname === "/api/notes") {
      const notes = vault.listNotes();
      const graph = buildBacklinkGraph(notes);
      const existingSlugs = new Set(notes.map((n) => n.slug));
      const enriched = notes.map((n) => ({
        ...n,
        html: renderMarkdown(n.content, { existingSlugs }),
        backlinks: graph.backlinks[n.slug] || [],
        forwardLinks: graph.forwardLinks[n.slug] || [],
      }));
      sendJson(res, 200, { notes: enriched, graph });
      return;
    }

    if (req.method === "POST" && pathname === "/api/notes") {
      try {
        const body = await readJsonBody(req);
        const saved = vault.saveNote({
          slug: body.slug,
          title: body.title,
          content: body.content,
          updatedAt: body.updatedAt,
          clientId: body.clientId || "web-ui",
        });
        const notes = vault.listNotes();
        const existingSlugs = new Set(notes.map((n) => n.slug));
        const graph = buildBacklinkGraph(notes);
        sendJson(res, 200, {
          note: {
            ...saved,
            html: renderMarkdown(saved.content, { existingSlugs }),
            backlinks: graph.backlinks[saved.slug] || [],
          },
          graph,
        });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "GET" && pathname === "/api/search") {
      const q = reqUrl.searchParams.get("q") || "";
      const notes = vault.listNotes();
      sendJson(res, 200, { query: q, results: searchNotes(notes, q) });
      return;
    }

    if (req.method === "POST" && pathname === "/api/render") {
      try {
        const body = await readJsonBody(req);
        const notes = vault.listNotes();
        const existingSlugs = new Set(notes.map((n) => n.slug));
        sendJson(res, 200, {
          html: renderMarkdown(body.content || "", { existingSlugs }),
        });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/sync/lww") {
      try {
        const body = await readJsonBody(req);
        const result = syncLwwStores(body.clientA || [], body.clientB || []);
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "GET") {
      const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const filePath = path.resolve(publicDir, relPath);
      if (!filePath.startsWith(path.resolve(publicDir)) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath);
      const content = fs.readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Content-Length": content.length,
      });
      res.end(content);
      return;
    }

    res.writeHead(405);
    res.end("Method not allowed");
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const portIdx = process.argv.indexOf("--port");
  const port = portIdx !== -1 ? Number(process.argv[portIdx + 1]) : 8002;
  const host = "127.0.0.1";
  const server = createWikiServer();
  server.listen(port, host, () => {
    console.log(`Local Wiki CRDT listening on http://${host}:${port}`);
  });
}
