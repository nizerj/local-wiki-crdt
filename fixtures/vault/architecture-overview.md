# Architecture Overview

The wiki separates local persistence in [[storage-engine]] from rendering in [[markdown-pipeline]] and peer replication in [[sync-protocol]].

1. Every note is stored as a standalone Markdown file.
2. [[backlink-graph]] indexes `[[wikilinks]]` on load and save.
3. Offline peers exchange state through [[lww-baseline]] today and [[crdt-roadmap]] next.
