import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { extractOutline, extractTags, parseMarkdown, renderMarkdown } from "../src/markdown.js";
import { SearchIndex, searchNotes, tokenize } from "../src/search.js";
import { createWikiServer } from "../src/server.js";
import { analyzeConflict, diffWords } from "../src/sync.js";
import { NoteVault } from "../src/vault.js";

test("renderMarkdown supports GFM pipe tables, blockquotes, task checkboxes, inline styles, and heading anchors", () => {
  const md = [
    "# Sync Engine",
    "",
    "Paragraph with **bold**, __also bold__, *italic*, _also italic_, snake_case_id, `inline()`, and #CRDT.",
    "",
    "> Quote line one",
    "> Quote line two",
    ">",
    "> > Nested quote",
    "",
    "- [ ] Pending task",
    "- [x] Completed task",
    "",
    "| Feature | Status | Score |",
    "| :--- | :---: | ---: |",
    "| **BM25** | Ready | 99 |",
    "",
    "## Details",
    "",
    "## Details",
    "",
    "```md",
    "# Heading Inside Code",
    "#ignored-tag",
    "```",
  ].join("\n");

  const html = renderMarkdown(md);

  // Heading anchors and duplicate heading disambiguation
  assert.match(html, /<a id="sync-engine" class="heading-anchor" href="#sync-engine"><\/a><h1>Sync Engine<\/h1>/);
  assert.match(html, /<a id="details" class="heading-anchor" href="#details"><\/a><h2>Details<\/h2>/);
  assert.match(html, /<a id="details-2" class="heading-anchor" href="#details-2"><\/a><h2>Details<\/h2>/);

  // Inline formatting without breaking snake_case
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<strong>also bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<em>also italic<\/em>/);
  assert.match(html, /snake_case_id/);
  assert.match(html, /<code>inline\(\)<\/code>/);
  assert.match(html, /<span class="tag" data-tag="crdt">#CRDT<\/span>/);

  // Blockquotes (multi-line + nested)
  assert.match(html, /<blockquote><p>Quote line one Quote line two<\/p>\n<blockquote><p>Nested quote<\/p><\/blockquote><\/blockquote>/);

  // Task checkboxes
  assert.match(html, /<li class="task-list-item"><input type="checkbox" disabled> Pending task<\/li>/);
  assert.match(html, /<li class="task-list-item"><input type="checkbox" disabled checked> Completed task<\/li>/);

  // GFM pipe table with alignment
  assert.match(html, /<table>\n<thead><tr><th style="text-align:left">Feature<\/th><th style="text-align:center">Status<\/th><th style="text-align:right">Score<\/th><\/tr><\/thead>/);
  assert.match(html, /<tbody>\n<tr><td style="text-align:left"><strong>BM25<\/strong><\/td><td style="text-align:center">Ready<\/td><td style="text-align:right">99<\/td><\/tr>\n<\/tbody>\n<\/table>/);

  // Outline extraction ignores fenced code blocks
  const outline = extractOutline(md);
  assert.deepEqual(outline, [
    { level: 1, text: "Sync Engine", id: "sync-engine" },
    { level: 2, text: "Details", id: "details" },
    { level: 2, text: "Details", id: "details-2" },
  ]);

  // Tag extraction ignores code blocks and inline code
  const tags = extractTags(md);
  assert.deepEqual(tags, ["crdt"]);

  const parsed = parseMarkdown("# One\n\nTag #alpha and #beta.");
  assert.equal(parsed.outline.length, 1);
  assert.deepEqual(parsed.tags, ["alpha", "beta"]);
});

test("extractTags ignores code fences, inline code, links, and URL fragments", () => {
  const md = [
    "# Overview",
    "",
    "Tracked under #architecture and #Sync-Protocol and #architecture.",
    "Ignore `#inline-tag`, [link](https://example.com/#frag), [[wiki#heading]], and https://example.com/#anchor.",
    "",
    "```js",
    "// #inside-fence",
    "```",
  ].join("\n");

  assert.deepEqual(extractTags(md), ["architecture", "sync-protocol"]);
});

test("SearchIndex and searchNotes compute BM25 scores with title/tag boosts and multi-term ranking", () => {
  const notes = [
    {
      slug: "body-only",
      title: "Storage Overview",
      content: "Files persist markdown notes locally and reference replication once.",
    },
    {
      slug: "tag-boosted",
      title: "Protocol Notes",
      content: "Brief memo tagged #replication for offline peers.",
    },
    {
      slug: "title-boosted",
      title: "Replication Guide",
      content: "General overview of peer state transfer.",
    },
    {
      slug: "multi-term",
      title: "Replication Queue",
      content: "Deterministic vector clocks order replication events cleanly.",
    },
  ];

  assert.deepEqual(tokenize("BM25 + #sync-protocol!"), ["bm25", "sync", "protocol"]);

  const singleTerm = searchNotes(notes, "replication");
  assert.equal(singleTerm.length, 4);
  assert.ok(singleTerm[0].score > 0);
  // Title/tag matches outrank single body occurrence
  const bodyIdx = singleTerm.findIndex((r) => r.slug === "body-only");
  const titleIdx = singleTerm.findIndex((r) => r.slug === "title-boosted");
  const tagIdx = singleTerm.findIndex((r) => r.slug === "tag-boosted");
  assert.ok(titleIdx < bodyIdx);
  assert.ok(tagIdx < bodyIdx);

  // Multi-term query ranks doc matching both terms highest
  const multiTerm = searchNotes(notes, "replication vector");
  assert.equal(multiTerm[0].slug, "multi-term");
  assert.deepEqual(multiTerm[0].matchedTerms.sort(), ["replication", "vector"]);

  // requireAll filters to notes containing every query term
  const strict = searchNotes(notes, "replication vector", { requireAll: true });
  assert.equal(strict.length, 1);
  assert.equal(strict[0].slug, "multi-term");

  // Incremental index updates
  const index = new SearchIndex();
  index.build(notes);
  assert.equal(index.getStats().docCount, 4);
  index.addNote({
    slug: "new-note",
    title: "Lamport Clocks",
    content: "Logical clocks for #crdt ordering.",
  });
  assert.equal(index.getStats().docCount, 5);
  assert.equal(index.search("lamport")[0].slug, "new-note");
  assert.equal(index.removeNote("new-note"), true);
  assert.equal(index.search("lamport").length, 0);
});

test("diffWords computes LCS word-level additions, removals, and reconstructible ops", () => {
  const textA = "The quick brown fox jumps over the lazy dog.";
  const textB = "The fast brown fox leaps over the dog.";

  const diff = diffWords(textA, textB);
  assert.equal(diff.identical, false);
  assert.deepEqual(diff.additions, ["fast", "leaps"]);
  assert.deepEqual(diff.removals, ["quick", "jumps", "lazy"]);
  assert.equal(diff.stats.addedWords, 2);
  assert.equal(diff.stats.removedWords, 3);

  // Reconstruct A and B from ops
  const reconstructedA = diff.ops
    .filter((op) => op.type !== "insert")
    .map((op) => op.value)
    .join("");
  const reconstructedB = diff.ops
    .filter((op) => op.type !== "delete")
    .map((op) => op.value)
    .join("");
  assert.equal(reconstructedA, textA);
  assert.equal(reconstructedB, textB);

  const same = diffWords("identical text", "identical text");
  assert.equal(same.identical, true);
  assert.deepEqual(same.hunks, []);
});

test("analyzeConflict detects clean non-overlapping edits vs overlapping hunks alongside LWW baseline", () => {
  const base = "Intro paragraph.\n\nKeep beta and drop legacy.\n\nFooter section.";
  const clientA = "Intro paragraph.\n\nKeep beta.\n\nFooter section.";
  const clientB = "Intro paragraph.\n\nKeep beta and drop legacy.\n\nFooter section with appendix.";

  const clean = analyzeConflict(base, clientA, clientB);
  assert.equal(clean.hasConflict, false);
  assert.equal(clean.autoMergeable, true);
  assert.equal(clean.overlappingHunks.length, 0);
  assert.equal(clean.cleanRemovals.length, 1);
  assert.equal(clean.cleanRemovals[0].client, "client-a");
  assert.deepEqual(clean.cleanRemovals[0].words, ["and", "drop", "legacy"]);
  assert.equal(clean.cleanAdditions.length, 1);
  assert.equal(clean.cleanAdditions[0].client, "client-b");
  assert.deepEqual(clean.cleanAdditions[0].words, ["with", "appendix"]);
  assert.equal(clean.mergedText, "Intro paragraph.\n\nKeep beta.\n\nFooter section with appendix.");

  // Overlapping edits with LWW baseline note objects
  const noteBase = { slug: "sync", title: "Sync", content: "CRDT uses vector clocks today." };
  const noteA = {
    slug: "sync",
    title: "Sync",
    content: "CRDT uses Lamport clocks today.",
    updatedAt: 1000,
    clientId: "client-a",
  };
  const noteB = {
    slug: "sync",
    title: "Sync",
    content: "CRDT uses hybrid clocks today.",
    updatedAt: 1500,
    clientId: "client-b",
  };

  const conflicted = analyzeConflict(noteBase, noteA, noteB);
  assert.equal(conflicted.hasConflict, true);
  assert.equal(conflicted.autoMergeable, false);
  assert.equal(conflicted.overlappingHunks.length, 1);
  assert.equal(conflicted.overlappingHunks[0].baseText, "vector");
  assert.equal(conflicted.overlappingHunks[0].clientAText, "Lamport");
  assert.equal(conflicted.overlappingHunks[0].clientBText, "hybrid");
  assert.match(conflicted.mergedText, /<<<<<<< client-a\nLamport\n=======\nhybrid\n>>>>>>> client-b/);
  assert.equal(conflicted.lwwBaseline.winner.content, "CRDT uses hybrid clocks today.");
  assert.equal(conflicted.lwwBaseline.source, "client-b");
  assert.equal(conflicted.lwwBaseline.conflict, true);

  // Convergent identical concurrent edits produce no conflict
  const convergent = analyzeConflict("alpha beta", "alpha gamma", "alpha gamma");
  assert.equal(convergent.hasConflict, false);
  assert.equal(convergent.mergedText, "alpha gamma");
});

test("HTTP server exposes outline, tags, BM25 scores, and word-diff/conflict endpoints", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wiki-m1-http-"));
  try {
    const vault = new NoteVault(tmpDir);
    vault.saveNote({
      slug: "sync-protocol",
      title: "Sync Protocol",
      content: [
        "# Sync Protocol",
        "",
        "Uses #crdt and #replication.",
        "",
        "## Conflict Handling",
        "",
        "- [x] Implement LWW stub",
        "- [ ] Implement RGA",
      ].join("\n"),
      updatedAt: 1000,
      clientId: "client-a",
    });
    vault.saveNote({
      slug: "search-notes",
      title: "Search Notes",
      content: "# Search Notes\n\nIndexed under #search and #crdt with replication notes.",
      updatedAt: 2000,
      clientId: "client-a",
    });

    const server = createWikiServer({ vaultDir: tmpDir });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Notes list includes outline and tags
      const notesRes = await fetch(`${baseUrl}/api/notes`);
      assert.equal(notesRes.status, 200);
      const notesData = await notesRes.json();
      assert.equal(notesData.notes.length, 2);
      const syncNote = notesData.notes.find((n) => n.slug === "sync-protocol");
      assert.equal(syncNote.outline.length, 2);
      assert.deepEqual(syncNote.tags, ["crdt", "replication"]);

      // Outline endpoint
      const outlineRes = await fetch(`${baseUrl}/api/notes/sync-protocol/outline`);
      assert.equal(outlineRes.status, 200);
      const outlineData = await outlineRes.json();
      assert.deepEqual(outlineData.outline, [
        { level: 1, text: "Sync Protocol", id: "sync-protocol" },
        { level: 2, text: "Conflict Handling", id: "conflict-handling" },
      ]);

      // Tags endpoint
      const tagsRes = await fetch(`${baseUrl}/api/tags`);
      assert.equal(tagsRes.status, 200);
      const tagsData = await tagsRes.json();
      assert.equal(tagsData.totalTags, 3);
      const crdtTag = tagsData.tags.find((t) => t.tag === "crdt");
      assert.equal(crdtTag.count, 2);

      const filteredTagRes = await fetch(`${baseUrl}/api/tags?tag=search`);
      const filteredTagData = await filteredTagRes.json();
      assert.equal(filteredTagData.count, 1);
      assert.equal(filteredTagData.notes[0].slug, "search-notes");

      // BM25 search endpoint
      const searchRes = await fetch(`${baseUrl}/api/search/bm25?q=sync%20replication`);
      assert.equal(searchRes.status, 200);
      const searchData = await searchRes.json();
      assert.equal(searchData.engine, "bm25");
      assert.equal(searchData.results[0].slug, "sync-protocol");
      assert.ok(typeof searchData.results[0].score === "number" && searchData.results[0].score > 0);

      // Word diff endpoint
      const diffRes = await fetch(`${baseUrl}/api/sync/diff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ textA: "hello world", textB: "hello brave world" }),
      });
      assert.equal(diffRes.status, 200);
      const diffData = await diffRes.json();
      assert.deepEqual(diffData.additions, ["brave"]);

      // 3-way conflict analysis endpoint
      const analyzeRes = await fetch(`${baseUrl}/api/sync/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base: "Line one.\nLine two.",
          clientA: "Line one updated.\nLine two.",
          clientB: "Line one.\nLine two extended.",
        }),
      });
      assert.equal(analyzeRes.status, 200);
      const analyzeData = await analyzeRes.json();
      assert.equal(analyzeData.hasConflict, false);
      assert.equal(analyzeData.mergedText, "Line one updated.\nLine two extended.");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
