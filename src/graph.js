import { slugify } from "./vault.js";

const WIKILINK_RE = /\[\[([^[\]]+)\]\]/g;

export function extractWikilinks(markdownText) {
  const links = [];
  const seen = new Set();
  const src = String(markdownText || "");
  for (const match of src.matchAll(WIKILINK_RE)) {
    const rawTarget = match[1].split("|")[0].split("#")[0].trim();
    const targetSlug = slugify(rawTarget);
    if (targetSlug && !seen.has(targetSlug)) {
      seen.add(targetSlug);
      links.push(targetSlug);
    }
  }
  return links;
}

export function buildBacklinkGraph(notes) {
  const noteMap = new Map(notes.map((n) => [n.slug, n]));
  const forwardLinks = {};
  const backlinks = {};
  const brokenLinks = [];

  for (const note of notes) {
    forwardLinks[note.slug] = [];
    backlinks[note.slug] = [];
  }

  for (const note of notes) {
    const targets = extractWikilinks(note.content);
    forwardLinks[note.slug] = targets;
    for (const target of targets) {
      if (noteMap.has(target)) {
        backlinks[target].push({ slug: note.slug, title: note.title });
      } else {
        brokenLinks.push({ from: note.slug, target });
      }
    }
  }

  const orphans = notes
    .filter((n) => forwardLinks[n.slug].length === 0 && backlinks[n.slug].length === 0)
    .map((n) => n.slug);

  return {
    nodeCount: notes.length,
    edgeCount: Object.values(forwardLinks).reduce((sum, list) => sum + list.length, 0),
    forwardLinks,
    backlinks,
    brokenLinks,
    orphans,
  };
}
