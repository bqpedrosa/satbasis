# The upgrade's null-source test keeps its one equivalent mutant

Date: 2026-11-14

#354 found seven surviving mutants on the version-6 guard in
`apps/web/src/lib/db/spend-figure-upgrade.ts`. Six were generated on two
conditions that repeated what `isWalletSpendOutflow` already checks —
`event.type !== "selfTransferOut"` and `event.txid === null` — so removing the
duplicate conditions, which carried no behaviour of their own, removed those
mutants with them. The seventh sits on the one condition the guard keeps.

## What remains

The guard now reads:

```ts
if (
  event.sourceId === null ||
  !isWalletSpendOutflow(event, event.sourceId)
) {
  continue;
}
```

`event.sourceId === null` stays because `LedgerEvent`'s `sourceId` is
`z.string().nullable()` (`packages/core/src/contract/index.ts`) and
`isWalletSpendOutflow(event, walletId: string)` cannot take a `null`
(`packages/core/src/chain-state/wallet-spend.ts`). The predicate is the rule the
deleted lines repeated:

```ts
// packages/core/src/chain-state/wallet-spend.ts
if (
  event.type !== "selfTransferOut" ||
  event.txid === null ||
  event.sourceId !== walletId
) {
  return false;
}
```

Its third condition compares the `walletId` it is handed with `event.sourceId`,
so under the guard's call the two are the same value and the comparison is a
tautology. The deleted `type` and `txid` tests could therefore refuse only
events the predicate already refuses.

Stryker's `ConditionalExpression` mutator yields `false` and returns for a
boolean expression whose parent is a `LogicalExpression` with operator `||`
(`@stryker-mutator/instrumenter`'s
`src/mutators/conditional-expression-mutator.ts`, installed with the package),
so `event.sourceId === null` — a comparison whose parent is the guard's `||` —
yields exactly one mutant: the comparison replaced by `false`.

## Why it is equivalent

The mutant changes the flow only for an event whose `sourceId` is `null`; every
other event takes the same branch with either spelling.

An event past the guard reaches the wallet's rows:

```ts
// apps/web/src/lib/db/spend-figure-upgrade.ts
const walletRows = utxos.filter((row) => row.walletId === event.sourceId);
```

Under the mutant `event.sourceId` is `null`, and no stored row can carry that
wallet id:

```ts
// packages/core/src/chain-state/row.ts
export const chainStateUtxoSchema = utxoSchema.extend({
  walletId: z.string().min(1),
```

so the wallet's rows are empty, `deriveWalletSpendFigure` returns `null` when no
spent row of the transaction carries a fee
(`packages/core/src/chain-state/wallet-spend.ts`), and the callback proposes no
update. The identity is also wallet-scoped (ADR-0036): the event would have to
carry an `externalId` of `"null:<txid>"` and the `id` derived from it, which no
writer produces.

The one witness that would kill the mutant is a `ChainStateUtxo` with
`walletId: null`, a matching `spentByTxid` and a `spentFeeSats` — a row no
schema can store, so a test could only reach it by casting a row the production
code never builds. That is a test of the cast, not of the upgrade.

## What holds it

- The `C16 — leaves an outflow with no source id alone` case in
  `apps/web/src/lib/db/spend-figure-upgrade.test.ts` pins the branch's outcome:
  an outflow with a null source id proposes no update.
- `node scripts/mutation-changed.mjs` (ADR-0015) is the on-demand pass that
  reports the survivor. Survivors are reported, not blocking, and no pull
  request, hook or run pays a mutation pass.

## What it refuses

- Casting the argument (`event.sourceId as string`) or substituting a
  placeholder (`event.sourceId ?? ""`) to stop the mutant being generated. Both
  hide the nullability the predicate's signature encodes, and both move an
  equivalent mutant into a `StringLiteral` or a `??` operator.
- Widening `isWalletSpendOutflow`'s parameter to `string | null`. The
  wallet-scoped identity is core's and ADR-0051 leaves it untouched.
- Splitting the guard into two `if` statements. A comparison that is an `if`'s
  own test instead yields both literals (`isTestOfCondition` in the same mutator
  file), so it trades one equivalent survivor for that survivor plus one mutant
  the suite kills.
- Mocking the predicate to assert it is never called with `null`. That pins an
  implementation detail rather than an outcome of the upgrade.

## Consequences

- The version-6 upgrade states its identification rule once, in the predicate,
  and the module's suite holds each of ADR-0040's five conditions through
  `spendFigureUpdates`.
- A reader who sees the survivor in a mutation report finds this record instead
  of re-deriving it. The evidence is the test and the two core paths above, all
  of which a fresh checkout carries.
- Reversal: if the null test becomes observable — a persisted row type that can
  carry a `null` wallet id, say — this record is superseded by one that names
  it, and a test replaces the disposition.
