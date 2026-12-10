import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createWikiServer } from "../src/server.js";
import { diffWords } from "../src/sync.js";
import { NoteVault, rewriteWikilinks } from "../src/vault.js";

async function startTempServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wiki-m3-"));
  const server = createWikiServer({ vaultDir: tmpDir });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    tmpDir,
    baseUrl,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test("CRUD endpoints create, read, update, and delete notes while refreshing backlinks", async () => {
  const ctx = await startTempServer();
  try {
    // Create two linked notes via POST /api/notes
    const createA = await fetch(`${ctx.baseUrl}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Hub Note",
        content: "# Hub Note\n\nSee [[Target Note]] for details.",
      }),
    });
    assert.equal(createA.status, 200);
    const dataA = await createA.json();
    assert.equal(dataA.note.slug, "hub-note");
    assert.equal(dataA.graph.brokenLinks.length, 1);

    const createB = await fetch(`${ctx.baseUrl}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Target Note",
        content: "# Target Note\n\nInitial target body.",
      }),
    });
    assert.equal(createB.status, 200);
    const dataB = await createB.json();
    assert.equal(dataB.note.slug, "target-note");
    assert.equal(dataB.graph.brokenLinks.length, 0);
    assert.deepEqual(dataB.graph.backlinks["target-note"], [{ slug: "hub-note", title: "Hub Note" }]);

    // Read single note via GET /api/notes/:id
    const getB = await fetch(`${ctx.baseUrl}/api/notes/target-note`);
    assert.equal(getB.status, 200);
    const gotB = await getB.json();
    assert.equal(gotB.note.title, "Target Note");
    assert.equal(gotB.note.backlinks.length, 1);

    // Update content in-place via PUT /api/notes/:id
    const updateB = await fetch(`${ctx.baseUrl}/api/notes/target-note`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: "target-note",
        title: "Target Note",
        content: "# Target Note\n\nUpdated body linking back to [[hub-note]].",
      }),
    });
    assert.equal(updateB.status, 200);
    const updatedB = await updateB.json();
    assert.equal(updatedB.renamed, false);
    assert.equal(updatedB.note.revision, 2);
    assert.deepEqual(updatedB.graph.backlinks["hub-note"], [{ slug: "target-note", title: "Target Note" }]);

    // Delete via DELETE /api/notes/:id and confirm backlink graph refreshes
    const delB = await fetch(`${ctx.baseUrl}/api/notes/target-note`, { method: "DELETE" });
    assert.equal(delB.status, 200);
    const deleted = await delB.json();
    assert.equal(deleted.deleted, true);
    assert.equal(deleted.graph.nodeCount, 1);
    assert.deepEqual(deleted.graph.brokenLinks, [{ from: "hub-note", target: "target-note" }]);

    // Missing note returns 404
    const missingGet = await fetch(`${ctx.baseUrl}/api/notes/target-note`);
    assert.equal(missingGet.status, 404);
    const missingDel = await fetch(`${ctx.baseUrl}/api/notes/target-note`, { method: "DELETE" });
    assert.equal(missingDel.status, 404);
  } finally {
    await ctx.close();
  }
});

test("PUT /api/notes/:id rename rewrites wikilinks and refreshes backlink graph", async () => {
  const ctx = await startTempServer();
  try {
    await fetch(`${ctx.baseUrl}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Overview",
        content: "# Overview\n\nLinks to [[Sync Engine]] and [[sync-engine|Sync Docs]] and [[sync-engine#spec|Spec]].",
      }),
    });
    await fetch(`${ctx.baseUrl}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Sync Engine",
        content: "# Sync Engine\n\nCore sync notes.",
      }),
    });
    await fetch(`${ctx.baseUrl}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Existing Target",
        content: "# Existing Target\n\nAlready exists.",
      }),
    });

    // Collision returns 409
    const collision = await fetch(`${ctx.baseUrl}/api/notes/sync-engine`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Existing Target", newSlug: "existing-target" }),
    });
    assert.equal(collision.status, 409);

    // Rename sync-engine -> replication-engine
    const renameRes = await fetch(`${ctx.baseUrl}/api/notes/sync-engine`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Replication Engine",
        newSlug: "replication-engine",
      }),
    });
    assert.equal(renameRes.status, 200);
    const renamed = await renameRes.json();

    assert.equal(renamed.renamed, true);
    assert.equal(renamed.previousSlug, "sync-engine");
    assert.equal(renamed.note.slug, "replication-engine");
    assert.equal(renamed.note.title, "Replication Engine");
    assert.deepEqual(renamed.rewrittenNotes, [{ slug: "overview", linksUpdated: 3 }]);
    assert.equal(renamed.graph.brokenLinks.length, 0);
    assert.deepEqual(renamed.graph.backlinks["replication-engine"], [
      { slug: "overview", title: "Overview" },
    ]);
    assert.equal(renamed.graph.backlinks["sync-engine"], undefined);

    // Old slug is gone, overview content was rewritten
    const oldRes = await fetch(`${ctx.baseUrl}/api/notes/sync-engine`);
    assert.equal(oldRes.status, 404);

    const overviewRes = await fetch(`${ctx.baseUrl}/api/notes/overview`);
    const overviewData = await overviewRes.json();
    assert.equal(
      overviewData.note.content,
      "# Overview\n\nLinks to [[replication-engine]] and [[replication-engine|Sync Docs]] and [[replication-engine#spec|Spec]]."
    );

    // Export endpoint returns complete JSON snapshot
    const exportRes = await fetch(`${ctx.baseUrl}/api/export`);
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get("content-disposition") || "", /attachment; filename="local-wiki-vault-/);
    const exported = await exportRes.json();
    assert.equal(exported.noteCount, 3);
    assert.equal(exported.notes.length, 3);
    assert.ok(exported.notes.some((n) => n.slug === "replication-engine"));
    assert.equal(exported.graph.nodeCount, 3);
  } finally {
    await ctx.close();
  }
});

test("rewriteWikilinks and NoteVault.renameNote handle aliases and unchanged targets cleanly", () => {
  const res = rewriteWikilinks(
    "Keep [[other]] and rewrite [[Old Page]] and [[old-page|Custom Label]].",
    "old-page",
    "new-page"
  );
  assert.equal(res.count, 2);
  assert.equal(res.content, "Keep [[other]] and rewrite [[new-page]] and [[new-page|Custom Label]].");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wiki-rename-"));
  try {
    const vault = new NoteVault(tmpDir);
    assert.equal(vault.renameNote("missing", { title: "New" }), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("word-level diff and LWW reconnect output match known pair of offline edits", async () => {
  const textA = "Local wiki uses naive LWW sync with timestamps.";
  const textB = "Local wiki uses deterministic LWW merge with timestamps and diff.";

  const directDiff = diffWords(textA, textB);
  assert.equal(directDiff.identical, false);
  assert.deepEqual(directDiff.removals, ["naive", "sync"]);
  assert.deepEqual(directDiff.additions, ["deterministic", "merge", "and", "diff"]);
  assert.equal(directDiff.stats.removedWords, 2);
  assert.equal(directDiff.stats.addedWords, 4);

  // Verify ops reconstruct both sides exactly
  const reconstructedA = directDiff.ops
    .filter((op) => op.type !== "insert")
    .map((op) => op.value)
    .join("");
  const reconstructedB = directDiff.ops
    .filter((op) => op.type !== "delete")
    .map((op) => op.value)
    .join("");
  assert.equal(reconstructedA, textA);
  assert.equal(reconstructedB, textB);

  // Verify HTTP /api/sync/diff and /api/sync/lww endpoints together
  const ctx = await startTempServer();
  try {
    const diffRes = await fetch(`${ctx.baseUrl}/api/sync/diff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ textA, textB }),
    });
    assert.equal(diffRes.status, 200);
    const httpDiff = await diffRes.json();
    assert.deepEqual(httpDiff.removals, ["naive", "sync"]);
    assert.deepEqual(httpDiff.additions, ["deterministic", "merge", "and", "diff"]);

    const lwwRes = await fetch(`${ctx.baseUrl}/api/sync/lww`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientA: [{ slug: "sync-note", title: "Sync Note", content: textA, updatedAt: 1000, clientId: "client-a" }],
        clientB: [{ slug: "sync-note", title: "Sync Note", content: textB, updatedAt: 1500, clientId: "client-b" }],
      }),
    });
    assert.equal(lwwRes.status, 200);
    const lww = await lwwRes.json();
    assert.equal(lww.merged[0].content, textB);
    assert.equal(lww.conflicts.length, 1);
    assert.equal(lww.conflicts[0].winnerClient, "client-b");
    assert.equal(lww.conflicts[0].overwrittenClient, "client-a");
  } finally {
    await ctx.close();
  }
});
