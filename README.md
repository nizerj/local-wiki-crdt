# Local Wiki CRDT

A local-first Markdown knowledge base with `[[wikilink]]` backlink graphing, BM25 note search, and a two-client sync workbench built on Node 22 with zero external dependencies.

## Implemented

- **File-Backed Markdown Vault Store & Note CRUD** (`src/vault.js`, `src/server.js`): Loads, creates, updates, renames, and deletes `.md` notes via `POST /api/notes`, `GET /api/notes/:id`, `PUT /api/notes/:id`, and `DELETE /api/notes/:id` alongside `.vault-meta.json` revision metadata. Renaming a note rewrites inbound `[[wikilinks]]` across the vault and refreshes the backlink graph.
- **Markdown & Wikilink Renderer** (`src/markdown.js`): Escapes raw HTML and renders GFM pipe tables, task checkboxes, headings with anchors and outline extraction, `#tag` extraction, ordered/unordered lists, fenced code blocks, inline formatting, blockquotes, links, and `[[wikilinks]]` (with `[[Target|Alias]]` and unresolved-link markers).
- **Backlink Graph Builder & Canvas View** (`src/graph.js`, `public/`): Extracts `[[wikilinks]]`, resolves target slugs/titles, builds forward links and inbound backlinks, identifies orphan and broken links, and renders an interactive force-directed Canvas graph.
- **BM25 Ranked Search** (`src/search.js`): Field-weighted BM25 ranking with title/tag boosts, tag filtering, and contextual snippets.
- **Sync Lab & Word-Level Diff** (`src/sync.js`, `public/`): Two side-by-side offline client editors (`client-a`, `client-b`) editing the same note. Reconnect computes an LCS word-level diff (green additions / red removals), runs 3-way conflict analysis, resolves deterministically with the Last-Write-Wins (LWW) `(updatedAt, clientId)` baseline, and records each event in a merge log.
- **Quick Switcher, Daily Notes & Vault Export** (`public/`, `src/server.js`): `Ctrl+K` fuzzy quick switcher over note titles, one-click Daily Note creation/opening, and full vault export as a single JSON file via `GET /api/export`.
- **Synthetic 20-Note Vault** (`fixtures/vault/`): Twenty interconnected engineering & architecture notes.

## Quickstart

Run the `node --test` suite:

```bash
node --test
```

Launch the local web UI (defaults to `http://127.0.0.1:8002`):

```bash
node src/server.js --port 8002
```

## Remaining 8+ Hour C2 Roadmap

1. **Spec-Compliant CommonMark Parser**: Full two-phase CommonMark block + inline parser (ATX/Setext headings, nested lists, lazy continuation, emphasis delimiter stack, link reference definitions, autolinks).
2. **Inverted-Index & BM25 Search Engine**: Tokenized inverted index with incremental updates, phrase/prefix matching, and BM25 field-weighted ranking.
3. **True Sequence CRDT (RGA / YATA) Sync Engine**: Character- or span-level causal sequence CRDT with Lamport/vector clocks, tombstones, causal delivery buffer, and offline delta replication.

### Done-When Benchmarks

- Markdown parser passes the **official CommonMark specification test suite** (650+ test cases).
- BM25 inverted-index query latency stays under **50 ms** across **100,000 indexed notes**.
- Sequence CRDT converges identically with **zero lost concurrent insertions** across **10,000 fuzzed offline concurrent edit conflicts** between peers.
