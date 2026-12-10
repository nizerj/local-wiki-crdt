/**
 * Baseline case-insensitive substring search over vault notes.
 */

export function searchNotes(notes, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return [];

  const results = [];
  for (const note of notes) {
    const titleLower = note.title.toLowerCase();
    const contentLower = note.content.toLowerCase();

    const titleMatches = titleLower.includes(needle) ? 1 : 0;
    let bodyMatches = 0;
    let idx = contentLower.indexOf(needle);
    const firstMatchIdx = idx;
    while (idx !== -1) {
      bodyMatches += 1;
      idx = contentLower.indexOf(needle, idx + needle.length);
    }

    if (titleMatches === 0 && bodyMatches === 0) continue;

    let snippet = "";
    if (firstMatchIdx !== -1) {
      const start = Math.max(0, firstMatchIdx - 40);
      const end = Math.min(note.content.length, firstMatchIdx + needle.length + 60);
      snippet = note.content.slice(start, end).replace(/\s+/g, " ").trim();
      if (start > 0) snippet = "..." + snippet;
      if (end < note.content.length) snippet = snippet + "...";
    } else {
      snippet = note.content.slice(0, 100).replace(/\s+/g, " ").trim();
    }

    results.push({
      slug: note.slug,
      title: note.title,
      matchCount: titleMatches + bodyMatches,
      snippet,
    });
  }

  results.sort((a, b) => b.matchCount - a.matchCount || a.title.localeCompare(b.title));
  return results;
}
