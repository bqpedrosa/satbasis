# ADR-0044: A sync failure warns once per source and links to Sources

- Status: Accepted
- Date: 2026-11-02
- Issues: #271
- Reads: ADR-0024 (`backupAge` is a web-side warning), ADR-0029 (a rate-limit
  refusal is a pause, not a failure), ADR-0031 (a walk that has not proven its
  gap offers the deeper scan), ADR-0041 (the breakdown and the two aggregated
  warnings)
- Supersedes: ADR-0041's "The snapshot produces one aggregated warning per kind,
  with `sourceId` and `label` null" **as it applies to `syncError`** — the two
  lot warnings stay aggregated with a null subject — and ADR-0041's "A warning
  renders one link, never two, and none of them routes to `/sources`" **as scoped
  to the lot warnings** — the one-link rule stands, and a `syncError` warning
  still carries no second link and no control. Everything else in ADR-0041 stands
  and it is not edited; ADR-0041's own sentence ends with "Its producer's return
  is #271, named in `docs/design/field-lists/home.md`", and this is that return.

## Context

ADR-0041 removed `"syncError"` from `PORTFOLIO_WARNING_KINDS` because nothing in
`apps/web` produced it. Its only writer had been `apps/api`'s demo portfolio
provider, and `docs/design/field-lists/home.md` rendered the warning from a field
nothing wrote — the case ADR-0041's Consequences rule names: a declared kind
without a producer cannot stay declared.

The kind's subject did not disappear with that writer. `docs/design/field-lists/sources.md`
reports `Source.status` as the source row's badge and `Source.lastError` as the
failure code it renders, and `apps/web/src/lib/wallet-scan-run.ts` writes
`status: "error"` with that code when a scan fails. Home simply did not surface
it, so the source row was the only place a failed sync was visible.

Two ADR-0041 clauses were written for the two lot warnings and do not describe a
warning about one source: an aggregated row with a null `sourceId` and `label`
cannot name which source failed, and "none of them routes to `/sources`" was
reasoned from pairing an outflow — a person sent to Sources cannot see the
outflow they are meant to pair. A failed sync is the opposite case: Sources is
the screen that shows the failure, and for a wallet it offers the **sync now**
control that retries the scan.

## Decision

`PORTFOLIO_WARNING_KINDS` declares `"syncError"` again, and `apps/web` produces
one warning per stored source whose `status` is `"error"`.

**Population: `status`, never `lastError`.** The stored sources array is the
population, and the predicate is `source.status === "error"`. `status` is what
says a sync failed; `lastError` carries the failure code Sources renders on the
row. An `active` source that still holds a stale `lastError` produces nothing,
and an `error` source whose `lastError` is `null` still produces a warning.
`active`, `syncing` and `disconnected` produce nothing: `disconnected` is not a
failed sync, and nothing in the running app writes it today (a restored backup
validated by `sourceSchema` could carry it, and it is silent here rather than
undecided). A rate-limit pause and a limit-reached walk are not failures either
(ADR-0029, ADR-0031), which `wallet-scan-run.ts` already keeps true by writing
`status: "error"` only when the scan itself failed.

**Shape of each row.** One `PortfolioWarning` per failing source:

- `kind` is `"syncError"` and no other kind is emitted for a failing source;
- `sourceId` is the stored source's `id`, non-null;
- `label` is the stored source's current `Source.label`, non-null — the store is
  the only carrier, so no label the log remembers is used;
- `count` is `null`, because the copy is a plain sentence with `{label}` and no
  plural;
- `id` is `sync-error-${source.id}`, so it is distinct between two failing
  sources, stable between renders, and collides with none of `unknown-basis`,
  `pending-outflow` or `backup-age`. It keys the list's rows and is not rendered.

The list is re-derived whenever the sources query changes — `use-wallet-scan`
invalidates `QUERY_KEYS.sources.all` on settle — so a successful rescan clears
the warning without a reload, and a source removed from the store stops warning
even if the log remembers its label.

**The producer is web-side, in `derivePortfolioSnapshot`.** The derivation in
`apps/web/src/lib/portfolio-snapshot.ts` already receives the stored sources and
already returns `warnings`; it appends these rows after `composePortfolio`'s.
`packages/core`'s composition therefore stays lot-only — the two aggregated
warnings ADR-0041 decides — and ADR-0041's Consequences rule keeps holding: the
producer is in `apps/web`. Home's warning list also stays the two arrays it was,
the derived snapshot's warnings plus `useBackupWarnings`, with the new rows inside
the first.

**The target is `/sources`.** `WARNING_TARGETS.syncError` is `/sources`, because
that screen's row is where the failure is named: it shows the status badge and
the failure code in `Source.lastError`. A `wallet` row also offers the **sync
now** control, which retries the scan and is what clears the badge and the
warning, and `apps/web/src/lib/wallet-scan-run.ts` writes `status: "error"` on
no other kind of source, so the control reaches every failure the running app
produces. `docs/design/field-lists/sources.md` scopes **sync now** to a wallet
row, and an import leaves `status` unchanged, so a `strike`, `coinbase` or
`manual` source a restored backup carries in `error` is still warned about — the
population is `status`, not kind — and its row names the failure and its code
but offers no action that clears the warning while the source owns events:
removal stops it only at a zero count, and ADR-0023 §D3 refuses removal for an
account holding entries, which a restore carries in with the source. `/sources`
is still the target, because the row is where the failure and its code are read
and where a wallet's **sync now** resolves it — the warning promises the
failure, not always its resolution. The one-link rule is unchanged: a
`syncError` warning renders one link, never two, and no retry control of its own.

**The copy is `Portfolio.warnings.syncError`, `{label} could not be synced`.**
It is a re-addition, not a no-op: #272 removed the key. It takes `{label}` and no
`{count}`, so the component's `count ?? 0` argument is unused for this kind.

Nothing stored changes: the warning is derived at read, so no store, Dexie
version, `schema-versions.md` row or backup member moves.

## Consequences

- **A failed sync is visible on Home, once per failing source.** Each row names
  its own source and links to the screen that shows why and, for a wallet,
  offers the retry, so two failures read as two rows rather than one count.
- **The warning still lives inside the portfolio card**, which
  `docs/design/field-lists/home.md` already decides renders only while the log
  holds an event. A failing source with an empty ledger therefore shows Home's
  empty state and no warning; this record does not move it out of the card.
- **The declared warning kinds are again exactly those `apps/web` produces.** The
  producer-coverage assertion keeps failing whenever a declared kind has no
  producer, and it covers `"syncError"` by supplying a failing source to the
  derivation rather than by narrowing the set.
- **The demo seed shows the warning.** `makeDemoSources()` stores `Passport` with
  `status: "error"`, so the dev and Playwright seed renders `Passport could not
  be synced`; the copy is a property of the seed, not of the decision.
- **The field list is the current specification.**
  `docs/design/field-lists/home.md` names this producer, the fields it reads and
  the `/sources` target, and `docs/design/field-lists/consolidated.md` records
  the kind's return; ADR-0041 remains the accepted record of the two lot
  warnings, with the two clauses quoted above superseded here only as scoped.
