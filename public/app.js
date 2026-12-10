const tabWiki = document.getElementById("tab-wiki");
const tabSync = document.getElementById("tab-sync");
const wikiView = document.getElementById("wiki-view");
const syncView = document.getElementById("sync-view");

const searchInput = document.getElementById("search-input");
const searchResults = document.getElementById("search-results");
const newNoteBtn = document.getElementById("new-note-btn");
const vaultStats = document.getElementById("vault-stats");
const noteList = document.getElementById("note-list");

const noteTitleInput = document.getElementById("note-title");
const noteEditor = document.getElementById("note-editor");
const saveNoteBtn = document.getElementById("save-note-btn");
const noteMeta = document.getElementById("note-meta");
const notePreview = document.getElementById("note-preview");
const backlinksList = document.getElementById("backlinks-list");

const syncTsA = document.getElementById("sync-ts-a");
const syncTsB = document.getElementById("sync-ts-b");
const syncTextA = document.getElementById("sync-text-a");
const syncTextB = document.getElementById("sync-text-b");
const runSyncBtn = document.getElementById("run-sync-btn");
const syncConflictStatus = document.getElementById("sync-conflict-status");
const syncMergedOut = document.getElementById("sync-merged-out");

let notes = [];
let activeSlug = null;

function renderNoteList() {
  noteList.innerHTML = "";
  for (const note of notes) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.textContent = note.title;
    if (note.slug === activeSlug) btn.classList.add("active");
    btn.addEventListener("click", () => selectNote(note.slug));
    li.appendChild(btn);
    noteList.appendChild(li);
  }
}

function selectNote(slug) {
  const note = notes.find((n) => n.slug === slug);
  if (!note) return;
  activeSlug = note.slug;
  noteTitleInput.value = note.title;
  noteEditor.value = note.content;
  notePreview.innerHTML = note.html;
  noteMeta.textContent = `${note.slug}.md · rev ${note.revision}`;

  backlinksList.innerHTML = "";
  if (note.backlinks.length === 0) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "No inbound links yet.";
    backlinksList.appendChild(li);
  } else {
    for (const bl of note.backlinks) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#/note/${bl.slug}`;
      a.className = "wikilink";
      a.textContent = bl.title;
      a.addEventListener("click", (e) => {
        e.preventDefault();
        selectNote(bl.slug);
      });
      li.appendChild(a);
      backlinksList.appendChild(li);
    }
  }

  // Seed two-client sync simulator with diverging edits from current note
  const baseTs = Math.floor(note.updatedAt);
  syncTsA.value = String(baseTs + 100);
  syncTsB.value = String(baseTs + 250);
  syncTextA.value = note.content + "\n\n- Offline note added by Client A";
  syncTextB.value = note.content + "\n\n- Offline note added by Client B";

  renderNoteList();
}

async function refreshVault(preferredSlug = null) {
  const res = await fetch("/api/notes");
  const data = await res.json();
  notes = data.notes;
  vaultStats.textContent = `${data.graph.nodeCount} notes · ${data.graph.edgeCount} wikilinks`;
  const target = preferredSlug && notes.some((n) => n.slug === preferredSlug)
    ? preferredSlug
    : (notes[0] && notes[0].slug);
  if (target) {
    selectNote(target);
  }
}

notePreview.addEventListener("click", (evt) => {
  const link = evt.target.closest("a[data-note-slug]");
  if (!link) return;
  evt.preventDefault();
  const slug = link.getAttribute("data-note-slug");
  if (notes.some((n) => n.slug === slug)) {
    selectNote(slug);
  }
});

let renderTimer = null;
noteEditor.addEventListener("input", () => {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(async () => {
    const res = await fetch("/api/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: noteEditor.value }),
    });
    const data = await res.json();
    notePreview.innerHTML = data.html;
  }, 120);
});

saveNoteBtn.addEventListener("click", async () => {
  const title = noteTitleInput.value.trim() || "Untitled Note";
  const res = await fetch("/api/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: activeSlug || title,
      title,
      content: noteEditor.value,
      clientId: "web-ui",
    }),
  });
  const data = await res.json();
  if (res.ok) {
    await refreshVault(data.note.slug);
  }
});

newNoteBtn.addEventListener("click", () => {
  activeSlug = null;
  noteTitleInput.value = "";
  noteEditor.value = "# New Note\n\nLink back to [[index]].\n";
  notePreview.innerHTML = "<h1>New Note</h1><p>Link back to [[index]].</p>";
  noteMeta.textContent = "unsaved";
  backlinksList.innerHTML = "";
  renderNoteList();
});

searchInput.addEventListener("input", async () => {
  const q = searchInput.value.trim();
  if (!q) {
    searchResults.classList.add("hidden");
    searchResults.innerHTML = "";
    return;
  }
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
  const data = await res.json();
  searchResults.innerHTML = "";
  if (data.results.length === 0) {
    searchResults.textContent = "No matching notes.";
  } else {
    for (const hit of data.results) {
      const div = document.createElement("div");
      div.className = "search-hit";
      div.innerHTML = `<strong>${hit.title}</strong> (${hit.matchCount})<br><span class="muted">${hit.snippet}</span>`;
      div.addEventListener("click", () => {
        selectNote(hit.slug);
        searchResults.classList.add("hidden");
      });
      searchResults.appendChild(div);
    }
  }
  searchResults.classList.remove("hidden");
});

tabWiki.addEventListener("click", () => {
  tabWiki.classList.add("active");
  tabSync.classList.remove("active");
  wikiView.classList.remove("hidden");
  syncView.classList.add("hidden");
});

tabSync.addEventListener("click", () => {
  tabSync.classList.add("active");
  tabWiki.classList.remove("active");
  syncView.classList.remove("hidden");
  wikiView.classList.add("hidden");
});

runSyncBtn.addEventListener("click", async () => {
  const slug = activeSlug || "scratch-note";
  const title = noteTitleInput.value.trim() || slug;
  const res = await fetch("/api/sync/lww", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientA: [{ slug, title, content: syncTextA.value, updatedAt: Number(syncTsA.value), clientId: "client-a" }],
      clientB: [{ slug, title, content: syncTextB.value, updatedAt: Number(syncTsB.value), clientId: "client-b" }],
    }),
  });
  const data = await res.json();
  const winner = data.merged[0];
  if (data.conflicts.length > 0) {
    const c = data.conflicts[0];
    syncConflictStatus.textContent = `Conflict on '${c.slug}': ${c.winnerClient} won (ts=${c.winnerUpdatedAt}); ${c.overwrittenClient} edits dropped by LWW.`;
  } else {
    syncConflictStatus.textContent = "Identical content; no conflict.";
  }
  syncMergedOut.textContent = winner ? winner.content : "";
});

refreshVault("index");
