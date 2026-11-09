# ADR-0051: The version-6 rewrite reads no pairing status

- Status: Accepted
- Date: 2026-11-09
- Issues: #353, promoted by hand from #265's closure. Supersedes ADR-0040 by
  name and clause, and nothing else in it: §"The version-6 upgrade and a stored
  pairing"'s predicate sentence ("The predicate is the stored `pairingStatus`:
  every row that does not read `paired` is rewritten", and the paragraph that
  justifies it), its §Consequences bullet "A row that reads as `paired` keeps
  its coin-value `sats`, because the rewrite's predicate is the stored status.
  That residue is #265", and its §Non-goals bullet "A row that reads as `paired`
  keeps its coin-value figure — #265". Adds to: ADR-0019, ADR-0037.

## Context

ADR-0040 made the stored `pairingStatus` the version-6 rewrite's predicate: a
`wallet-spend` outflow written before the change carried the coin's value, and
the upgrade rewrote every row that did not read `paired`, leaving a paired row's
figure as stored. The guard was reasoned from a live risk — ADR-0037 re-validates
a transfer group on every read, so lowering a member's `sats` can tip a balanced
group into `excess`, the group stops applying, and its members fall to a broken
pair Activity will not offer to re-pair — and it was recorded as a residue for
#265.

The guard never had a population. Version 6 landed with #264 on 2026-10-26 while
nothing has been published (`git tag` is empty and #28 is open), so no user's
browser holds a database stored below version 6; the `upgrade()` callback does not
run for a database created at version 6, and no stored row ever reached the
branch. The only places it ran are a fixture and a developer's disposable
pre-version-6 database, and neither holds a group a person cannot repair.

A rule a reader cannot tell apart from a live one is the defect #265 was closed
on. Left in place, the branch states a protection nothing is being protected
from, and the register's own account of the transform states a predicate the
intended rule does not have.

## Decision

**The version-6 transform's predicate is the derivation alone.** A stored
`wallet-spend` outflow takes the figure `deriveWalletSpendFigure` returns whenever
that figure differs from the stored `sats`, whatever the row's stored
`pairingStatus` — `pending`, `unpaired`, `paired` with a `pairedEventId`, a group
member reading `paired` with a null `pairedEventId`, or a broken pair nobody
applies. The transform reads no pairing field.

Nothing else about the upgrade moves. It still recognises its own rows by
recomputing the id, still writes `sats` as the only field, still leaves `updatedAt`
unstamped (ADR-0014), writes no pairing and re-decides no receipt, and performs no
chain read (ADR-0040 §"The version-6 upgrade and a stored pairing", unchanged).
No version is taken: `SCHEMA_VERSION_WITH_THE_SPEND_FIGURE` is 6, version 6
declares version 5's seven stores unchanged, and no store, index or field is
added. The derivation, its shape and its floor stay in `packages/core` and are
untouched, so the producer and the upgrade still cannot disagree.

Reversing this predicate moves no stored row: a database stored below version 6
does not exist, so the branch the record removes was never reached outside a test
fixture.

## Consequences

- The transform decides every stored outflow by one rule, and
  `apps/web/src/lib/db/spend-figure-upgrade.ts` branches on neither
  `pairingStatus` nor `pairedEventId` after the change.
- `apps/web/src/lib/db/spend-figure-upgrade.test.ts` pins the rewritten shapes:
  "C1 — rewrites a pass-written pair to the sats that left the wallet", "C1 —
  rewrites a pairing a person asserted to the sats that left the wallet", "C1 —
  rewrites a group member and a broken pair to the sats that left the wallet",
  "C1 — rewrites a stored group's two members to the derived figure", "C1 —
  rewrites all three stored pairing states", and "C6 — proposes nothing when
  applied again to a rewritten paired row".
- `docs/design/schema-versions.md`'s version-6 row and the paragraph under the
  register state the same rule, and neither still states the removed predicate.
- The migration the upgrade covers is unchanged: the version-5→version-6 case in
  `apps/web/src/lib/db/client.test.ts` rewrites a stored `pending` outflow and
  leaves every other store's rows intact.
- ADR-0037's group risk is real and this change cannot meet it: a group whose
  member is rewritten can tip into `excess` and drop to a broken pair. It is
  accepted here because the population that risk describes — a person's stored
  group in a database below version 6 — does not exist, and a rule that protected
  no one is worse than a stated risk. Should a database below version 6 appear,
  the predicate is a decision to take again rather than a branch to restore.
- ADR-0040 is not edited. Its §Context, the figure, the shape, the candidate rule
  and everything the superseded clauses do not name stand as accepted.

## Non-goals

- A version 7, or any transform beyond the version-6 spend-figure rewrite.
- #266's residue: a derivation below zero still keeps the gross figure and is not
  reported.
- Deleting version 6's `upgrade()` or redeclaring version 6.
- A new migration test that opens a version-5 database carrying a paired row:
  the transform's seam already asserts the shape, and no database below version 6
  exists to carry such a row.
