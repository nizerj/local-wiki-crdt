import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildBacklinkGraph, extractWikilinks } from "../src/graph.js";
import { renderMarkdown } from "../src/markdown.js";
import { searchNotes } from "../src/search.js";
import { createWikiServer } from "../src/server.js";
import { resolveLwwNote, syncLwwStores } from "../src/sync.js";
import { NoteVault, slugify } from "../src/vault.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_VAULT_DIR = path.resolve(__dirname, "../fixtures/vault");

test("NoteVault reads, saves, updates, and deletes markdown notes", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wiki-vault-"));
  try {
    const vault = new NoteVault(tmpDir);
    const created = vault.saveNote({
      title: "Design Notes",
      content: "# Design Notes\n\nInitial body with [[other-note]].",
      updatedAt: 1000,
      clientId: "client-a",
    });
    assert.equal(created.slug, "design-notes");
    assert.equal(created.revision, 1);

    const updated = vault.saveNote({
      slug: "design-notes",
      title: "Design Notes",
      content: "# Design Notes\n\nUpdated body.",
      updatedAt: 2000,
      clientId: "client-a",
    });
    assert.equal(updated.revision, 2);
    assert.equal(vault.listNotes().length, 1);
    assert.equal(vault.getNote("design-notes").content, "# Design Notes\n\nUpdated body.");

    assert.equal(vault.deleteNote("design-notes"), true);
    assert.equal(vault.getNote("design-notes"), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("renderMarkdown formats headings, lists, fenced code, wikilinks, and escapes HTML", () => {
  const md = [
    "# Heading One",
    "",
    "Paragraph with **bold**, *italic*, `inline <tag>`, and <script>alert(1)</script>.",
    "",
    "- Item A linking [[index|Home]]",
    "- Item B linking [[missing-page]]",
    "",
    "```js",
    "const x = 1 < 2;",
    "```",
  ].join("\n");

  const html = renderMarkdown(md, { existingSlugs: new Set(["index"]) });
  assert.match(html, /<h1>Heading One<\/h1>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<code>inline &lt;tag&gt;<\/code>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /class="wikilink">Home<\/a>/);
  assert.match(html, /class="wikilink broken">missing-page<\/a>/);
  assert.match(html, /<pre><code class="language-js">const x = 1 &lt; 2;<\/code><\/pre>/);
});

test("buildBacklinkGraph computes inbound backlinks and broken links", () => {
  const notes = [
    { slug: "alpha", title: "Alpha", content: "Links to [[Beta]] and [[Ghost]]." },
    { slug: "beta", title: "Beta", content: "Back to [[alpha]]." },
    { slug: "lonely", title: "Lonely", content: "No links here." },
  ];
  assert.deepEqual(extractWikilinks(notes[0].content), ["beta", "ghost"]);

  const graph = buildBacklinkGraph(notes);
  assert.equal(graph.nodeCount, 3);
  assert.deepEqual(graph.backlinks.beta, [{ slug: "alpha", title: "Alpha" }]);
  assert.deepEqual(graph.backlinks.alpha, [{ slug: "beta", title: "Beta" }]);
  assert.deepEqual(graph.brokenLinks, [{ from: "alpha", target: "ghost" }]);
  assert.deepEqual(graph.orphans, ["lonely"]);
});

test("searchNotes ranks matching notes and extracts snippets", () => {
  const notes = [
    { slug: "a", title: "Sync Engine", content: "Vector clocks and CRDT sync design." },
    { slug: "b", title: "CRDT Notes", content: "CRDT sequences merge CRDT edits cleanly." },
  ];
  const hits = searchNotes(notes, "crdt");
  assert.equal(hits.length, 2);
  assert.equal(hits[0].slug, "b");
  assert.equal(hits[0].matchCount, 3);
});

test("LWW sync stub resolves conflicts deterministically by timestamp then clientId", () => {
  const noteA = { slug: "doc", title: "Doc", content: "Edit A", updatedAt: 500, clientId: "client-a" };
  const noteB = { slug: "doc", title: "Doc", content: "Edit B", updatedAt: 600, clientId: "client-b" };
  const outcome = resolveLwwNote(noteA, noteB);
  assert.equal(outcome.winner.content, "Edit B");
  assert.equal(outcome.conflict, true);

  // Tie-break when updatedAt matches
  const syncRes = syncLwwStores(
    [{ slug: "doc", title: "Doc", content: "From A", updatedAt: 700, clientId: "client-a" }],
    [{ slug: "doc", title: "Doc", content: "From B", updatedAt: 700, clientId: "client-b" }]
  );
  assert.equal(syncRes.merged[0].content, "From B");
  assert.equal(syncRes.conflicts.length, 1);
  assert.equal(syncRes.conflicts[0].winnerClient, "client-b");
});

test("20-note fixture vault loads cleanly and serves via HTTP", async () => {
  const vault = new NoteVault(FIXTURE_VAULT_DIR);
  const notes = vault.listNotes();
  assert.equal(notes.length, 20);
  const graph = buildBacklinkGraph(notes);
  assert.ok(graph.edgeCount >= 20);
  assert.equal(slugify("Architecture Overview"), "architecture-overview");

  const server = createWikiServer({ vaultDir: FIXTURE_VAULT_DIR });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/notes`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.notes.length, 20);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
