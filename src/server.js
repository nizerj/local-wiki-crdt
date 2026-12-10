import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildBacklinkGraph } from "./graph.js";
import { extractOutline, extractTags, renderMarkdown } from "./markdown.js";
import { SearchIndex } from "./search.js";
import { analyzeConflict, diffWords, syncLwwStores } from "./sync.js";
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

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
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

function enrichNote(note, graph, existingSlugs) {
  return {
    ...note,
    html: renderMarkdown(note.content, { existingSlugs }),
    outline: extractOutline(note.content),
    tags: extractTags(note.content),
    backlinks: graph.backlinks[note.slug] || [],
    forwardLinks: graph.forwardLinks[note.slug] || [],
  };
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
      const enriched = notes.map((n) => enrichNote(n, graph, existingSlugs));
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
          note: enrichNote(saved, graph, existingSlugs),
          graph,
        });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    const outlineMatch = pathname.match(/^\/api\/notes\/([^/]+)\/outline$/);
    if (req.method === "GET" && outlineMatch) {
      const slug = decodeURIComponent(outlineMatch[1]);
      const note = vault.getNote(slug);
      if (!note) {
        sendJson(res, 404, { error: "Note not found" });
        return;
      }
      sendJson(res, 200, {
        slug: note.slug,
        title: note.title,
        outline: extractOutline(note.content),
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/outline") {
      try {
        const body = await readJsonBody(req);
        sendJson(res, 200, {
          outline: extractOutline(body.content || ""),
        });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    const noteTagsMatch = pathname.match(/^\/api\/notes\/([^/]+)\/tags$/);
    if (req.method === "GET" && noteTagsMatch) {
      const slug = decodeURIComponent(noteTagsMatch[1]);
      const note = vault.getNote(slug);
      if (!note) {
        sendJson(res, 404, { error: "Note not found" });
        return;
      }
      sendJson(res, 200, {
        slug: note.slug,
        title: note.title,
        tags: extractTags(note.content),
      });
      return;
    }

    const noteIdMatch = pathname.match(/^\/api\/notes\/([^/]+)$/);
    if (noteIdMatch) {
      const slug = decodeURIComponent(noteIdMatch[1]);

      if (req.method === "GET") {
        const note = vault.getNote(slug);
        if (!note) {
          sendJson(res, 404, { error: "Note not found" });
          return;
        }
        const notes = vault.listNotes();
        const existingSlugs = new Set(notes.map((n) => n.slug));
        const graph = buildBacklinkGraph(notes);
        sendJson(res, 200, {
          note: enrichNote(note, graph, existingSlugs),
          graph,
        });
        return;
      }

      if (req.method === "PUT") {
        try {
          const body = await readJsonBody(req);
          const result = vault.renameNote(slug, {
            newSlug: body.newSlug ?? body.slug,
            title: body.title,
            content: body.content,
            updatedAt: body.updatedAt,
            clientId: body.clientId || "web-ui",
            rewriteLinks: body.rewriteLinks !== false,
          });
          if (!result) {
            sendJson(res, 404, { error: "Note not found" });
            return;
          }
          const notes = vault.listNotes();
          const existingSlugs = new Set(notes.map((n) => n.slug));
          const graph = buildBacklinkGraph(notes);
          sendJson(res, 200, {
            note: enrichNote(result.note, graph, existingSlugs),
            previousSlug: result.previousSlug,
            renamed: result.renamed,
            rewrittenNotes: result.rewrittenNotes,
            graph,
          });
        } catch (err) {
          sendJson(res, err.statusCode || 400, { error: err.message });
        }
        return;
      }

      if (req.method === "DELETE") {
        const deleted = vault.deleteNote(slug);
        if (!deleted) {
          sendJson(res, 404, { error: "Note not found" });
          return;
        }
        const notes = vault.listNotes();
        const graph = buildBacklinkGraph(notes);
        sendJson(res, 200, {
          deleted: true,
          slug,
          graph,
        });
        return;
      }
    }

    if (req.method === "GET" && (pathname === "/api/export" || pathname === "/api/vault/export")) {
      const notes = vault.listNotes();
      const graph = buildBacklinkGraph(notes);
      const dateStr = new Date().toISOString().slice(0, 10);
      const exported = {
        exportedAt: new Date().toISOString(),
        version: "0.3.0",
        noteCount: notes.length,
        notes: notes.map((note) => ({
          slug: note.slug,
          title: note.title,
          content: note.content,
          updatedAt: note.updatedAt,
          clientId: note.clientId,
          revision: note.revision,
          tags: extractTags(note.content),
          outline: extractOutline(note.content),
        })),
        graph,
      };
      sendJson(res, 200, exported, {
        "Content-Disposition": `attachment; filename="local-wiki-vault-${dateStr}.json"`,
      });
      return;
    }

    if (req.method === "GET" && pathname === "/api/tags") {
      const notes = vault.listNotes();
      const tagMap = new Map();
      for (const note of notes) {
        for (const tag of extractTags(note.content)) {
          let list = tagMap.get(tag);
          if (!list) {
            list = [];
            tagMap.set(tag, list);
          }
          list.push({ slug: note.slug, title: note.title });
        }
      }

      const filterTag = reqUrl.searchParams.get("tag");
      if (filterTag) {
        const normalized = filterTag.replace(/^#/, "").toLowerCase();
        const matchingNotes = tagMap.get(normalized) || [];
        sendJson(res, 200, {
          tag: normalized,
          count: matchingNotes.length,
          notes: matchingNotes,
        });
        return;
      }

      const tags = Array.from(tagMap.entries())
        .map(([tag, taggedNotes]) => ({
          tag,
          count: taggedNotes.length,
          notes: taggedNotes,
        }))
        .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

      sendJson(res, 200, { totalTags: tags.length, tags });
      return;
    }

    if (req.method === "GET" && (pathname === "/api/search" || pathname === "/api/search/bm25")) {
      const q = reqUrl.searchParams.get("q") || "";
      const tag = reqUrl.searchParams.get("tag") || null;
      const requireAll = reqUrl.searchParams.get("requireAll") === "true";
      const limitParam = reqUrl.searchParams.get("limit");
      const limit = limitParam ? Number(limitParam) : 50;

      const notes = vault.listNotes();
      const index = new SearchIndex();
      index.build(notes);
      const results = index.search(q, { tag, requireAll, limit });
      sendJson(res, 200, {
        query: q,
        engine: "bm25",
        results,
        stats: index.getStats(),
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/render") {
      try {
        const body = await readJsonBody(req);
        const content = body.content || "";
        const notes = vault.listNotes();
        const existingSlugs = new Set(notes.map((n) => n.slug));
        sendJson(res, 200, {
          html: renderMarkdown(content, { existingSlugs }),
          outline: extractOutline(content),
          tags: extractTags(content),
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

    if (req.method === "POST" && pathname === "/api/sync/diff") {
      try {
        const body = await readJsonBody(req);
        const textA = body.textA ?? body.a ?? "";
        const textB = body.textB ?? body.b ?? "";
        sendJson(res, 200, diffWords(textA, textB));
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "POST" && pathname === "/api/sync/analyze") {
      try {
        const body = await readJsonBody(req);
        const analysis = analyzeConflict(
          body.base ?? "",
          body.clientA ?? body.noteA ?? "",
          body.clientB ?? body.noteB ?? ""
        );
        sendJson(res, 200, analysis);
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
