# RGA Sequence CRDT

Replicated Growable Array orders characters by `(timestamp, clientId)` after their left origin, preserving concurrent insertions.

Requires [[vector-clocks]] and [[tombstone-gc]].
