const wikiView = document.getElementById("wiki-view");
const graphView = document.getElementById("graph-view");
const syncView = document.getElementById("sync-view");

const tabWiki = document.getElementById("tab-wiki");
const tabGraph = document.getElementById("tab-graph");
const tabSync = document.getElementById("tab-sync");

const toggleLeftBtn = document.getElementById("toggle-left-sidebar");
const toggleRightBtn = document.getElementById("toggle-right-inspector");
const closeLeftBtn = document.getElementById("close-left-sidebar");
const closeRightBtn = document.getElementById("close-right-inspector");
const drawerBackdrop = document.getElementById("drawer-backdrop");

const searchInput = document.getElementById("search-input");
const clearSearchBtn = document.getElementById("clear-search-btn");
const searchStatus = document.getElementById("search-status");
const searchResults = document.getElementById("search-results");
const newNoteBtn = document.getElementById("new-note-btn");
const vaultStats = document.getElementById("vault-stats");
const tagChipsContainer = document.getElementById("tag-chips");
const clearTagBtn = document.getElementById("clear-tag-btn");
const filteredNoteCount = document.getElementById("filtered-note-count");
const noteList = document.getElementById("note-list");

const noteTitleInput = document.getElementById("note-title");
const noteEditor = document.getElementById("note-editor");
const saveNoteBtn = document.getElementById("save-note-btn");
const noteMeta = document.getElementById("note-meta");
const dirtyIndicator = document.getElementById("dirty-indicator");
const editorCounts = document.getElementById("editor-counts");
const notePreview = document.getElementById("note-preview");
const splitContainer = document.getElementById("split-container");
const modeButtons = document.querySelectorAll(".mode-btn[data-mode]");

const headingOutlineList = document.getElementById("heading-outline");
const outlineCountBadge = document.getElementById("outline-count");
const backlinksList = document.getElementById("backlinks-list");
const backlinksCountBadge = document.getElementById("backlinks-count");
const brokenLinksList = document.getElementById("broken-links-list");
const brokenLinksCountBadge = document.getElementById("broken-links-count");

const graphCanvas = document.getElementById("graph-canvas");
const graphSummary = document.getElementById("graph-summary");
const graphShowBrokenToggle = document.getElementById("graph-show-broken");
const graphZoomInBtn = document.getElementById("graph-zoom-in");
const graphZoomOutBtn = document.getElementById("graph-zoom-out");
const graphResetBtn = document.getElementById("graph-reset-view");
const graphReheatBtn = document.getElementById("graph-reheat");
const graphNodeCard = document.getElementById("graph-node-card");
const graphCardTitle = document.getElementById("graph-card-title");
const graphCardBadge = document.getElementById("graph-card-badge");
const graphCardMeta = document.getElementById("graph-card-meta");
const graphOpenNoteBtn = document.getElementById("graph-open-note-btn");
const graphClearSelectBtn = document.getElementById("graph-clear-select-btn");

const syncTsA = document.getElementById("sync-ts-a");
const syncTsB = document.getElementById("sync-ts-b");
const syncTextA = document.getElementById("sync-text-a");
const syncTextB = document.getElementById("sync-text-b");
const runSyncBtn = document.getElementById("run-sync-btn");
const syncConflictStatus = document.getElementById("sync-conflict-status");
const syncMergedOut = document.getElementById("sync-merged-out");
const syncNoteSelect = document.getElementById("sync-note-select");
const syncResetBtn = document.getElementById("sync-reset-btn");
const syncStatusA = document.getElementById("sync-status-a");
const syncStatusB = document.getElementById("sync-status-b");
const syncBumpA = document.getElementById("sync-bump-a");
const syncBumpB = document.getElementById("sync-bump-b");
const syncDiffStats = document.getElementById("sync-diff-stats");
const syncDiffOut = document.getElementById("sync-diff-out");
const syncApplyLwwBtn = document.getElementById("sync-apply-lww-btn");
const syncMergeLogList = document.getElementById("sync-merge-log");
const syncLogCount = document.getElementById("sync-log-count");
const syncClearLogBtn = document.getElementById("sync-clear-log-btn");

const quickSwitchBtn = document.getElementById("quick-switch-btn");
const exportVaultBtn = document.getElementById("export-vault-btn");
const dailyNoteBtn = document.getElementById("daily-note-btn");
const toastBanner = document.getElementById("toast-banner");

const renameNoteBtn = document.getElementById("rename-note-btn");
const deleteNoteBtn = document.getElementById("delete-note-btn");
const renameBar = document.getElementById("rename-bar");
const renameInput = document.getElementById("rename-input");
const renameRewriteLinks = document.getElementById("rename-rewrite-links");
const renameError = document.getElementById("rename-error");
const confirmRenameBtn = document.getElementById("confirm-rename-btn");
const cancelRenameBtn = document.getElementById("cancel-rename-btn");

const deleteBar = document.getElementById("delete-bar");
const deletePromptText = document.getElementById("delete-prompt-text");
const confirmDeleteBtn = document.getElementById("confirm-delete-btn");
const cancelDeleteBtn = document.getElementById("cancel-delete-btn");

const quickSwitcherModal = document.getElementById("quick-switcher-modal");
const quickSwitcherInput = document.getElementById("quick-switcher-input");
const quickSwitcherList = document.getElementById("quick-switcher-list");
const quickSwitcherClose = document.getElementById("quick-switcher-close");

let notes = [];
let graphData = {
  nodeCount: 0,
  edgeCount: 0,
  forwardLinks: {},
  backlinks: {},
  brokenLinks: [],
  orphans: [],
};
let activeSlug = null;
let activeView = "wiki";
let selectedTag = null;
let isDirty = false;
let liveBrokenTargets = [];
let leftCollapsed = window.innerWidth <= 1120;
let rightCollapsed = window.innerWidth <= 1120;
let syncBaseSlug = null;
let syncBaseContent = "";
let lastLwwWinner = null;
let syncMergeLog = [];
let toastTimer = null;
let quickSwitchMatches = [];
let quickSwitchSelectedIdx = 0;

function slugifyClient(input) {
  return String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function isDrawerBreakpoint() {
  return window.innerWidth <= 1120;
}

function applySidebarLayout() {
  wikiView.classList.toggle("left-collapsed", leftCollapsed);
  wikiView.classList.toggle("right-collapsed", rightCollapsed);

  toggleLeftBtn.setAttribute("aria-expanded", String(!leftCollapsed));
  toggleRightBtn.setAttribute("aria-expanded", String(!rightCollapsed));
  toggleLeftBtn.classList.toggle("active", !leftCollapsed && activeView === "wiki");
  toggleRightBtn.classList.toggle("active", !rightCollapsed && activeView === "wiki");

  const showBackdrop = activeView === "wiki" && isDrawerBreakpoint() && (!leftCollapsed || !rightCollapsed);
  drawerBackdrop.classList.toggle("hidden", !showBackdrop);
}

function closeDrawersOnNarrowScreen() {
  if (!isDrawerBreakpoint()) return;
  leftCollapsed = true;
  rightCollapsed = true;
  applySidebarLayout();
}

function setDirty(dirty) {
  isDirty = dirty;
  dirtyIndicator.classList.toggle("hidden", !dirty);
}

function updateEditorCounts() {
  const text = noteEditor.value || "";
  const lines = text ? text.split("\n").length : 0;
  editorCounts.textContent = `${text.length} chars · ${lines} lines`;
}

function setEditorMode(mode) {
  splitContainer.classList.remove("mode-split", "mode-edit", "mode-preview");
  splitContainer.classList.add(`mode-${mode}`);
  for (const btn of modeButtons) {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  }
}

function switchView(view) {
  activeView = view;
  wikiView.classList.toggle("hidden", view !== "wiki");
  graphView.classList.toggle("hidden", view !== "graph");
  syncView.classList.toggle("hidden", view !== "sync");

  tabWiki.classList.toggle("active", view === "wiki");
  tabGraph.classList.toggle("active", view === "graph");
  tabSync.classList.toggle("active", view === "sync");

  const inWiki = view === "wiki";
  toggleLeftBtn.disabled = !inWiki;
  toggleRightBtn.disabled = !inWiki;
  toggleLeftBtn.style.opacity = inWiki ? "1" : "0.4";
  toggleRightBtn.style.opacity = inWiki ? "1" : "0.4";

  applySidebarLayout();

  if (view === "graph") {
    graphController.activate();
  }
}

/* ---------- Tag Chips & Note Explorer ---------- */

function computeTagCounts() {
  const counts = new Map();
  for (const note of notes) {
    for (const tag of note.tags || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

function renderTagChips() {
  tagChipsContainer.innerHTML = "";
  const tagCounts = computeTagCounts();
  clearTagBtn.classList.toggle("hidden", !selectedTag);

  if (tagCounts.length === 0) {
    const empty = document.createElement("span");
    empty.className = "muted";
    empty.textContent = "No #tags yet";
    tagChipsContainer.appendChild(empty);
    return;
  }

  const allChip = document.createElement("button");
  allChip.type = "button";
  allChip.className = `tag-chip${selectedTag === null ? " active" : ""}`;
  allChip.textContent = "All";
  allChip.addEventListener("click", () => setSelectedTag(null));
  tagChipsContainer.appendChild(allChip);

  for (const item of tagCounts) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `tag-chip${selectedTag === item.tag ? " active" : ""}`;

    const label = document.createElement("span");
    label.textContent = `#${item.tag}`;
    const count = document.createElement("span");
    count.className = "tag-chip-count";
    count.textContent = String(item.count);

    chip.appendChild(label);
    chip.appendChild(count);
    chip.addEventListener("click", () => {
      setSelectedTag(selectedTag === item.tag ? null : item.tag);
    });
    tagChipsContainer.appendChild(chip);
  }
}

function setSelectedTag(tag) {
  selectedTag = tag ? String(tag).replace(/^#/, "").toLowerCase() : null;
  renderTagChips();
  renderNoteList();
  if (searchInput.value.trim()) {
    runBm25Search();
  }
}

function getFilteredNotes() {
  if (!selectedTag) return notes;
  return notes.filter((note) => (note.tags || []).includes(selectedTag));
}

function renderNoteList() {
  const visibleNotes = getFilteredNotes();
  filteredNoteCount.textContent = selectedTag
    ? `${visibleNotes.length} of ${notes.length}`
    : String(notes.length);

  noteList.innerHTML = "";
  if (visibleNotes.length === 0) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = selectedTag ? `No notes tagged #${selectedTag}.` : "No notes in vault.";
    noteList.appendChild(li);
    return;
  }

  for (const note of visibleNotes) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "note-item-btn";
    if (note.slug === activeSlug) btn.classList.add("active");

    const titleSpan = document.createElement("span");
    titleSpan.className = "note-item-title";
    titleSpan.textContent = note.title;

    const metaSpan = document.createElement("span");
    metaSpan.className = "note-item-meta";
    metaSpan.textContent = `r${note.revision}`;

    btn.appendChild(titleSpan);
    btn.appendChild(metaSpan);
    btn.addEventListener("click", () => {
      selectNote(note.slug);
      closeDrawersOnNarrowScreen();
    });
    li.appendChild(btn);
    noteList.appendChild(li);
  }
}

/* ---------- BM25 Ranked Search ---------- */

let searchTimer = null;
async function runBm25Search() {
  const q = searchInput.value.trim();
  clearSearchBtn.classList.toggle("hidden", !q);

  if (!q) {
    searchStatus.classList.add("hidden");
    searchResults.classList.add("hidden");
    searchResults.innerHTML = "";
    return;
  }

  const params = new URLSearchParams({ q, limit: "25" });
  if (selectedTag) params.set("tag", selectedTag);

  try {
    const res = await fetch(`/api/search?${params.toString()}`);
    const data = await res.json();
    const hits = data.results || [];

    searchStatus.textContent = selectedTag
      ? `${hits.length} BM25 hit${hits.length === 1 ? "" : "s"} in #${selectedTag}`
      : `${hits.length} BM25 hit${hits.length === 1 ? "" : "s"}`;
    searchStatus.classList.remove("hidden");

    searchResults.innerHTML = "";
    if (hits.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.style.padding = "4px 6px";
      empty.textContent = "No matching notes.";
      searchResults.appendChild(empty);
    } else {
      for (const hit of hits) {
        const row = document.createElement("div");
        row.className = "search-hit";
        row.setAttribute("role", "option");

        const top = document.createElement("div");
        top.className = "search-hit-top";

        const title = document.createElement("span");
        title.className = "search-hit-title";
        title.textContent = hit.title;

        const score = document.createElement("span");
        score.className = "score-badge";
        score.textContent = `${Number(hit.score || 0).toFixed(2)}`;
        score.title = `BM25 score (${hit.matchCount} matches)`;

        top.appendChild(title);
        top.appendChild(score);
        row.appendChild(top);

        if (hit.snippet) {
          const snippet = document.createElement("div");
          snippet.className = "search-hit-snippet";
          snippet.textContent = hit.snippet;
          row.appendChild(snippet);
        }

        row.addEventListener("click", () => {
          selectNote(hit.slug);
          closeDrawersOnNarrowScreen();
        });
        searchResults.appendChild(row);
      }
    }
    searchResults.classList.remove("hidden");
  } catch {
    searchStatus.textContent = "Search unavailable";
    searchStatus.classList.remove("hidden");
  }
}

/* ---------- Right Inspector: Outline, Backlinks, Broken Links ---------- */

function renderOutline(outline) {
  const entries = Array.isArray(outline) ? outline : [];
  outlineCountBadge.textContent = String(entries.length);
  headingOutlineList.innerHTML = "";

  if (entries.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-msg";
    li.textContent = "No headings in note.";
    headingOutlineList.appendChild(li);
    return;
  }

  for (const item of entries) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "inspector-link-btn outline-btn";
    btn.style.setProperty("--level", String(Math.min(6, Math.max(1, item.level))));

    const text = document.createElement("span");
    text.textContent = item.text;
    text.style.overflow = "hidden";
    text.style.textOverflow = "ellipsis";
    text.style.whiteSpace = "nowrap";

    const lvl = document.createElement("span");
    lvl.className = "outline-level";
    lvl.textContent = `H${item.level}`;

    btn.appendChild(text);
    btn.appendChild(lvl);
    btn.addEventListener("click", () => {
      if (splitContainer.classList.contains("mode-edit")) {
        setEditorMode("split");
      }
      const anchor = notePreview.querySelector(`#${CSS.escape(item.id)}`);
      if (anchor) {
        const headingEl = anchor.nextElementSibling || anchor;
        headingEl.scrollIntoView({ behavior: "smooth", block: "start" });
        headingEl.classList.remove("heading-flash");
        void headingEl.offsetWidth;
        headingEl.classList.add("heading-flash");
      }
      closeDrawersOnNarrowScreen();
    });

    li.appendChild(btn);
    headingOutlineList.appendChild(li);
  }
}

function renderBacklinks(backlinks) {
  const entries = Array.isArray(backlinks) ? backlinks : [];
  backlinksCountBadge.textContent = String(entries.length);
  backlinksList.innerHTML = "";

  if (entries.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-msg";
    li.textContent = "No inbound backlinks.";
    backlinksList.appendChild(li);
    return;
  }

  for (const bl of entries) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "inspector-link-btn";
    btn.textContent = bl.title;
    btn.addEventListener("click", () => {
      selectNote(bl.slug);
      closeDrawersOnNarrowScreen();
    });
    li.appendChild(btn);
    backlinksList.appendChild(li);
  }
}

function collectBrokenTargetsFromPreview() {
  const seen = new Set();
  const list = [];
  for (const el of notePreview.querySelectorAll("a.wikilink.broken[data-note-slug]")) {
    const slug = el.getAttribute("data-note-slug");
    if (slug && !seen.has(slug)) {
      seen.add(slug);
      list.push(slug);
    }
  }
  return list;
}

function renderBrokenLinks() {
  liveBrokenTargets = collectBrokenTargetsFromPreview();
  const otherVaultBroken = (graphData.brokenLinks || []).filter((b) => b.from !== activeSlug);
  const totalCount = liveBrokenTargets.length + otherVaultBroken.length;

  brokenLinksCountBadge.textContent = String(totalCount);
  brokenLinksList.innerHTML = "";

  if (totalCount === 0) {
    const li = document.createElement("li");
    li.className = "empty-msg";
    li.textContent = "No broken wikilinks.";
    brokenLinksList.appendChild(li);
    return;
  }

  for (const targetSlug of liveBrokenTargets) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "inspector-link-btn broken-link-btn";
    btn.title = "Click to create missing note";

    const label = document.createElement("span");
    label.textContent = `[[${targetSlug}]]`;
    const action = document.createElement("span");
    action.className = "outline-level";
    action.textContent = "+ Create";

    btn.appendChild(label);
    btn.appendChild(action);
    btn.addEventListener("click", () => {
      startNewNote(titleFromSlug(targetSlug));
      closeDrawersOnNarrowScreen();
    });
    li.appendChild(btn);
    brokenLinksList.appendChild(li);
  }

  if (otherVaultBroken.length > 0) {
    const sub = document.createElement("li");
    sub.className = "inspector-sublabel";
    sub.textContent = "Elsewhere in vault";
    brokenLinksList.appendChild(sub);

    for (const item of otherVaultBroken) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "inspector-link-btn broken-link-btn";
      btn.title = `Open ${item.from} to fix link`;

      const label = document.createElement("span");
      label.textContent = `[[${item.target}]]`;
      const src = document.createElement("span");
      src.className = "broken-source";
      src.textContent = `in ${item.from}`;

      btn.appendChild(label);
      btn.appendChild(src);
      btn.addEventListener("click", () => {
        selectNote(item.from);
        closeDrawersOnNarrowScreen();
      });
      li.appendChild(btn);
      brokenLinksList.appendChild(li);
    }
  }
}

/* ---------- Note Selection, Live Render, Save & New ---------- */

function showToast(message, variant = "info") {
  clearTimeout(toastTimer);
  toastBanner.textContent = message;
  toastBanner.className = `toast-banner ${variant}`;
  toastBanner.classList.remove("hidden");
  toastTimer = setTimeout(() => {
    toastBanner.classList.add("hidden");
  }, 3000);
}

function closeInlineBars() {
  renameBar.classList.add("hidden");
  deleteBar.classList.add("hidden");
  renameError.classList.add("hidden");
  renameError.textContent = "";
}

function updateNoteActionButtons() {
  const hasSavedNote = Boolean(activeSlug && notes.some((n) => n.slug === activeSlug));
  renameNoteBtn.disabled = !hasSavedNote;
  deleteNoteBtn.disabled = !hasSavedNote;
}

function populateSyncNoteSelect() {
  const current = syncBaseSlug && notes.some((n) => n.slug === syncBaseSlug)
    ? syncBaseSlug
    : (activeSlug && notes.some((n) => n.slug === activeSlug) ? activeSlug : (notes[0] && notes[0].slug));

  syncNoteSelect.innerHTML = "";
  for (const note of notes) {
    const opt = document.createElement("option");
    opt.value = note.slug;
    opt.textContent = `${note.title} (${note.slug}.md)`;
    if (note.slug === current) opt.selected = true;
    syncNoteSelect.appendChild(opt);
  }
}

function setClientConnectionState(state) {
  const isOnline = state === "online";
  syncStatusA.textContent = isOnline ? "Reconnected" : "Offline";
  syncStatusB.textContent = isOnline ? "Reconnected" : "Offline";
  syncStatusA.className = `sync-pill ${isOnline ? "online" : "offline"}`;
  syncStatusB.className = `sync-pill ${isOnline ? "online" : "offline"}`;
}

function seedSyncLab(slug) {
  const note = notes.find((n) => n.slug === slug);
  if (!note) return;

  syncBaseSlug = note.slug;
  syncBaseContent = note.content;
  if (syncNoteSelect.value !== note.slug) {
    syncNoteSelect.value = note.slug;
  }

  const baseTs = Math.floor(note.updatedAt || Date.now());
  syncTsA.value = String(baseTs + 100);
  syncTsB.value = String(baseTs + 250);
  syncTextA.value = note.content + "\n\n- Offline edit from Client A";
  syncTextB.value = note.content + "\n\n- Offline edit from Client B";
  lastLwwWinner = null;
  syncApplyLwwBtn.disabled = true;
  setClientConnectionState("offline");

  syncDiffStats.textContent = "Pending reconnect";
  syncDiffOut.textContent = "Click Reconnect to compute word-level additions and removals.";
  syncDiffOut.className = "diff-out muted";
  syncConflictStatus.textContent = "Click Reconnect to compare timestamps and resolve with LWW.";
  syncConflictStatus.className = "sync-status muted";
  syncMergedOut.textContent = "";
}

function selectNote(slug) {
  const note = notes.find((n) => n.slug === slug);
  if (!note) return;

  closeInlineBars();
  activeSlug = note.slug;
  noteTitleInput.value = note.title;
  noteEditor.value = note.content;
  notePreview.innerHTML = note.html;
  noteMeta.textContent = `${note.slug}.md · rev ${note.revision}`;
  setDirty(false);
  updateEditorCounts();
  updateNoteActionButtons();

  renderOutline(note.outline);
  renderBacklinks(note.backlinks);
  renderBrokenLinks();

  seedSyncLab(note.slug);

  renderNoteList();
  if (activeView === "graph") {
    graphController.draw();
  }
}

function startNewNote(initialTitle = "") {
  closeInlineBars();
  const cleanTitle = String(initialTitle || "").trim();
  const heading = cleanTitle || "New Note";
  activeSlug = null;
  noteTitleInput.value = cleanTitle;
  noteEditor.value = `# ${heading}\n\nLink back to [[index]].\n`;
  noteMeta.textContent = "unsaved";
  setDirty(true);
  updateEditorCounts();
  updateNoteActionButtons();
  renderNoteList();
  renderBacklinks([]);
  triggerLiveRender();
  noteTitleInput.focus();
}

let renderTimer = null;
async function triggerLiveRender() {
  try {
    const res = await fetch("/api/render", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: noteEditor.value }),
    });
    const data = await res.json();
    notePreview.innerHTML = data.html || "";
    renderOutline(data.outline || []);
    renderBrokenLinks();
  } catch {
    // Ignore transient network errors while typing
  }
}

async function saveActiveNote() {
  const title = noteTitleInput.value.trim() || "Untitled Note";
  saveNoteBtn.disabled = true;
  saveNoteBtn.textContent = "Saving...";
  try {
    const isExisting = Boolean(activeSlug && notes.some((n) => n.slug === activeSlug));
    const url = isExisting ? `/api/notes/${encodeURIComponent(activeSlug)}` : "/api/notes";
    const method = isExisting ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: isExisting ? activeSlug : title,
        title,
        content: noteEditor.value,
        clientId: "web-ui",
      }),
    });
    const data = await res.json();
    if (res.ok && data.note) {
      await refreshVault(data.note.slug);
      showToast(isExisting ? `Saved "${data.note.title}"` : `Created "${data.note.title}"`, "success");
    } else if (data.error) {
      showToast(data.error, "danger");
    }
  } finally {
    saveNoteBtn.disabled = false;
    saveNoteBtn.textContent = "Save";
  }
}

function openRenameBar() {
  if (!activeSlug) return;
  deleteBar.classList.add("hidden");
  renameError.classList.add("hidden");
  renameInput.value = noteTitleInput.value.trim() || activeSlug;
  renameBar.classList.remove("hidden");
  renameInput.focus();
  renameInput.select();
}

async function submitRename() {
  if (!activeSlug) return;
  const nextTitle = renameInput.value.trim();
  const nextSlug = slugifyClient(nextTitle);
  if (!nextSlug) {
    renameError.textContent = "Enter a title with alphanumeric characters.";
    renameError.classList.remove("hidden");
    return;
  }

  confirmRenameBtn.disabled = true;
  try {
    const res = await fetch(`/api/notes/${encodeURIComponent(activeSlug)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: nextTitle,
        newSlug: nextSlug,
        content: noteEditor.value,
        rewriteLinks: renameRewriteLinks.checked,
        clientId: "web-ui",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      renameError.textContent = data.error || "Rename failed.";
      renameError.classList.remove("hidden");
      return;
    }
    closeInlineBars();
    await refreshVault(data.note.slug);
    const updatedCount = (data.rewrittenNotes || []).length;
    const suffix = updatedCount > 0 ? ` (${updatedCount} linking note${updatedCount === 1 ? "" : "s"} updated)` : "";
    showToast(`Renamed to "${data.note.title}"${suffix}`, "success");
  } finally {
    confirmRenameBtn.disabled = false;
  }
}

function openDeleteBar() {
  if (!activeSlug) return;
  renameBar.classList.add("hidden");
  const note = notes.find((n) => n.slug === activeSlug);
  const title = note ? note.title : activeSlug;
  const blCount = note ? (note.backlinks || []).length : 0;
  const blNote = blCount > 0 ? ` (${blCount} inbound backlink${blCount === 1 ? "" : "s"} will become broken)` : "";
  deletePromptText.textContent = `Delete "${title}" (${activeSlug}.md)?${blNote}`;
  deleteBar.classList.remove("hidden");
  confirmDeleteBtn.focus();
}

async function submitDelete() {
  if (!activeSlug) return;
  const slugToDelete = activeSlug;
  confirmDeleteBtn.disabled = true;
  try {
    const res = await fetch(`/api/notes/${encodeURIComponent(slugToDelete)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Delete failed.", "danger");
      return;
    }
    closeInlineBars();
    activeSlug = null;
    await refreshVault();
    showToast(`Deleted "${slugToDelete}.md"`, "info");
  } finally {
    confirmDeleteBtn.disabled = false;
  }
}

async function openOrCreateDailyNote() {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const dateStr = `${yyyy}-${mm}-${dd}`;
  const dailySlug = `daily-${dateStr}`;

  switchView("wiki");
  if (notes.some((n) => n.slug === dailySlug)) {
    selectNote(dailySlug);
    closeDrawersOnNarrowScreen();
    showToast(`Opened daily note ${dateStr}`, "info");
    return;
  }

  const content = [
    `# Daily Note ${dateStr}`,
    "",
    "Tags: #daily",
    "",
    "## Focus",
    "",
    "- [ ] Review open vault tasks",
    "",
    "## Notes",
    "",
    "Connected to [[index]].",
    "",
  ].join("\n");

  const res = await fetch("/api/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: dailySlug,
      title: `Daily Note ${dateStr}`,
      content,
      clientId: "web-ui",
    }),
  });
  const data = await res.json();
  if (res.ok && data.note) {
    await refreshVault(data.note.slug);
    closeDrawersOnNarrowScreen();
    showToast(`Created daily note ${dateStr}`, "success");
  }
}

async function exportVaultJson() {
  exportVaultBtn.disabled = true;
  try {
    const res = await fetch("/api/export");
    if (!res.ok) {
      showToast("Failed to export vault.", "danger");
      return;
    }
    const payload = await res.json();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const a = document.createElement("a");
    a.href = url;
    a.download = `local-wiki-vault-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${payload.noteCount} notes to JSON`, "success");
  } finally {
    exportVaultBtn.disabled = false;
  }
}

/* ---------- Ctrl+K Fuzzy Quick Switcher ---------- */

function fuzzyMatchScore(query, text) {
  const q = String(query || "").trim().toLowerCase();
  const t = String(text || "");
  const tLower = t.toLowerCase();
  if (!q) return { score: 0, indices: [] };

  let qi = 0;
  let score = 0;
  let consecutive = 0;
  const indices = [];

  for (let ti = 0; ti < tLower.length && qi < q.length; ti += 1) {
    if (tLower[ti] === q[qi]) {
      indices.push(ti);
      consecutive += 1;
      score += 10 + consecutive * 6;
      if (ti === 0 || /[\s\-_/]/.test(tLower[ti - 1])) {
        score += 14;
      }
      qi += 1;
    } else {
      consecutive = 0;
    }
  }

  if (qi !== q.length) return null;
  if (tLower.startsWith(q)) score += 30;
  score -= Math.min(25, t.length - q.length);
  return { score, indices };
}

function buildHighlightedTitle(title, indices) {
  const frag = document.createDocumentFragment();
  if (!indices || indices.length === 0) {
    frag.appendChild(document.createTextNode(title));
    return frag;
  }
  const matchSet = new Set(indices);
  let i = 0;
  while (i < title.length) {
    const isMatch = matchSet.has(i);
    let j = i + 1;
    while (j < title.length && matchSet.has(j) === isMatch) j += 1;
    const chunk = title.slice(i, j);
    if (isMatch) {
      const mark = document.createElement("mark");
      mark.textContent = chunk;
      frag.appendChild(mark);
    } else {
      frag.appendChild(document.createTextNode(chunk));
    }
    i = j;
  }
  return frag;
}

function renderQuickSwitcherList() {
  const q = quickSwitcherInput.value.trim();
  if (!q) {
    quickSwitchMatches = notes
      .slice()
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || a.title.localeCompare(b.title))
      .map((note) => ({ note, indices: [], score: 0 }));
  } else {
    const scored = [];
    for (const note of notes) {
      const titleHit = fuzzyMatchScore(q, note.title);
      const slugHit = fuzzyMatchScore(q, note.slug);
      if (!titleHit && !slugHit) continue;
      const bestScore = Math.max(
        titleHit ? titleHit.score + 8 : -Infinity,
        slugHit ? slugHit.score : -Infinity
      );
      scored.push({
        note,
        indices: titleHit ? titleHit.indices : [],
        score: bestScore,
      });
    }
    scored.sort((a, b) => b.score - a.score || a.note.title.localeCompare(b.note.title));
    quickSwitchMatches = scored;
  }

  if (quickSwitchSelectedIdx >= quickSwitchMatches.length) {
    quickSwitchSelectedIdx = Math.max(0, quickSwitchMatches.length - 1);
  }

  quickSwitcherList.innerHTML = "";
  if (quickSwitchMatches.length === 0) {
    const li = document.createElement("li");
    li.className = "muted";
    li.style.padding = "12px 10px";
    li.textContent = `No notes matching "${q}".`;
    quickSwitcherList.appendChild(li);
    return;
  }

  quickSwitchMatches.forEach((entry, idx) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `quick-switcher-item${idx === quickSwitchSelectedIdx ? " selected" : ""}`;
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(idx === quickSwitchSelectedIdx));

    const titleSpan = document.createElement("span");
    titleSpan.className = "quick-switcher-title";
    titleSpan.appendChild(buildHighlightedTitle(entry.note.title, entry.indices));

    const metaSpan = document.createElement("span");
    metaSpan.className = "quick-switcher-meta";
    const bl = (entry.note.backlinks || []).length;
    metaSpan.textContent = `${entry.note.slug}.md · ${bl} bl`;

    btn.appendChild(titleSpan);
    btn.appendChild(metaSpan);
    btn.addEventListener("mouseenter", () => {
      quickSwitchSelectedIdx = idx;
      updateQuickSwitcherSelection();
    });
    btn.addEventListener("click", () => {
      chooseQuickSwitchEntry(entry.note.slug);
    });

    li.appendChild(btn);
    quickSwitcherList.appendChild(li);
  });
}

function updateQuickSwitcherSelection() {
  const buttons = quickSwitcherList.querySelectorAll(".quick-switcher-item");
  buttons.forEach((btn, idx) => {
    const selected = idx === quickSwitchSelectedIdx;
    btn.classList.toggle("selected", selected);
    btn.setAttribute("aria-selected", String(selected));
    if (selected) {
      btn.scrollIntoView({ block: "nearest" });
    }
  });
}

function chooseQuickSwitchEntry(slug) {
  closeQuickSwitcher();
  switchView("wiki");
  selectNote(slug);
  closeDrawersOnNarrowScreen();
}

function openQuickSwitcher() {
  quickSwitcherInput.value = "";
  quickSwitchSelectedIdx = 0;
  quickSwitcherModal.classList.remove("hidden");
  renderQuickSwitcherList();
  quickSwitcherInput.focus();
}

function closeQuickSwitcher() {
  quickSwitcherModal.classList.add("hidden");
}

/* ---------- Sync Lab Diff & Merge Log ---------- */

function renderWordDiff(ops) {
  syncDiffOut.innerHTML = "";
  syncDiffOut.className = "diff-out";
  if (!Array.isArray(ops) || ops.length === 0) {
    syncDiffOut.textContent = "(empty)";
    return;
  }
  const frag = document.createDocumentFragment();
  for (const op of ops) {
    if (op.type === "insert") {
      const ins = document.createElement("ins");
      ins.className = "diff-add";
      ins.textContent = op.value;
      frag.appendChild(ins);
    } else if (op.type === "delete") {
      const del = document.createElement("del");
      del.className = "diff-del";
      del.textContent = op.value;
      frag.appendChild(del);
    } else {
      frag.appendChild(document.createTextNode(op.value));
    }
  }
  syncDiffOut.appendChild(frag);
}

function renderSyncMergeLog() {
  syncLogCount.textContent = String(syncMergeLog.length);
  syncMergeLogList.innerHTML = "";

  if (syncMergeLog.length === 0) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "No reconnect events yet.";
    syncMergeLogList.appendChild(li);
    return;
  }

  for (const entry of syncMergeLog) {
    const li = document.createElement("li");
    li.className = "sync-log-entry";

    const meta = document.createElement("div");
    meta.className = "sync-log-meta";

    const time = document.createElement("span");
    time.className = "sync-log-time";
    time.textContent = entry.time;

    const desc = document.createElement("span");
    desc.textContent = entry.conflict
      ? `${entry.slug}.md: ${entry.winnerClient} won (ts=${entry.winnerTs}), ${entry.overwrittenClient} overwritten`
      : `${entry.slug}.md: clients identical (no conflict)`;

    meta.appendChild(time);
    meta.appendChild(desc);

    const badges = document.createElement("div");
    badges.className = "sync-log-badges";

    const addBadge = document.createElement("span");
    addBadge.className = "log-badge add";
    addBadge.textContent = `+${entry.addedWords}w`;

    const delBadge = document.createElement("span");
    delBadge.className = "log-badge del";
    delBadge.textContent = `-${entry.removedWords}w`;

    const winBadge = document.createElement("span");
    winBadge.className = "log-badge winner";
    winBadge.textContent = entry.conflict ? `LWW: ${entry.winnerClient}` : "Clean";

    badges.appendChild(addBadge);
    badges.appendChild(delBadge);
    badges.appendChild(winBadge);

    li.appendChild(meta);
    li.appendChild(badges);
    syncMergeLogList.appendChild(li);
  }
}

async function refreshVault(preferredSlug = null) {
  const res = await fetch("/api/notes");
  const data = await res.json();
  notes = data.notes || [];
  graphData = data.graph || {
    nodeCount: notes.length,
    edgeCount: 0,
    forwardLinks: {},
    backlinks: {},
    brokenLinks: [],
    orphans: [],
  };

  const brokenCount = (graphData.brokenLinks || []).length;
  vaultStats.textContent = brokenCount > 0
    ? `${graphData.nodeCount} notes · ${graphData.edgeCount} links · ${brokenCount} broken`
    : `${graphData.nodeCount} notes · ${graphData.edgeCount} links`;

  renderTagChips();
  populateSyncNoteSelect();
  graphController.syncWithVault();

  const target = preferredSlug && notes.some((n) => n.slug === preferredSlug)
    ? preferredSlug
    : (activeSlug && notes.some((n) => n.slug === activeSlug) ? activeSlug : (notes[0] && notes[0].slug));

  if (target) {
    selectNote(target);
  } else {
    activeSlug = null;
    noteTitleInput.value = "";
    noteEditor.value = "";
    notePreview.innerHTML = "";
    noteMeta.textContent = "empty vault";
    updateEditorCounts();
    updateNoteActionButtons();
    renderOutline([]);
    renderBacklinks([]);
    renderBrokenLinks();
    renderNoteList();
  }
}

/* ---------- Interactive Force-Directed Canvas Knowledge Graph ---------- */

class KnowledgeGraphController {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.nodes = [];
    this.edges = [];
    this.nodeMap = new Map();
    this.neighbors = new Map();

    this.panX = 0;
    this.panY = 0;
    this.zoom = 1;
    this.alpha = 1;
    this.rafId = null;

    this.hoveredId = null;
    this.selectedId = null;
    this.dragMode = null; // "node" | "pan" | null
    this.dragNode = null;
    this.pointerStart = { x: 0, y: 0 };
    this.pointerMoved = 0;
    this.lastPan = { x: 0, y: 0 };
    this.showBroken = true;

    this.bindEvents();
  }

  bindEvents() {
    const resizeObserver = new ResizeObserver(() => {
      if (activeView === "graph") {
        this.resizeCanvas();
        this.draw();
      }
    });
    resizeObserver.observe(this.canvas.parentElement);

    this.canvas.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    window.addEventListener("pointermove", (e) => this.onPointerMove(e));
    window.addEventListener("pointerup", (e) => this.onPointerUp(e));
    window.addEventListener("pointercancel", (e) => this.onPointerUp(e));
    this.canvas.addEventListener("dblclick", (e) => this.onDoubleClick(e));
    this.canvas.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    this.canvas.addEventListener("pointerleave", () => {
      if (!this.dragMode && this.hoveredId !== null) {
        this.hoveredId = null;
        this.canvas.classList.remove("hovering-node");
        this.draw();
      }
    });

    graphShowBrokenToggle.addEventListener("change", () => {
      this.showBroken = graphShowBrokenToggle.checked;
      this.syncWithVault();
      if (activeView === "graph") {
        this.reheat(0.6);
      }
    });

    graphZoomInBtn.addEventListener("click", () => this.zoomBy(1.22));
    graphZoomOutBtn.addEventListener("click", () => this.zoomBy(0.82));
    graphResetBtn.addEventListener("click", () => this.fitToView());
    graphReheatBtn.addEventListener("click", () => this.reheat(1.0));
    graphClearSelectBtn.addEventListener("click", () => this.selectNode(null));
    graphOpenNoteBtn.addEventListener("click", () => {
      if (!this.selectedId) return;
      const node = this.nodeMap.get(this.selectedId);
      if (!node) return;
      switchView("wiki");
      if (node.type === "broken") {
        startNewNote(titleFromSlug(node.id));
      } else {
        selectNote(node.id);
      }
    });
  }

  activate() {
    this.resizeCanvas();
    if (this.nodes.length > 0 && this.alpha > 0.02) {
      this.startLoop();
    } else {
      this.draw();
    }
  }

  resizeCanvas() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = dpr;
  }

  syncWithVault() {
    const prevPositions = new Map(this.nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
    const existingSet = new Set(notes.map((n) => n.slug));
    const nextNodes = [];
    const nextMap = new Map();
    const nextEdges = [];
    const nextNeighbors = new Map();

    const addNeighbor = (a, b) => {
      if (!nextNeighbors.has(a)) nextNeighbors.set(a, new Set());
      nextNeighbors.get(a).add(b);
    };

    const totalNotes = Math.max(1, notes.length);
    notes.forEach((note, idx) => {
      const prev = prevPositions.get(note.slug);
      const angle = (idx / totalNotes) * Math.PI * 2;
      const spread = 90 + (idx % 3) * 45;
      const node = {
        id: note.slug,
        title: note.title,
        type: "note",
        tags: note.tags || [],
        degree: 0,
        x: prev ? prev.x : Math.cos(angle) * spread,
        y: prev ? prev.y : Math.sin(angle) * spread,
        vx: 0,
        vy: 0,
      };
      nextNodes.push(node);
      nextMap.set(node.id, node);
      nextNeighbors.set(node.id, new Set());
    });

    for (const [fromSlug, targets] of Object.entries(graphData.forwardLinks || {})) {
      if (!nextMap.has(fromSlug)) continue;
      for (const targetSlug of targets) {
        if (fromSlug === targetSlug) continue;
        if (existingSet.has(targetSlug)) {
          nextEdges.push({ source: fromSlug, target: targetSlug, broken: false });
          nextMap.get(fromSlug).degree += 1;
          nextMap.get(targetSlug).degree += 1;
          addNeighbor(fromSlug, targetSlug);
          addNeighbor(targetSlug, fromSlug);
        }
      }
    }

    const brokenList = graphData.brokenLinks || [];
    if (this.showBroken) {
      let brokenIdx = 0;
      for (const b of brokenList) {
        if (!nextMap.has(b.from)) continue;
        if (!nextMap.has(b.target)) {
          const prev = prevPositions.get(b.target);
          const sourceNode = nextMap.get(b.from);
          const angle = (brokenIdx * 2.1) + 0.5;
          brokenIdx += 1;
          const ghost = {
            id: b.target,
            title: b.target,
            type: "broken",
            tags: [],
            degree: 0,
            x: prev ? prev.x : sourceNode.x + Math.cos(angle) * 75,
            y: prev ? prev.y : sourceNode.y + Math.sin(angle) * 75,
            vx: 0,
            vy: 0,
          };
          nextNodes.push(ghost);
          nextMap.set(ghost.id, ghost);
          nextNeighbors.set(ghost.id, new Set());
        }
        nextEdges.push({ source: b.from, target: b.target, broken: true });
        nextMap.get(b.from).degree += 1;
        nextMap.get(b.target).degree += 1;
        addNeighbor(b.from, b.target);
        addNeighbor(b.target, b.from);
      }
    }

    this.nodes = nextNodes;
    this.nodeMap = nextMap;
    this.edges = nextEdges;
    this.neighbors = nextNeighbors;

    if (this.selectedId && !this.nodeMap.has(this.selectedId)) {
      this.selectNode(null);
    }

    const brokenEdgeCount = nextEdges.filter((e) => e.broken).length;
    const validEdgeCount = nextEdges.length - brokenEdgeCount;
    graphSummary.textContent = brokenEdgeCount > 0
      ? `${notes.length} notes · ${validEdgeCount} links · ${brokenEdgeCount} broken`
      : `${notes.length} notes · ${validEdgeCount} links`;

    this.reheat(0.85);
  }

  getNodeRadius(node) {
    if (node.type === "broken") return 7;
    return 7 + Math.min(9, node.degree * 1.15);
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - (this.width || rect.width) / 2 - this.panX) / this.zoom,
      y: (sy - (this.height || rect.height) / 2 - this.panY) / this.zoom,
    };
  }

  hitTest(worldX, worldY) {
    const pad = 6 / this.zoom;
    for (let i = this.nodes.length - 1; i >= 0; i -= 1) {
      const node = this.nodes[i];
      const r = this.getNodeRadius(node) + pad;
      const dx = worldX - node.x;
      const dy = worldY - node.y;
      if (dx * dx + dy * dy <= r * r) {
        return node;
      }
    }
    return null;
  }

  onPointerDown(e) {
    if (e.button !== 0) return;
    const world = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.hitTest(world.x, world.y);

    this.pointerStart = { x: e.clientX, y: e.clientY };
    this.pointerMoved = 0;

    if (hit) {
      this.dragMode = "node";
      this.dragNode = hit;
      this.hoveredId = hit.id;
      this.canvas.classList.add("dragging");
      this.canvas.setPointerCapture(e.pointerId);
      this.reheat(0.35);
    } else {
      this.dragMode = "pan";
      this.dragNode = null;
      this.lastPan = { x: e.clientX, y: e.clientY };
      this.canvas.classList.add("dragging");
      this.canvas.setPointerCapture(e.pointerId);
    }
  }

  onPointerMove(e) {
    if (this.dragMode === "node" && this.dragNode) {
      const dx = e.clientX - this.pointerStart.x;
      const dy = e.clientY - this.pointerStart.y;
      this.pointerMoved = Math.hypot(dx, dy);
      const world = this.screenToWorld(e.clientX, e.clientY);
      this.dragNode.x = world.x;
      this.dragNode.y = world.y;
      this.dragNode.vx = 0;
      this.dragNode.vy = 0;
      this.alpha = Math.max(this.alpha, 0.25);
      this.startLoop();
      return;
    }

    if (this.dragMode === "pan") {
      const dx = e.clientX - this.lastPan.x;
      const dy = e.clientY - this.lastPan.y;
      this.pointerMoved += Math.hypot(dx, dy);
      this.panX += dx;
      this.panY += dy;
      this.lastPan = { x: e.clientX, y: e.clientY };
      this.draw();
      return;
    }

    if (activeView !== "graph" || e.target !== this.canvas) return;
    const world = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.hitTest(world.x, world.y);
    const nextHovered = hit ? hit.id : null;
    if (nextHovered !== this.hoveredId) {
      this.hoveredId = nextHovered;
      this.canvas.classList.toggle("hovering-node", nextHovered !== null);
      this.draw();
    }
  }

  onPointerUp(e) {
    if (!this.dragMode) return;
    if (this.dragMode === "node" && this.dragNode && this.pointerMoved < 5) {
      this.selectNode(this.dragNode.id);
    } else if (this.dragMode === "pan" && this.pointerMoved < 5) {
      this.selectNode(null);
    }

    this.dragMode = null;
    this.dragNode = null;
    this.canvas.classList.remove("dragging");
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }
  }

  onDoubleClick(e) {
    const world = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.hitTest(world.x, world.y);
    if (!hit) return;
    switchView("wiki");
    if (hit.type === "broken") {
      startNewNote(titleFromSlug(hit.id));
    } else {
      selectNote(hit.id);
    }
  }

  onWheel(e) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    this.zoomAt(sx, sy, factor);
  }

  zoomBy(factor) {
    const cx = (this.width || 600) / 2;
    const cy = (this.height || 400) / 2;
    this.zoomAt(cx, cy, factor);
  }

  zoomAt(screenX, screenY, factor) {
    const prevZoom = this.zoom;
    const nextZoom = Math.min(4.0, Math.max(0.25, prevZoom * factor));
    if (nextZoom === prevZoom) return;

    const w = this.width || this.canvas.clientWidth;
    const h = this.height || this.canvas.clientHeight;
    const worldX = (screenX - w / 2 - this.panX) / prevZoom;
    const worldY = (screenY - h / 2 - this.panY) / prevZoom;

    this.zoom = nextZoom;
    this.panX = screenX - w / 2 - worldX * nextZoom;
    this.panY = screenY - h / 2 - worldY * nextZoom;
    this.draw();
  }

  fitToView() {
    if (this.nodes.length === 0) {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;
      this.draw();
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of this.nodes) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    }

    const w = this.width || this.canvas.clientWidth || 600;
    const h = this.height || this.canvas.clientHeight || 400;
    const spanX = Math.max(120, maxX - minX + 100);
    const spanY = Math.max(120, maxY - minY + 100);
    const nextZoom = Math.min(1.6, Math.max(0.35, Math.min(w / spanX, h / spanY) * 0.85));

    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    this.zoom = nextZoom;
    this.panX = -midX * nextZoom;
    this.panY = -midY * nextZoom;
    this.draw();
  }

  selectNode(nodeId) {
    this.selectedId = nodeId;
    if (!nodeId || !this.nodeMap.has(nodeId)) {
      graphNodeCard.classList.add("hidden");
      this.draw();
      return;
    }

    const node = this.nodeMap.get(nodeId);
    const neighborCount = (this.neighbors.get(nodeId) || new Set()).size;
    graphCardTitle.textContent = node.type === "broken" ? `[[${node.id}]]` : node.title;
    graphCardBadge.textContent = node.type === "broken" ? "Missing" : `${neighborCount} links`;
    graphCardBadge.className = `count-badge${node.type === "broken" ? " danger" : ""}`;

    if (node.type === "broken") {
      graphCardMeta.textContent = `Referenced by ${neighborCount} note${neighborCount === 1 ? "" : "s"}. Not created yet.`;
      graphOpenNoteBtn.textContent = "Create Note";
    } else {
      const tagsText = node.tags.length > 0 ? ` · ${node.tags.map((t) => "#" + t).join(" ")}` : "";
      graphCardMeta.textContent = `${node.id}.md${tagsText}`;
      graphOpenNoteBtn.textContent = "Open Note";
    }

    graphNodeCard.classList.remove("hidden");
    this.draw();
  }

  reheat(amount = 0.8) {
    this.alpha = Math.max(this.alpha, amount);
    if (activeView === "graph") {
      this.startLoop();
    }
  }

  startLoop() {
    if (this.rafId !== null) return;
    const tick = () => {
      this.rafId = null;
      if (activeView !== "graph") return;

      this.stepPhysics();
      this.draw();

      if (this.alpha > 0.008 || this.dragMode === "node") {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stepPhysics() {
    const count = this.nodes.length;
    if (count === 0) return;

    const repulsion = 2400;
    const springK = 0.032;
    const gravity = 0.016;
    const damping = 0.84;

    // Pairwise Coulomb repulsion
    for (let i = 0; i < count; i += 1) {
      const a = this.nodes[i];
      for (let j = i + 1; j < count; j += 1) {
        const b = this.nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = 0.7;
          dy = 0.7;
          distSq = 1;
        }
        const dist = Math.sqrt(distSq);
        const clampedDistSq = Math.max(280, distSq);
        const force = (repulsion * this.alpha) / clampedDistSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // Spring attraction along wikilink and broken edges
    for (const edge of this.edges) {
      const s = this.nodeMap.get(edge.source);
      const t = this.nodeMap.get(edge.target);
      if (!s || !t) continue;

      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const rest = edge.broken ? 78 : 105;
      const force = (dist - rest) * springK * this.alpha;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      s.vx += fx;
      s.vy += fy;
      t.vx -= fx;
      t.vy -= fy;
    }

    // Centering gravity and integration
    for (const node of this.nodes) {
      if (this.dragMode === "node" && this.dragNode === node) continue;

      node.vx = (node.vx - node.x * gravity * this.alpha) * damping;
      node.vy = (node.vy - node.y * gravity * this.alpha) * damping;

      const speed = Math.hypot(node.vx, node.vy);
      if (speed > 18) {
        node.vx = (node.vx / speed) * 18;
        node.vy = (node.vy / speed) * 18;
      }

      node.x += node.vx;
      node.y += node.vy;
    }

    if (this.dragMode !== "node") {
      this.alpha *= 0.985;
    }
  }

  drawArrowhead(ctx, x1, y1, x2, y2, targetRadius, color, size = 6) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < targetRadius + 8) return;
    const ux = dx / len;
    const uy = dy / len;
    const tipX = x2 - ux * (targetRadius + 3);
    const tipY = y2 - uy * (targetRadius + 3);
    const angle = Math.atan2(uy, ux);

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - size * Math.cos(angle - 0.42), tipY - size * Math.sin(angle - 0.42));
    ctx.lineTo(tipX - size * Math.cos(angle + 0.42), tipY - size * Math.sin(angle + 0.42));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  draw() {
    if (!this.ctx || !this.width || !this.height) return;
    const ctx = this.ctx;
    const dpr = this.dpr || 1;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.translate(this.width / 2 + this.panX, this.height / 2 + this.panY);
    ctx.scale(this.zoom, this.zoom);

    const focusId = this.hoveredId || this.selectedId;
    const focusNeighbors = focusId ? (this.neighbors.get(focusId) || new Set()) : null;

    // Draw edges first
    for (const edge of this.edges) {
      const s = this.nodeMap.get(edge.source);
      const t = this.nodeMap.get(edge.target);
      if (!s || !t) continue;

      const isIncident = focusId !== null && (edge.source === focusId || edge.target === focusId);
      const dim = focusId !== null && !isIncident;

      ctx.save();
      ctx.globalAlpha = dim ? 0.1 : (isIncident ? 0.95 : 0.65);

      if (edge.broken) {
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = isIncident ? 2.1 / Math.sqrt(this.zoom) : 1.5 / Math.sqrt(this.zoom);
      } else {
        ctx.setLineDash([]);
        ctx.strokeStyle = isIncident ? "#a78bfa" : "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = isIncident ? 2.0 / Math.sqrt(this.zoom) : 1.15 / Math.sqrt(this.zoom);
      }

      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const arrowColor = edge.broken ? "#ef4444" : (isIncident ? "#a78bfa" : "rgba(148, 163, 184, 0.55)");
      this.drawArrowhead(ctx, s.x, s.y, t.x, t.y, this.getNodeRadius(t), arrowColor, isIncident ? 7 : 5.5);
      ctx.restore();
    }

    // Draw nodes
    for (const node of this.nodes) {
      const r = this.getNodeRadius(node);
      const isFocus = focusId === node.id;
      const isNeighbor = focusNeighbors ? focusNeighbors.has(node.id) : false;
      const dim = focusId !== null && !isFocus && !isNeighbor;
      const isActiveNote = node.id === activeSlug;

      ctx.save();
      ctx.globalAlpha = dim ? 0.14 : 1;

      if (isFocus) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 5, 0, Math.PI * 2);
        ctx.fillStyle = node.type === "broken" ? "rgba(239, 68, 68, 0.22)" : "rgba(139, 108, 255, 0.28)";
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2);

      if (node.type === "broken") {
        ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
        ctx.fill();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = isActiveNote ? "#38bdf8" : (isFocus ? "#a78bfa" : "#8b6cff");
        ctx.fill();
        ctx.strokeStyle = isFocus || isNeighbor ? "#f8fafc" : "#c4b5fd";
        ctx.lineWidth = isFocus ? 2 : 1.1;
        ctx.stroke();
      }

      // Draw labels for focused/neighbor nodes or when zoomed in / high degree
      const showLabel = isFocus || isNeighbor || isActiveNote || this.zoom >= 0.72 || node.degree >= 4;
      if (showLabel) {
        const fontSize = Math.max(10, Math.min(13, 11.5 / Math.pow(this.zoom, 0.25)));
        ctx.font = `${isFocus ? "600 " : ""}${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const labelText = node.type === "broken" ? `${node.title} (missing)` : node.title;
        ctx.fillStyle = node.type === "broken" ? "#fca5a5" : (isFocus ? "#ffffff" : "#cbd5e1");
        ctx.fillText(labelText, node.x, node.y + r + 5);
      }

      ctx.restore();
    }

    ctx.restore();
  }
}

const graphController = new KnowledgeGraphController(graphCanvas);

/* ---------- Event Listeners ---------- */

toggleLeftBtn.addEventListener("click", () => {
  if (activeView !== "wiki") return;
  leftCollapsed = !leftCollapsed;
  if (!leftCollapsed && isDrawerBreakpoint()) {
    rightCollapsed = true;
  }
  applySidebarLayout();
});

toggleRightBtn.addEventListener("click", () => {
  if (activeView !== "wiki") return;
  rightCollapsed = !rightCollapsed;
  if (!rightCollapsed && isDrawerBreakpoint()) {
    leftCollapsed = true;
  }
  applySidebarLayout();
});

closeLeftBtn.addEventListener("click", () => {
  leftCollapsed = true;
  applySidebarLayout();
});

closeRightBtn.addEventListener("click", () => {
  rightCollapsed = true;
  applySidebarLayout();
});

drawerBackdrop.addEventListener("click", () => {
  leftCollapsed = true;
  rightCollapsed = true;
  applySidebarLayout();
});

window.addEventListener("resize", () => {
  applySidebarLayout();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!quickSwitcherModal.classList.contains("hidden")) {
      e.preventDefault();
      closeQuickSwitcher();
      return;
    }
    if (!renameBar.classList.contains("hidden") || !deleteBar.classList.contains("hidden")) {
      e.preventDefault();
      closeInlineBars();
      return;
    }
  }

  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === "k") {
    e.preventDefault();
    if (quickSwitcherModal.classList.contains("hidden")) {
      openQuickSwitcher();
    } else {
      closeQuickSwitcher();
    }
  } else if (key === "s" && activeView === "wiki") {
    e.preventDefault();
    saveActiveNote();
  } else if (key === "b" && activeView === "wiki") {
    e.preventDefault();
    toggleLeftBtn.click();
  } else if (key === "i" && activeView === "wiki") {
    e.preventDefault();
    toggleRightBtn.click();
  }
});

for (const btn of modeButtons) {
  btn.addEventListener("click", () => setEditorMode(btn.dataset.mode));
}

notePreview.addEventListener("click", (evt) => {
  const tagEl = evt.target.closest("span.tag[data-tag]");
  if (tagEl) {
    const tag = tagEl.getAttribute("data-tag");
    setSelectedTag(selectedTag === tag ? null : tag);
    if (leftCollapsed) {
      leftCollapsed = false;
      applySidebarLayout();
    }
    return;
  }

  const link = evt.target.closest("a[data-note-slug]");
  if (link) {
    evt.preventDefault();
    const slug = link.getAttribute("data-note-slug");
    if (notes.some((n) => n.slug === slug)) {
      selectNote(slug);
    } else {
      startNewNote(link.textContent.trim() || titleFromSlug(slug));
    }
    return;
  }

  const anchorLink = evt.target.closest('a[href^="#"]');
  if (anchorLink) {
    const targetId = anchorLink.getAttribute("href").slice(1);
    const targetEl = targetId ? notePreview.querySelector(`#${CSS.escape(targetId)}`) : null;
    if (targetEl) {
      evt.preventDefault();
      const headingEl = targetEl.nextElementSibling || targetEl;
      headingEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
});

noteTitleInput.addEventListener("input", () => {
  setDirty(true);
});

noteEditor.addEventListener("input", () => {
  setDirty(true);
  updateEditorCounts();
  clearTimeout(renderTimer);
  renderTimer = setTimeout(triggerLiveRender, 110);
});

saveNoteBtn.addEventListener("click", saveActiveNote);

newNoteBtn.addEventListener("click", () => {
  startNewNote();
  closeDrawersOnNarrowScreen();
});

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runBm25Search, 110);
});

clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  runBm25Search();
  searchInput.focus();
});

clearTagBtn.addEventListener("click", () => {
  setSelectedTag(null);
});

tabWiki.addEventListener("click", () => switchView("wiki"));
tabGraph.addEventListener("click", () => switchView("graph"));
tabSync.addEventListener("click", () => switchView("sync"));

quickSwitchBtn.addEventListener("click", openQuickSwitcher);
quickSwitcherClose.addEventListener("click", closeQuickSwitcher);
quickSwitcherModal.addEventListener("click", (e) => {
  if (e.target === quickSwitcherModal) closeQuickSwitcher();
});

quickSwitcherInput.addEventListener("input", () => {
  quickSwitchSelectedIdx = 0;
  renderQuickSwitcherList();
});

quickSwitcherInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (quickSwitchMatches.length > 0) {
      quickSwitchSelectedIdx = (quickSwitchSelectedIdx + 1) % quickSwitchMatches.length;
      updateQuickSwitcherSelection();
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (quickSwitchMatches.length > 0) {
      quickSwitchSelectedIdx = (quickSwitchSelectedIdx - 1 + quickSwitchMatches.length) % quickSwitchMatches.length;
      updateQuickSwitcherSelection();
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    const chosen = quickSwitchMatches[quickSwitchSelectedIdx];
    if (chosen) {
      chooseQuickSwitchEntry(chosen.note.slug);
    }
  }
});

exportVaultBtn.addEventListener("click", exportVaultJson);
dailyNoteBtn.addEventListener("click", openOrCreateDailyNote);

renameNoteBtn.addEventListener("click", openRenameBar);
cancelRenameBtn.addEventListener("click", closeInlineBars);
confirmRenameBtn.addEventListener("click", submitRename);
renameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    submitRename();
  }
});

deleteNoteBtn.addEventListener("click", openDeleteBar);
cancelDeleteBtn.addEventListener("click", closeInlineBars);
confirmDeleteBtn.addEventListener("click", submitDelete);

syncNoteSelect.addEventListener("change", () => {
  seedSyncLab(syncNoteSelect.value);
});

syncResetBtn.addEventListener("click", () => {
  if (syncNoteSelect.value) {
    seedSyncLab(syncNoteSelect.value);
    showToast("Sync Lab clients reset to note baseline", "info");
  }
});

syncBumpA.addEventListener("click", () => {
  syncTsA.value = String((Number(syncTsA.value) || Date.now()) + 100);
  setClientConnectionState("offline");
});

syncBumpB.addEventListener("click", () => {
  syncTsB.value = String((Number(syncTsB.value) || Date.now()) + 100);
  setClientConnectionState("offline");
});

syncTextA.addEventListener("input", () => setClientConnectionState("offline"));
syncTextB.addEventListener("input", () => setClientConnectionState("offline"));

syncClearLogBtn.addEventListener("click", () => {
  syncMergeLog = [];
  renderSyncMergeLog();
});

runSyncBtn.addEventListener("click", async () => {
  const slug = syncBaseSlug || activeSlug || slugifyClient(noteTitleInput.value) || "scratch-note";
  const selectedNote = notes.find((n) => n.slug === slug);
  const title = selectedNote ? selectedNote.title : (noteTitleInput.value.trim() || slug);
  const tsA = Number(syncTsA.value) || Date.now();
  const tsB = Number(syncTsB.value) || Date.now();
  const noteA = { slug, title, content: syncTextA.value, updatedAt: tsA, clientId: "client-a" };
  const noteB = { slug, title, content: syncTextB.value, updatedAt: tsB, clientId: "client-b" };

  runSyncBtn.disabled = true;
  runSyncBtn.textContent = "Reconnecting...";
  try {
    const [lwwRes, diffRes, analyzeRes] = await Promise.all([
      fetch("/api/sync/lww", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientA: [noteA], clientB: [noteB] }),
      }),
      fetch("/api/sync/diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ textA: noteA.content, textB: noteB.content }),
      }),
      fetch("/api/sync/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base: syncBaseContent, clientA: noteA, clientB: noteB }),
      }),
    ]);

    const [lwwData, diffData, analyzeData] = await Promise.all([
      lwwRes.json(),
      diffRes.json(),
      analyzeRes.json(),
    ]);

    renderWordDiff(diffData.ops || []);
    const addedWords = diffData.stats ? diffData.stats.addedWords : 0;
    const removedWords = diffData.stats ? diffData.stats.removedWords : 0;
    const overlapCount = analyzeData.summary ? analyzeData.summary.overlappingHunkCount : 0;
    syncDiffStats.textContent = `+${addedWords}w / -${removedWords}w · ${overlapCount} overlap${overlapCount === 1 ? "" : "s"}`;

    const winner = lwwData.merged && lwwData.merged[0];
    lastLwwWinner = winner || null;
    syncApplyLwwBtn.disabled = !lastLwwWinner;
    setClientConnectionState("online");

    const hasConflict = Boolean(lwwData.conflicts && lwwData.conflicts.length > 0);
    if (hasConflict) {
      const c = lwwData.conflicts[0];
      syncConflictStatus.textContent = `LWW conflict on "${c.slug}": ${c.winnerClient} won (ts=${c.winnerUpdatedAt}); ${c.overwrittenClient} overwritten.`;
      syncConflictStatus.className = "sync-status conflict";
    } else {
      syncConflictStatus.textContent = "Clients converged with identical content (no LWW conflict).";
      syncConflictStatus.className = "sync-status clean";
    }
    syncMergedOut.textContent = winner ? winner.content : "";

    const timeLabel = new Date().toTimeString().slice(0, 8);
    syncMergeLog.unshift({
      time: timeLabel,
      slug,
      conflict: hasConflict,
      winnerClient: hasConflict ? lwwData.conflicts[0].winnerClient : (winner ? winner.clientId : "client-a"),
      overwrittenClient: hasConflict ? lwwData.conflicts[0].overwrittenClient : null,
      winnerTs: winner ? winner.updatedAt : tsA,
      addedWords,
      removedWords,
    });
    if (syncMergeLog.length > 25) syncMergeLog.pop();
    renderSyncMergeLog();
  } finally {
    runSyncBtn.disabled = false;
    runSyncBtn.textContent = "Reconnect";
  }
});

syncApplyLwwBtn.addEventListener("click", async () => {
  if (!lastLwwWinner) return;
  const slug = lastLwwWinner.slug;
  const exists = notes.some((n) => n.slug === slug);
  const url = exists ? `/api/notes/${encodeURIComponent(slug)}` : "/api/notes";
  const method = exists ? "PUT" : "POST";
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug,
      title: lastLwwWinner.title,
      content: lastLwwWinner.content,
      updatedAt: lastLwwWinner.updatedAt,
      clientId: lastLwwWinner.clientId || "sync-lab",
    }),
  });
  if (res.ok) {
    await refreshVault(slug);
    showToast(`Applied LWW winner to "${slug}.md"`, "success");
  }
});

applySidebarLayout();
refreshVault("index");
