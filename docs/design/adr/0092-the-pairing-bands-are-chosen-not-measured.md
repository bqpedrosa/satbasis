# ADR-0092: The pairing bands are chosen, not measured

- Status: Accepted
- Date: 2026-12-04
- Issues: #330, #338, #496
- Reads: ADR-0027 (`isCandidate`'s two comparisons, and the two parameters the
  caller passes with no core default), ADR-0053 (the band decides a floor-shaped
  pair, `unpaired` is final and the accounting reads it as a disposal), ADR-0090
  (the withhold band, its multiple and why the two bands differ), ADR-0089
  (`dismissed`, the person's own claim), ADR-0042 (the completed search and its
  accounting bound), ADR-0050 (one transaction's fee is read once), ADR-0010 (a
  sats fee is accounted as a disposal), ADR-0033 (the lot walk), ADR-0036 (a
  wallet's spend), `packages/core/src/chain-state/produce.ts`,
  `packages/core/src/chain-state/produce.test.ts`,
  `packages/core/src/chain-state/produce-unpaired.test.ts`,
  `apps/web/src/lib/db/wallet-receipts.ts`, `docs/design/glossary.md` and
  `docs/design/field-lists/activity.md`
- Answers: ADR-0090's hand-off of the widths to #330 at `:109-110` and
  `:150-152`.
  #338 decided before this change that the records stop calling the bands
  provisional and that no measurement is taken; #496 carries the measurement
  this record does not make.
- Supersedes: ADR-0015 §Decision at
  `docs/design/adr/0015-pairing-heuristic-deferred.md:33`:

  > Those parameters are provisional until #33 has real data.

  ADR-0027's `:15-16`:

  > What ADR-0015 keeps is its calibration — the window and tolerance stay
  > provisional until #33 has real data —

  its `:36-37`:

  > and leaves its window and tolerance provisional until #33 has real data.

  its `:98-99`:

  > ADR-0015 keeps only the calibration of the two parameters: they stay
  > provisional until #33 has real data,

  its `:195-197`, the clause a phrase-search for "provisional until" does not
  reach:

  > Core holds no fallback: the caller passes the values. The provisional
  > values are `windowMs = 86_400_000` (24 h) and `toleranceSats = 10_000`,
  > named here and awaiting calibration against real statements in #33
  > (ADR-0015).

  and its `:314`, where only the provisional half is superseded:

  > The window and the tolerance stay provisional until #33 has real data; both
  > are parameters with no core default.

  The second half, "both are parameters with no core default", stands and
  §Decision 1 restates it. ADR-0090's hand-off at
  `docs/design/adr/0090-an-unpaired-verdict-waits-out-an-unclaimed-receipt.md:109-110`:

  > The multiple's literal value is a calibration this change picks so the
  > rule is exercised; #330 records the chosen widths against real statements.

  and at `:150-152`:

  > The widths are #330's to record: this change states the multiple and the
  > reason it is wider than the pair band, and takes no position on the pair
  > band's own calibration.

  give way to §Decision 5: the widths are recorded against an argument and a
  filed ticket, not against real statements. ADR-0090's multiple, its rule, its
  asymmetry reason and its closing "takes no position on the pair band's own
  calibration" all stand, as do ADR-0015's deferral and ADR-0027's rule. No
  accepted record is edited.

## Context

The pair band is in production: `windowMs = 86_400_000` and
`toleranceSats = 10_000` are declared at
`apps/web/src/lib/db/wallet-receipts.ts:16-20` and passed into
`produceWalletOutputDecisions`, which holds no default for either (ADR-0027).
ADR-0090 derives the withhold band from the same window, as
`WALLET_PAIRING_WINDOW_MS × 14`, and hands the recording of both widths to
#330.

What a reader finds instead is six sentences in two accepted records calling
the widths provisional and pointing at #33, which closed on 2026-10-23 without
measuring anything. `docs/design/glossary.md`'s **Utxo** entry and
`docs/design/field-lists/activity.md`'s pair-candidate row repeat the pointer,
so a change that narrows the band has nothing to answer to and a reader asking
why twenty-four hours is sent to a closed issue.

#338 decided, before this change was written, that the records stop calling the
bands provisional and that the measurement is not taken: the evidence would be
a person's own statements and their wallet descriptor, and a fixture would
calibrate against an assumption while presenting the result as measurement —
the defect #33 is cited for. This record states the widths, what each decides
and what each is sized against, and says plainly that they were chosen.

## Decision

1. **The pair band, and what it decides.** `windowMs = 86_400_000` (24 h) and
   `toleranceSats = 10_000`, passed by the caller, are the whole of
   `isCandidate`'s two comparisons in
   `packages/core/src/chain-state/produce.ts:139-156`: the symmetric, inclusive
   window `|outflow.occurredAt − output.blockTime| <= windowMs`, and the
   tolerance taken against `movedSatsOf(outflow)`, the outflow's `sats` less the
   transaction's elected fee (ADR-0050), `<= toleranceSats`. They decide whether
   the producer asserts a receipt–outflow match, and no `externalId`, description
   or counterparty equality adds or removes a candidate (ADR-0027). `txid`
   equality is the exception ADR-0036 records: an outflow whose `txid` is the
   transaction that spent the output (`output.spentByTxid === event.txid`) is not
   a candidate for that output, while an outflow with a `null` `txid` is
   unaffected. Nor does a net-shaped wallet spend take its own output as a
   receipt (ADR-0040). Both remain required members of the producer's options
   with no default in core.

2. **The withhold band, and what it decides.** `withholdWindowMs` =
   `WALLET_PAIRING_WINDOW_MS × WALLET_UNPAIRED_WITHHOLD_MULTIPLE` =
   86 400 000 × 14 = fourteen days, derived at
   `apps/web/src/lib/db/wallet-receipts.ts:17-19` and taken by
   `produceUnpairedOutflowDecisions` as a required option with no core default.
   It decides whether the pass may assert that nothing was found: an outflow is
   left `pending` while `[occurredAt, occurredAt + withholdWindowMs]` holds an
   unclaimed receipt (ADR-0090). It never makes a match — it gates the
   `unpaired` write — and it can never be narrower than the pair band, because
   it is that band's multiple.

3. **Why the two are unequal.** A false pair is cheap and repairable: the
   movement's rows are still stored, a person dissolves the pair by hand, and
   after ADR-0089 that unlink is recorded as their own `dismissed` claim rather
   than as a search's outcome. A miss is expensive and final: ADR-0053 makes
   `unpaired` a verdict no later row re-decides, and the accounting reads it as
   a disposal — holdings and cost basis drop, and nothing repairs them. So the
   band that withholds must be the wider one, and it is a multiple of the band
   that pairs rather than an independent width.

4. **What each width is sized against.** The window is sized against settlement
   latency and against a statement's clock: a Strike row's time is the
   statement's time for a send and can be recorded slightly after the block,
   which is why the window is symmetric and inclusive at both ends (ADR-0027).
   Strike's own published documentation states, of its API, that "Lightning
   payments are settled instantly, while large payments via Bitcoin's blockchain
   are settled in ~10 - 60 minutes" (Strike, *Strike API*,
   `https://docs.strike.me/`, read 2026-12-04) — the provider's published
   statement about its own settlement, not a measurement of this user's data,
   and a 10–60 minute settlement sits well inside twenty-four hours of slack for
   a statement written at a different clock and a bank or chain confirmation
   arriving later. The tolerance is sized against the fee model: a transaction's
   fee is read once (ADR-0050) and a sats fee is accounted as a disposal
   (ADR-0010), so the band must absorb the difference between an outflow's gross
   sats and the sats a receipt reports without counting the fee twice; 10 000
   sats covers the ordinary fee of a one- or two-input transaction at the prices
   this application was written at. It is a sats figure, fixed in sats while its
   fiat size moves with the price, and it does not cover a fee spike — a
   transaction paying an extraordinary fee is a pair the band will not make, and
   a person pairs it by hand. The withhold band is sized against neither: no
   published statement of how long an exchange batches or consolidates a
   withdrawal was found, so fourteen pair windows is a chosen multiple of a
   band — the small whole number that spans a batch's likely assembly — and not
   a measured batching latency.

5. **Chosen, not measured.** Both bands are chosen. The measurement that would
   replace them needs a person's statements and their wallet descriptor, which
   `CONTRIBUTING.md` §5.4 keeps off the wire and out of the repository: the
   descriptor is never transmitted and a read-only exchange key never leaves the
   device, so the calibration corpus cannot be collected, committed or handed to
   a run. A fixture built here would calibrate the rule against an assumption
   and read as though the result were a measurement, which is the defect #33 is
   cited for. The empirical question is therefore filed as #496, with its own
   acceptance criteria and its out-of-scope section, for whoever owns both the
   statements and the machine; this record implements none of it.

6. **ADR-0042's completion bound reads the pair band.** The accounting bound
   ADR-0042 states is `outflow.occurredAt + windowMs`
   (`packages/core/src/chain-state/produce.ts:704`, `accountsForTheWindow`) —
   the pair band, never the withhold band. The withhold band gates only the
   `unpaired` write (`produce.ts:770`); it moves no accounting bound and no
   source's completion test, so a wider withhold band delays a verdict without
   widening what "accounted for" means.

## Consequences

- The pair band's two comparisons are `isCandidate` at
  `packages/core/src/chain-state/produce.ts:139-156`;
  `ProduceWalletOutputDecisionsOptions` declares `windowMs` and `toleranceSats`
  at `:35-36`, and `ProduceUnpairedOutflowDecisionsOptions` declares
  `windowMs`, `withholdWindowMs` and `toleranceSats` at `:64-66`, with the
  withhold band read at `:770`. Core holds no default for any of them.
- Both widths reach production from `apps/web/src/lib/db/wallet-receipts.ts:16-20`
  and are passed at `:82-83` and `:106-108`; the withhold multiple and its
  derived band are `:17-19`.
- Both ends of the pair band are held, unchanged, by
  `packages/core/src/chain-state/produce.test.ts` — its case "matches inside a
  symmetric, inclusive window" pairs at exactly `±WINDOW_MS` and writes
  `unknownBasisAcquisition` one millisecond past either edge, and its case
  "matches on the amount net of fees within an inclusive tolerance" pairs at
  exactly `TOLERANCE_SATS` of difference and refuses one sat past it — with
  `WINDOW_MS = 86_400_000` and `TOLERANCE_SATS = 10_000` fixed in that file.
- The withhold band and its reason are held by
  `packages/core/src/chain-state/produce-unpaired.test.ts` — "withholds the
  verdict while an unclaimed receipt sits inside the withhold band" and "blocks
  on a receipt outside the pair window but inside the withhold band, and only
  there" (ADR-0090).
- `docs/design/glossary.md`'s **Utxo** entry and
  `docs/design/field-lists/activity.md`'s §Unknowns name this record and both
  bands, and the field list's pair-candidate row names this record and the pair
  band's widths, instead of a calibration that will not happen.
- No store, Dexie version, `docs/design/schema-versions.md` row, backup member,
  route, response shape or copy key is added, and no constant moves: this record
  writes no code (ADR-0019, ADR-0046).
- The measurement over a maintainer's own statements is #496; this record
  implements none of it.
