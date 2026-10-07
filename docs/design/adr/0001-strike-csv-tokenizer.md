# ADR-0001: Tokenize exchange CSVs with papaparse behind one core wrapper

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #64

## Context

More than one exchange is coming, and each ships its own CSV dialect
(delimiter, quoting, line endings, encoding). A hand-rolled tokenizer would have
to be re-verified against every dialect, and the Strike statement alone already
exercises BOM, CRLF, quoted delimiters and escaped quotes.

`d3-dsv` was rejected because it pulls `iconv-lite` and `commander`, which are
Node built-ins. `csv-parse` is Node-first. Both would drag the tokenizer toward
the Node platform, which `packages/core` must not depend on (ADR-0004).

## Decision

Tokenizing is delegated to `papaparse` behind
`packages/core/src/csv/parse-csv.ts`. That wrapper is the only module in the
repository that imports the library. It strips a BOM and calls `Papa.parse` with
`header: false`, `dynamicTyping: false` and `skipEmptyLines: false`, then hands
rows to the caller.

## Consequences

- `packages/core` gains a runtime dependency, which the purity rule permits: it
  forbids apps/*, `dexie` and platform built-ins, not libraries.
- The tokenizer choice is reversible in one file, and the rest of core is
  unaware of it.
- A second exchange reuses the wrapper and adds only a mapper.
- The wrapper parses text, not bytes. Decoding a non-UTF-8 statement is the
  caller's responsibility and is unhandled today.
