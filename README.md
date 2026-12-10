# Local Wiki CRDT

A local-first Markdown knowledge base with `[[wikilink]]` backlink graphing, note search, and a two-client sync workbench built on Node 22 with zero external dependencies.

## Implemented Baseline (v0.1)

- **File-Backed Markdown Vault Store** (`src/vault.js`): Loads, creates, updates, and deletes `.md` notes alongside `.vault-meta.json` revision metadata.
- **Markdown & Wikilink Renderer** (`src/markdown.js`): Escapes raw HTML and renders headings, ordered/unordered lists, fenced code blocks, inline formatting, blockquotes, links, and `[[wikilinks]]` (with `[[Target|Alias]]` and unresolved-link markers).
- **Backlink Graph Builder** (`src/graph.js`): Extracts `[[wikilinks]]`, resolves target slugs/titles, builds forward links and inbound backlinks, and identifies orphan and broken links.
- **Substring Search** (`src/search.js`): Case-insensitive title/body search returning match counts and contextual snippets.
- **Last-Write-Wins (LWW) Naive Sync Stub** (`src/sync.js`): Simulates two offline clients (`client-a`, `client-b`) replicating notes via `(updatedAt, clientId)` tie-breaking, exposing why concurrent edits overwrite without a sequence CRDT.
- **Dual-Pane Chrome Wiki & Sync Inspector** (`src/server.js`, `public/`): Markdown editor/preview, backlinks sidebar, live search, and interactive two-client offline edit & LWW merge view.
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
