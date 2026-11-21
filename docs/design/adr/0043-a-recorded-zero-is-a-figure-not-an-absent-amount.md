# ADR-0043: A recorded zero is a figure, not an absent amount

- Status: Accepted
- Date: 2026-11-01
- Issues: #233, #286
- Reads: ADR-0005 (`LedgerEvent` is a discriminated union), ADR-0011 (the union
  ships all five variants), ADR-0012 (each variant carries only what is valid for
  it), ADR-0027 (a wallet's outputs become ledger decisions, and a receipt is
  written unvalued), ADR-0034 (`settlementCurrency` denominates `amountMinor`,
  not `sats`)
- Supersedes: ADR-0012's two sentences about this guard only — "`getFiatAmountMinor`
  keeps its `amountMinor === 0` guard for a zero-valued acquisition or receipt;
  whether a genuine zero is displayed as zero or as 'no amount' is still #32's
  open question". The first is answered by taking the guard's zero branch out of
  the "no amount" answer; the second was left to #32, which closed without it, and
  is answered here. Everything else in ADR-0012 stands — the per-variant field
  set, the absence of `amountMinor` from transfers, and the sentence that says so
  ("`amountMinor` is absent from transfers, so the Activity screen no longer uses
  a zero amount to recognise a transfer") are unchanged, and ADR-0012 is not
  edited.

## Context

ADR-0012 removed `amountMinor` from the two transfer variants, and the Activity
screen's guard was left reading one condition for two facts: it answered `null`
for a transfer, whose variant cannot carry an amount at all, and it also answered
`null` for any `amountMinor` of `0`. #233 is the ticket that added the detail
sheet's absent-amount copy, and it read the guard's `null` as "no fiat amount was
recorded for this event" — true of a transfer, and true again of a receipt the
producer never valued (ADR-0027 writes `amountMinor: null`), but false of an
amount a source recorded as zero. A recorded zero rendered as `Activity.noAmount`
("—") in the table and as the absent-amount line in the sheet, so "the source
recorded nothing" was displayed as "the source said nothing".

The two facts are different, and so are the two sources of them: a variant that
cannot carry a field is a fact about the contract (ADR-0012), while an amount
that is absent or zero is a fact about what a source reported. One guard could
not keep them apart, and nothing named the decision, because ADR-0012 handed it
to an open question whose owner closed. #286 is the change that takes it.

## Decision

`getFiatAmountMinor` answers "what did this event's fiat amount read", and it
distinguishes a recorded zero from an amount that is not there:

- A **transfer** — `selfTransferOut` or `selfTransferIn` — yields `null`. Its
  variant carries no `amountMinor` at all (ADR-0012), so there is no amount to
  read, and no zero is implied. #224's non-goal is the same answer on screen:
  nothing was paid or received, so nothing is shown.
- An `amountMinor` that is **`null`** yields `null`. That is the ordinary shape of
  a receipt the wallet producer writes, which it never values (ADR-0027), and the
  shape the pairing panel and the classification panel exist to fill.
- An `amountMinor` of **`0`** yields `0`. A source that recorded a zero amount
  recorded nothing, and that is shown as a zero.

Both renderers read only that one guard, so the decision reaches the screen as a
split between a figure and a line, with no third state:

- The table's Amount cell renders the guard's number through
  `formatSignedDelta`, and `Activity.noAmount` where it is `null`.
- The detail sheet renders the guard's absolute value through `formatFiat` in the
  slot the amount figure occupies, and `Activity.detail.amountNotRecorded` where
  it is `null`. #233's copy is unchanged and still names no event kind: it
  explains a cell that has no figure, whatever left it empty.

**The figure is the event's settlement currency, never a display preference.**
`amountMinor` denominates the fiat an event was settled in and `settlementCurrency`
names it (ADR-0034), while the display currency affects valuation and reaches the
screen through a price pair — so a zero is formatted in the event's own currency
and minor scale, exactly as a non-zero amount beside it is. "Recorded nothing" is
a statement about the event, not about how the app chooses to display amounts.

**The zero is unsigned.** The guard returns `0` and never `-0`, which the sign
convention would otherwise produce on an outflow's negation. Sign display is the
formatter's (`signDisplay: "exceptZero"`), and a `-0` reaching it would print a
signed zero for a source that recorded no amount at all; the two are
indistinguishable in the stored event, so the screen does not invent a sign. The
zero is not coloured as a receipt either, which the existing positive-only rule
already decides.

**Nothing stored is rewritten.** A `0` already in the ledger reads as a figure
from the moment this ships; a `null` stays absent, and no backfill reconstructs
an amount a source never recorded. The decision is about reading an event, not
about writing one.

## Consequences

- **A zero and an absence are distinguishable on screen.** "The source recorded
  nothing" and "the source said nothing" render differently from now on, which is
  what #233's copy was added to say and what #286 asked for.
- **The guard's two facts are asserted separately, and the guard cannot lose the
  distinction silently.** The zero case is asserted with a matcher that
  distinguishes `-0` from `0`, so the unsigned-zero clause is pinned rather than
  intended; the `null` and the transfer cases are asserted beside it.
- **No schema, store, version or backup change.** The decision is read-side only:
  `packages/core`'s contract keeps `amountMinor` exactly as ADR-0012 fixed it, no
  Dexie version moves, and the backup's members do not change.
- **A group's residual basis is untouched.** The classification panel's basis
  input and the detail sheet's other rows have their own rules; this record
  changes the amount slot alone.
- **The field list is the current specification.** `docs/design/field-lists/activity.md`
  states which value renders which state in both renderers, and this record is why;
  ADR-0012 remains the accepted record of the field set, with the two sentences
  quoted above superseded here.
