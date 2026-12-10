/**
 * Naive Last-Write-Wins (LWW) two-client sync stub.
 * Demonstrates baseline whole-note overwrite semantics prior to implementing a sequence CRDT.
 */

export function resolveLwwNote(noteA, noteB) {
  if (!noteA) return { winner: noteB, source: "client-b", conflict: false };
  if (!noteB) return { winner: noteA, source: "client-a", conflict: false };

  const sameContent = noteA.content === noteB.content && noteA.title === noteB.title;
  if (noteA.updatedAt > noteB.updatedAt) {
    return { winner: { ...noteA }, source: "client-a", conflict: !sameContent };
  }
  if (noteB.updatedAt > noteA.updatedAt) {
    return { winner: { ...noteB }, source: "client-b", conflict: !sameContent };
  }

  // Deterministic tie-breaker on clientId
  const cmp = String(noteA.clientId).localeCompare(String(noteB.clientId));
  if (cmp >= 0) {
    return { winner: { ...noteA }, source: "client-a", conflict: !sameContent };
  }
  return { winner: { ...noteB }, source: "client-b", conflict: !sameContent };
}

export function syncLwwStores(notesA, notesB) {
  const mapA = new Map(notesA.map((n) => [n.slug, n]));
  const mapB = new Map(notesB.map((n) => [n.slug, n]));
  const allSlugs = Array.from(new Set([...mapA.keys(), ...mapB.keys()])).sort();

  const merged = [];
  const conflicts = [];

  for (const slug of allSlugs) {
    const a = mapA.get(slug) || null;
    const b = mapB.get(slug) || null;
    const outcome = resolveLwwNote(a, b);
    merged.push(outcome.winner);
    if (outcome.conflict) {
      conflicts.push({
        slug,
        winnerClient: outcome.source,
        winnerUpdatedAt: outcome.winner.updatedAt,
        overwrittenClient: outcome.source === "client-a" ? "client-b" : "client-a",
      });
    }
  }

  return { merged, conflicts };
}
