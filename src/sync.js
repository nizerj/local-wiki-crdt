/**
 * Last-Write-Wins (LWW) two-client sync baseline alongside an LCS word-level
 * diff engine and 3-way conflict analyzer.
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

const MAX_LCS_CELLS = 2_000_000;

export function tokenizeDiffWords(text) {
  return String(text || "").match(/\r\n|\n|[ \t]+|[A-Za-z0-9_-]+|[^\sA-Za-z0-9_-]/g) || [];
}

function isWordToken(token) {
  return /\S/.test(token);
}

function lcsTokenOpsDirect(seqA, seqB) {
  const m = seqA.length;
  const n = seqB.length;
  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (seqA[i] === seqB[j]) {
        dp[i * cols + j] = dp[(i + 1) * cols + (j + 1)] + 1;
      } else {
        const down = dp[(i + 1) * cols + j];
        const right = dp[i * cols + (j + 1)];
        dp[i * cols + j] = down >= right ? down : right;
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (seqA[i] === seqB[j]) {
      ops.push({ type: "equal", token: seqA[i] });
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      ops.push({ type: "delete", token: seqA[i] });
      i += 1;
    } else {
      ops.push({ type: "insert", token: seqB[j] });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: "delete", token: seqA[i] });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: "insert", token: seqB[j] });
    j += 1;
  }
  return ops;
}

function computeTokenOps(tokensA, tokensB) {
  const lenA = tokensA.length;
  const lenB = tokensB.length;

  let prefixLen = 0;
  while (prefixLen < lenA && prefixLen < lenB && tokensA[prefixLen] === tokensB[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < lenA - prefixLen &&
    suffixLen < lenB - prefixLen &&
    tokensA[lenA - 1 - suffixLen] === tokensB[lenB - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const rawOps = [];
  for (let k = 0; k < prefixLen; k += 1) {
    rawOps.push({ type: "equal", token: tokensA[k] });
  }

  const midA = tokensA.slice(prefixLen, lenA - suffixLen);
  const midB = tokensB.slice(prefixLen, lenB - suffixLen);

  if (midA.length === 0) {
    for (const token of midB) {
      rawOps.push({ type: "insert", token });
    }
  } else if (midB.length === 0) {
    for (const token of midA) {
      rawOps.push({ type: "delete", token });
    }
  } else if (midA.length * midB.length <= MAX_LCS_CELLS) {
    rawOps.push(...lcsTokenOpsDirect(midA, midB));
  } else {
    // Line-aligned fallback for very large inputs to keep memory bounded
    const linesA = midA.join("").split("\n");
    const linesB = midB.join("").split("\n");
    if (linesA.length * linesB.length <= MAX_LCS_CELLS) {
      const lineOps = lcsTokenOpsDirect(linesA, linesB);
      let delChunk = [];
      let insChunk = [];
      const flushChunks = () => {
        if (delChunk.length === 0 && insChunk.length === 0) return;
        const subA = tokenizeDiffWords(delChunk.join("\n"));
        const subB = tokenizeDiffWords(insChunk.join("\n"));
        if (subA.length * subB.length <= MAX_LCS_CELLS) {
          rawOps.push(...computeTokenOps(subA, subB));
        } else {
          for (const t of subA) rawOps.push({ type: "delete", token: t });
          for (const t of subB) rawOps.push({ type: "insert", token: t });
        }
        delChunk = [];
        insChunk = [];
      };

      for (let idx = 0; idx < lineOps.length; idx += 1) {
        const op = lineOps[idx];
        const hasMore = idx < lineOps.length - 1;
        if (op.type === "equal") {
          flushChunks();
          for (const t of tokenizeDiffWords(op.token + (hasMore ? "\n" : ""))) {
            rawOps.push({ type: "equal", token: t });
          }
        } else if (op.type === "delete") {
          delChunk.push(op.token + (hasMore ? "\n" : ""));
        } else {
          insChunk.push(op.token + (hasMore ? "\n" : ""));
        }
      }
      flushChunks();
    } else {
      for (const token of midA) rawOps.push({ type: "delete", token });
      for (const token of midB) rawOps.push({ type: "insert", token: token });
    }
  }

  for (let k = lenA - suffixLen; k < lenA; k += 1) {
    rawOps.push({ type: "equal", token: tokensA[k] });
  }

  return rawOps;
}

/**
 * Compute an LCS word-level diff between two strings.
 */
export function diffWords(textA, textB) {
  const strA = String(textA || "");
  const strB = String(textB || "");
  const tokensA = tokenizeDiffWords(strA);
  const tokensB = tokenizeDiffWords(strB);
  const rawOps = computeTokenOps(tokensA, tokensB);

  const ops = [];
  let aPos = 0;
  let bPos = 0;

  for (const item of rawOps) {
    const prev = ops[ops.length - 1];
    if (prev && prev.type === item.type) {
      prev.tokens.push(item.token);
      if (item.type === "equal") {
        prev.aEnd += 1;
        prev.bEnd += 1;
        aPos += 1;
        bPos += 1;
      } else if (item.type === "delete") {
        prev.aEnd += 1;
        aPos += 1;
      } else {
        prev.bEnd += 1;
        bPos += 1;
      }
      continue;
    }

    if (item.type === "equal") {
      ops.push({
        type: "equal",
        tokens: [item.token],
        aStart: aPos,
        aEnd: aPos + 1,
        bStart: bPos,
        bEnd: bPos + 1,
      });
      aPos += 1;
      bPos += 1;
    } else if (item.type === "delete") {
      ops.push({
        type: "delete",
        tokens: [item.token],
        aStart: aPos,
        aEnd: aPos + 1,
        bStart: bPos,
        bEnd: bPos,
      });
      aPos += 1;
    } else {
      ops.push({
        type: "insert",
        tokens: [item.token],
        aStart: aPos,
        aEnd: aPos,
        bStart: bPos,
        bEnd: bPos + 1,
      });
      bPos += 1;
    }
  }

  for (const op of ops) {
    op.value = op.tokens.join("");
  }

  const hunks = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].type === "equal") {
      i += 1;
      continue;
    }
    const aStart = ops[i].aStart;
    const bStart = ops[i].bStart;
    let aEnd = ops[i].aEnd;
    let bEnd = ops[i].bEnd;
    const removedTokens = [];
    const addedTokens = [];

    while (i < ops.length && ops[i].type !== "equal") {
      aEnd = Math.max(aEnd, ops[i].aEnd);
      bEnd = Math.max(bEnd, ops[i].bEnd);
      if (ops[i].type === "delete") {
        removedTokens.push(...ops[i].tokens);
      } else {
        addedTokens.push(...ops[i].tokens);
      }
      i += 1;
    }

    hunks.push({
      aStart,
      aEnd,
      bStart,
      bEnd,
      removedTokens,
      addedTokens,
      removedText: removedTokens.join(""),
      addedText: addedTokens.join(""),
      removedWords: removedTokens.filter(isWordToken),
      addedWords: addedTokens.filter(isWordToken),
    });
  }

  const additions = [];
  const removals = [];
  let equalTokens = 0;
  let insertedTokens = 0;
  let deletedTokens = 0;
  let unchangedWords = 0;

  for (const op of ops) {
    if (op.type === "equal") {
      equalTokens += op.tokens.length;
      unchangedWords += op.tokens.filter(isWordToken).length;
    } else if (op.type === "insert") {
      insertedTokens += op.tokens.length;
      additions.push(...op.tokens.filter(isWordToken));
    } else {
      deletedTokens += op.tokens.length;
      removals.push(...op.tokens.filter(isWordToken));
    }
  }

  return {
    identical: strA === strB,
    ops,
    hunks,
    additions,
    removals,
    stats: {
      equalTokens,
      insertedTokens,
      deletedTokens,
      addedWords: additions.length,
      removedWords: removals.length,
      unchangedWords,
    },
  };
}

function applyHunksToSpan(baseTokens, spanStart, spanEnd, hunks) {
  const out = [];
  let cursor = spanStart;
  for (const hunk of hunks) {
    if (hunk.baseStart > cursor) {
      out.push(...baseTokens.slice(cursor, hunk.baseStart));
    }
    out.push(...hunk.addedTokens);
    cursor = hunk.baseEnd;
  }
  if (cursor < spanEnd) {
    out.push(...baseTokens.slice(cursor, spanEnd));
  }
  return out;
}

function hunksOverlapCluster(clusterStart, clusterEnd, hunkStart, hunkEnd) {
  if (clusterStart === clusterEnd && hunkStart === hunkEnd) {
    return hunkStart === clusterStart;
  }
  if (clusterStart < clusterEnd && hunkStart === hunkEnd) {
    return clusterStart < hunkStart && hunkStart < clusterEnd;
  }
  if (clusterStart < clusterEnd && hunkStart < hunkEnd) {
    return hunkStart < clusterEnd;
  }
  return false;
}

/**
 * Three-way word-level conflict analyzer against a common base version.
 * Accepts (base, clientA, clientB) as strings or note objects, or an options object.
 */
export function analyzeConflict(baseInput, clientAInput, clientBInput) {
  let baseRaw = baseInput;
  let aRaw = clientAInput;
  let bRaw = clientBInput;

  if (
    baseInput &&
    typeof baseInput === "object" &&
    clientAInput === undefined &&
    clientBInput === undefined
  ) {
    baseRaw = baseInput.base ?? "";
    aRaw = baseInput.clientA ?? baseInput.noteA ?? "";
    bRaw = baseInput.clientB ?? baseInput.noteB ?? "";
  }

  const isNoteA = Boolean(aRaw && typeof aRaw === "object" && "content" in aRaw);
  const isNoteB = Boolean(bRaw && typeof bRaw === "object" && "content" in bRaw);

  const baseText = typeof baseRaw === "object" && baseRaw !== null ? String(baseRaw.content ?? "") : String(baseRaw ?? "");
  const textA = isNoteA ? String(aRaw.content ?? "") : String(aRaw ?? "");
  const textB = isNoteB ? String(bRaw.content ?? "") : String(bRaw ?? "");

  const baseTokens = tokenizeDiffWords(baseText);
  const diffA = diffWords(baseText, textA);
  const diffB = diffWords(baseText, textB);

  const allHunks = [
    ...diffA.hunks.map((h) => ({
      source: "client-a",
      baseStart: h.aStart,
      baseEnd: h.aEnd,
      removedTokens: h.removedTokens,
      addedTokens: h.addedTokens,
      removedWords: h.removedWords,
      addedWords: h.addedWords,
    })),
    ...diffB.hunks.map((h) => ({
      source: "client-b",
      baseStart: h.aStart,
      baseEnd: h.aEnd,
      removedTokens: h.removedTokens,
      addedTokens: h.addedTokens,
      removedWords: h.removedWords,
      addedWords: h.addedWords,
    })),
  ].sort((a, b) => a.baseStart - b.baseStart || a.baseEnd - b.baseEnd || a.source.localeCompare(b.source));

  const clusters = [];
  for (const hunk of allHunks) {
    const last = clusters[clusters.length - 1];
    if (last && hunksOverlapCluster(last.baseStart, last.baseEnd, hunk.baseStart, hunk.baseEnd)) {
      last.baseEnd = Math.max(last.baseEnd, hunk.baseEnd);
      last.hunks.push(hunk);
    } else {
      clusters.push({
        baseStart: hunk.baseStart,
        baseEnd: hunk.baseEnd,
        hunks: [hunk],
      });
    }
  }

  const cleanAdditions = [];
  const cleanRemovals = [];
  const overlappingHunks = [];
  const mergedParts = [];
  let cursor = 0;

  const recordCleanHunk = (client, hunk) => {
    const addedText = hunk.addedTokens.join("");
    const removedText = hunk.removedTokens.join("");
    if (hunk.addedWords.length > 0 || addedText.trim().length > 0) {
      cleanAdditions.push({
        client,
        baseIndex: hunk.baseStart,
        text: addedText,
        words: hunk.addedWords,
      });
    }
    if (hunk.removedWords.length > 0 || removedText.trim().length > 0) {
      cleanRemovals.push({
        client,
        baseStart: hunk.baseStart,
        baseEnd: hunk.baseEnd,
        text: removedText,
        words: hunk.removedWords,
      });
    }
  };

  for (const cluster of clusters) {
    if (cluster.baseStart > cursor) {
      mergedParts.push(baseTokens.slice(cursor, cluster.baseStart).join(""));
    }

    const hunksA = cluster.hunks.filter((h) => h.source === "client-a");
    const hunksB = cluster.hunks.filter((h) => h.source === "client-b");

    if (hunksA.length > 0 && hunksB.length === 0) {
      const outTokens = applyHunksToSpan(baseTokens, cluster.baseStart, cluster.baseEnd, hunksA);
      mergedParts.push(outTokens.join(""));
      for (const h of hunksA) recordCleanHunk("client-a", h);
    } else if (hunksB.length > 0 && hunksA.length === 0) {
      const outTokens = applyHunksToSpan(baseTokens, cluster.baseStart, cluster.baseEnd, hunksB);
      mergedParts.push(outTokens.join(""));
      for (const h of hunksB) recordCleanHunk("client-b", h);
    } else {
      const outATokens = applyHunksToSpan(baseTokens, cluster.baseStart, cluster.baseEnd, hunksA);
      const outBTokens = applyHunksToSpan(baseTokens, cluster.baseStart, cluster.baseEnd, hunksB);
      const outAText = outATokens.join("");
      const outBText = outBTokens.join("");
      const baseSliceText = baseTokens.slice(cluster.baseStart, cluster.baseEnd).join("");

      if (outAText === outBText) {
        mergedParts.push(outAText);
        const addedWords = outATokens.filter(isWordToken);
        const removedTokens = baseTokens.slice(cluster.baseStart, cluster.baseEnd);
        const removedWords = removedTokens.filter(isWordToken);
        if (addedWords.length > 0 && outAText !== baseSliceText) {
          cleanAdditions.push({
            client: "both",
            baseIndex: cluster.baseStart,
            text: outAText,
            words: addedWords,
          });
        }
        if (removedWords.length > 0 && outAText !== baseSliceText) {
          cleanRemovals.push({
            client: "both",
            baseStart: cluster.baseStart,
            baseEnd: cluster.baseEnd,
            text: baseSliceText,
            words: removedWords,
          });
        }
      } else {
        overlappingHunks.push({
          baseStart: cluster.baseStart,
          baseEnd: cluster.baseEnd,
          baseText: baseSliceText,
          clientAText: outAText,
          clientBText: outBText,
          type: cluster.baseStart === cluster.baseEnd ? "divergent-insertion" : "overlapping-edit",
        });
        mergedParts.push(`<<<<<<< client-a\n${outAText}\n=======\n${outBText}\n>>>>>>> client-b`);
      }
    }

    cursor = cluster.baseEnd;
  }

  if (cursor < baseTokens.length) {
    mergedParts.push(baseTokens.slice(cursor).join(""));
  }

  const lwwBaseline = isNoteA && isNoteB ? resolveLwwNote(aRaw, bRaw) : null;
  const hasConflict = overlappingHunks.length > 0;

  return {
    hasConflict,
    autoMergeable: !hasConflict,
    cleanAdditions,
    cleanRemovals,
    overlappingHunks,
    mergedText: mergedParts.join(""),
    diffA,
    diffB,
    lwwBaseline,
    summary: {
      cleanAdditionCount: cleanAdditions.length,
      cleanRemovalCount: cleanRemovals.length,
      overlappingHunkCount: overlappingHunks.length,
      autoMergeable: !hasConflict,
    },
  };
}
