Refs #31

Merge re-imported ledger events instead of appending duplicates.

## Context

Re-importing a statement must enrich the events already stored rather than append a second copy of them. The merge belongs in core, next to the event contract, so the intake path and the API can share it.

## Requirements

1. Add `mergeImportedEvent(stored, incoming, now)` returning the merged event and whether anything changed.
2. Add `mergeImportedEvents(stored, incoming, now)` reporting how many events were imported, updated and duplicated.
3. Merging is idempotent: re-importing the same rows twice reports every row as duplicated the second time.
4. Two events with the same id merge into one; two events with different ids stay distinct.
5. An event whose type differs from the stored event is left untouched.

## Out of scope

Wiring the merge into the intake path is #31. Pairing is #33.
