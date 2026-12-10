import { extractTags } from "./markdown.js";

/**
 * Tokenize text into lowercase alphanumeric terms for indexing and querying.
 */
export function tokenize(text) {
  return String(text || "").toLowerCase().match(/[a-z0-9]+/g) || [];
}

function countTokens(tokens) {
  const counts = new Map();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return counts;
}

function extractSnippet(content, queryTerms) {
  const text = String(content || "");
  if (!text) return "";
  const lower = text.toLowerCase();

  let firstIdx = -1;
  let matchLen = 0;
  for (const term of queryTerms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
      firstIdx = idx;
      matchLen = term.length;
    }
  }

  if (firstIdx === -1) {
    return text.slice(0, 100).replace(/\s+/g, " ").trim();
  }

  const start = Math.max(0, firstIdx - 40);
  const end = Math.min(text.length, firstIdx + matchLen + 60);
  let snippet = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (start > 0) snippet = "..." + snippet;
  if (end < text.length) snippet = snippet + "...";
  return snippet;
}

/**
 * In-memory tokenized inverted index with field-boosted BM25 scoring.
 */
export class SearchIndex {
  constructor({ k1 = 1.2, b = 0.75, weights = {} } = {}) {
    this.k1 = k1;
    this.b = b;
    this.weights = {
      title: 3.0,
      tags: 2.0,
      body: 1.0,
      ...weights,
    };
    this.docs = new Map();
    this.postings = new Map();
    this.totalFieldLengths = { title: 0, tags: 0, body: 0 };
  }

  clear() {
    this.docs.clear();
    this.postings.clear();
    this.totalFieldLengths = { title: 0, tags: 0, body: 0 };
  }

  build(notes) {
    this.clear();
    for (const note of notes || []) {
      this.addNote(note);
    }
    return this;
  }

  addNote(note) {
    if (!note || !note.slug) return;
    if (this.docs.has(note.slug)) {
      this.removeNote(note.slug);
    }

    const contentTags = extractTags(note.content);
    const explicitTags = Array.isArray(note.tags)
      ? note.tags.map((t) => String(t).replace(/^#/, "").toLowerCase()).filter(Boolean)
      : [];
    const tagSet = new Set([...contentTags, ...explicitTags]);
    const tags = Array.from(tagSet);
    const hasExplicitOnlyTags = explicitTags.some((t) => !contentTags.includes(t));

    const titleTokens = tokenize(note.title);
    const tagTokens = tags.flatMap((t) => tokenize(t));
    const bodyTokens = tokenize(note.content);

    const titleCounts = countTokens(titleTokens);
    const tagCounts = countTokens(tagTokens);
    const bodyCounts = countTokens(bodyTokens);

    const allTerms = new Set([...titleCounts.keys(), ...tagCounts.keys(), ...bodyCounts.keys()]);

    for (const term of allTerms) {
      let termPostings = this.postings.get(term);
      if (!termPostings) {
        termPostings = new Map();
        this.postings.set(term, termPostings);
      }
      termPostings.set(note.slug, {
        titleTf: titleCounts.get(term) || 0,
        tagsTf: tagCounts.get(term) || 0,
        bodyTf: bodyCounts.get(term) || 0,
      });
    }

    this.totalFieldLengths.title += titleTokens.length;
    this.totalFieldLengths.tags += tagTokens.length;
    this.totalFieldLengths.body += bodyTokens.length;

    this.docs.set(note.slug, {
      slug: note.slug,
      title: note.title,
      content: String(note.content || ""),
      tags,
      hasExplicitOnlyTags,
      titleLen: titleTokens.length,
      tagsLen: tagTokens.length,
      bodyLen: bodyTokens.length,
      terms: allTerms,
    });
  }

  removeNote(slug) {
    const existing = this.docs.get(slug);
    if (!existing) return false;

    this.totalFieldLengths.title -= existing.titleLen;
    this.totalFieldLengths.tags -= existing.tagsLen;
    this.totalFieldLengths.body -= existing.bodyLen;

    for (const term of existing.terms) {
      const termPostings = this.postings.get(term);
      if (termPostings) {
        termPostings.delete(slug);
        if (termPostings.size === 0) {
          this.postings.delete(term);
        }
      }
    }

    this.docs.delete(slug);
    return true;
  }

  getStats() {
    const docCount = this.docs.size;
    return {
      docCount,
      vocabSize: this.postings.size,
      avgFieldLengths: {
        title: docCount > 0 ? this.totalFieldLengths.title / docCount : 0,
        tags: docCount > 0 ? this.totalFieldLengths.tags / docCount : 0,
        body: docCount > 0 ? this.totalFieldLengths.body / docCount : 0,
      },
    };
  }

  _scoreField(tf, fieldLen, avgFieldLen, weight) {
    if (tf <= 0 || fieldLen <= 0 || avgFieldLen <= 0 || weight <= 0) return 0;
    const norm = 1 - this.b + this.b * (fieldLen / avgFieldLen);
    return weight * ((tf * (this.k1 + 1)) / (tf + this.k1 * norm));
  }

  search(query, { limit = 50, requireAll = false, tag = null } = {}) {
    const queryTerms = Array.from(new Set(tokenize(query)));
    if (queryTerms.length === 0) return [];

    const docCount = this.docs.size;
    if (docCount === 0) return [];

    const { avgFieldLengths } = this.getStats();
    const normalizedTagFilter = tag ? String(tag).replace(/^#/, "").toLowerCase() : null;
    const candidates = new Map();

    for (const term of queryTerms) {
      const termPostings = this.postings.get(term);
      if (!termPostings || termPostings.size === 0) continue;

      const df = termPostings.size;
      // Non-negative Lucene-style BM25 IDF so terms in all docs still contribute positively
      const idf = Math.log(1 + (docCount - df + 0.5) / (df + 0.5));

      for (const [slug, tf] of termPostings.entries()) {
        const doc = this.docs.get(slug);
        if (!doc) continue;
        if (normalizedTagFilter && !doc.tags.includes(normalizedTagFilter)) continue;

        const fieldScore =
          this._scoreField(tf.titleTf, doc.titleLen, avgFieldLengths.title, this.weights.title) +
          this._scoreField(tf.tagsTf, doc.tagsLen, avgFieldLengths.tags, this.weights.tags) +
          this._scoreField(tf.bodyTf, doc.bodyLen, avgFieldLengths.body, this.weights.body);

        let entry = candidates.get(slug);
        if (!entry) {
          entry = {
            doc,
            score: 0,
            matchCount: 0,
            matchedTerms: [],
          };
          candidates.set(slug, entry);
        }

        entry.score += idf * fieldScore;
        const termMatches = tf.titleTf + tf.bodyTf + (doc.hasExplicitOnlyTags && tf.bodyTf === 0 ? tf.tagsTf : 0);
        entry.matchCount += termMatches > 0 ? termMatches : tf.tagsTf;
        entry.matchedTerms.push(term);
      }
    }

    const results = [];
    for (const entry of candidates.values()) {
      if (requireAll && entry.matchedTerms.length < queryTerms.length) {
        continue;
      }
      results.push({
        slug: entry.doc.slug,
        title: entry.doc.title,
        score: Number(entry.score.toFixed(6)),
        matchCount: entry.matchCount,
        matchedTerms: entry.matchedTerms,
        tags: entry.doc.tags,
        snippet: extractSnippet(entry.doc.content, entry.matchedTerms),
      });
    }

    results.sort(
      (a, b) =>
        b.score - a.score ||
        b.matchCount - a.matchCount ||
        a.title.localeCompare(b.title)
    );

    return typeof limit === "number" && limit > 0 ? results.slice(0, limit) : results;
  }
}

export function createSearchIndex(notes, options) {
  return new SearchIndex(options).build(notes);
}

/**
 * Search notes using the BM25 inverted-index engine while keeping the
 * baseline searchNotes(notes, query) signature and result fields compatible.
 */
export function searchNotes(notes, query, options = {}) {
  const index = new SearchIndex(options);
  index.build(notes);
  return index.search(query, options);
}
