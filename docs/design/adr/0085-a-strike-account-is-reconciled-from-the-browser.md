# ADR-0085: A Strike account is reconciled from the browser

- Status: Accepted
- Date: 2026-12-01
- Issues: #482
- Reads: `docs/design/adr/0047-a-read-only-strike-key-may-be-kept-on-this-device.md`
  (the key's whole contract), ADR-0002 (the statement is the ledger of record and
  the API is enrichment), ADR-0003 (a reconciliation record is not a ledger
  event), ADR-0019 with `docs/design/schema-versions.md` (the schema ladder),
  ADR-0021 and ADR-0080 (what a restore does to a store), ADR-0046 (a count the
  view can derive is not stored), ADR-0058 (a refusal, a transport failure and an
  unusable answer are three answers), ADR-0059 and ADR-0065 (the one-policy
  `connect-src`), ADR-0075 (a per-source record, its port and its surface) and
  ADR-0077 (the reading this ticket takes up)
- Answers: ADR-0047 §1's "the value lives only in the form's memory for the
  session and is dropped once the account is added" — the value now lives for the
  session in module scope, and is what a check with no stored key uses. §4's
  "Today's only value reader is the encrypted backup export" — the check is a
  second one, and still by source id. §10's "no such call exists yet, so today's
  check is a local length check" — the call now exists, and the intake's length
  gate is not the check. ADR-0077 §Consequences' "reconciling a Strike source
  against `/v1/balances` … stays out of scope on the ticket" — it is this
  ticket's scope. ADR-0003 §Consequences' "Reconciling deposit records against
  `/v1/deposits` is #31 work, because it needs persistence to store the
  exchange-side ids" — that persistence is §4 below. ADR-0059 §Decision's
  `connect-src` row and ADR-0065's policy: the issuer's origin joins the list.
  No accepted record is edited.

## Context

A `strike` account is the app's one exchange feed, and until now the app never
asked Strike anything: the intake's "check" is a local length test
(`apps/web/src/lib/source-intake.ts`), `grep -rln strike apps/api/src` prints
nothing, and the kept key's only value reader is the encrypted backup export.
The ticket asks for the account's balance and deposits to be checked against
Strike's own report, and `change.md` fixes the shape: the browser calls the
host directly, because `CONTRIBUTING.md` §5.4 lets a user-owned credential travel
to the party that issued it and nowhere else.

The two payloads below were the provider's published shape, read on
2026-12-01. An authenticated read on 2026-12-12 (a person running the
probe §Consequences names, in their own browser; sanitised bytes
recorded as `packages/core/src/strike/fixtures/balances.json` and
`deposits.json`, #535) confirmed the documented shape: balance rows
carry the six figures with `stacks` present on the BTC row and absent
on EUR — BTC figures formatted without decimals (`"0"`) where EUR
uses two — and the deposits envelope is exactly
`{items, count, isCountUnknown}` with no cursor field, completed items
omitting `failureReason`.

- `GET https://api.strike.me/v1/balances` answers **an array of rows**, one per
  currency, each with the decimal strings `current`, `pending`, `outgoing`,
  `reserved`, `available` and `total`, and — on the `BTC` row only — a `stacks`
  array of `{name, amount}`. `current` is "the balance that is currently
  available for trading … Does not include funds in Stacks", and "funds in
  Stacks are not included in any other field on this row".
- `GET …/v1/deposits` answers `{items, count, isCountUnknown}` paged by
  `$skip`/`$top`, each item carrying `id`, `amount {amount, currency}`,
  `fee {amount, currency}`, `totalAmount {amount, currency}`, `state` of `NEW`,
  `PENDING`, `COMPLETED`, `FAILED` or `REVERSED`, and an optional `failureReason`.
  **It carries no timestamp.**
- An `OPTIONS` preflight on both routes answers `204` with
  `access-control-allow-origin: *` and `access-control-allow-headers:
  authorization`, and an unauthenticated `GET` answers `401` with
  `{"data":{"status":401,"code":"UNAUTHORIZED","message":"Invalid or unspecified
  identity."}}`. The failure body is one envelope for every refusal, so a wrong
  key and an expired one are indistinguishable from what the app can read.

The ledger figure the check has is the account's open lots: `computeLots(...)`
filtered to the account and `satsRemaining > 0`. A Strike `Send` row consumes its
lot when it lands, which is why a settled withdrawal matches `current` and not
`total`.

## Decision

### 1. The browser is Strike's client

`apps/web` calls `https://api.strike.me` directly, with the key it already holds,
and `https://api.strike.me` joins `connect-src` beside `'self'` and the validated
relay origin. `apps/api` gains no route, no credential and no record of one; the
`@zk-sats/api` entry stays types-only, and `grep -rln strike apps/api/src` still
prints nothing. `CONTRIBUTING.md` §7.6's policy sentence names the issuer
because the standard would otherwise describe a policy the app does not ship.

### 2. The client and the readings live in `@zk-sats/core`, behind an injected transport

`packages/core/src/strike` holds two payload schemas and one client whose only
I/O is a transport the caller supplies (`{method, url, headers} => {status,
body}`). Nothing in it names `fetch`, `window`, `document`, `process`, `Buffer`,
`localStorage` or a Dexie table, and both reads take the origin and the key as
arguments. `packages/core/src/reconciliation` holds three pure readings: the
balance comparison, the deposit join and the record the check writes, plus the
reading a visit renders. A rejection from the transport is a transport failure,
not a payload (ADR-0058); a non-`200` is a status, not a parse.

The deposit read walks `$skip` by the items a page carried until a page comes
back empty, and a page repeating the previous page's items ends the read without
claiming the rest. No page ceiling is invented — there is no relay in this path.

### 3. The compared figure is `current` plus every open Stack

The exchange's figure is the `BTC` row's `current` parsed to whole sats, plus the
sum of every open Stack's `amount`. The app's figure is the account's open lots.
The reported difference is the app's minus the exchange's, and the answer names
the trading figure (`current`), the Stack total and each Stack's own pair.
`pending`, `reserved`, `outgoing` and `available` render beside a difference and
not on a match: they are what explains a difference.

An absent `BTC` row reads as zero — an account holding no bitcoin is not an
answer the app could not use. A `BTC` row that is present and unusable is: a
missing or malformed `current`, `pending`, `reserved`, `outgoing` or `available`,
a Stack whose name or amount the app cannot hold, or **two `BTC` rows**, because
the app cannot tell which figure is the balance. Figures parse exactly: a sign,
a non-decimal shape, or more than eight decimals is a figure the app cannot hold;
trailing zeros are stripped before that test, so a padded `"0.00118500000"` is a
figure it can. A Stack's name is user text: it renders as a text node and is
never a message key or markup.

Fiat and other currencies are not compared: only the `BTC` row enters the figure.
They are not exempt from parsing, though — `balancesPayloadSchema` requires each
row's `currency` and its six decimal strings, so a fiat row that is malformed
makes the whole answer unusable, exactly as a malformed `BTC` row does, while a
well-formed fiat row is ignored.

### 4. The record is a Dexie store keyed by source id, and it is not a backup member

`apps/web/src/lib/db` declares schema version 11 and adds one store keyed
`sourceId`, behind a `ReconciliationRepository` port declared in core. A row
holds what the last check compared and found: `sourceId`, `checkedAt`,
`ledgerSats`, the host's `currentSats`, `pendingSats`, `reservedSats`,
`outgoingSats`, `availableSats`, the Stack `{name, sats}` pairs and each
`COMPLETED` deposit's `{id, amount, currency}` — the host's own strings, so the
comparison stays reproducible at a visit. Nothing the view can derive is stored:
no Stack total, no exchange total, no difference, no deposit state, no count
(ADR-0046). Nothing derived from the key is stored — no value, prefix, suffix,
length or hash (ADR-0047 §2). Exactly one row exists per source and each check
replaces it.

The record does **not** travel in a `.zksats` file, and `BACKUP_FORMAT_VERSION`
stays 4. A restore clears the store inside `replaceStores`' transaction, so the
first visit after a restore reads the never-checked state rather than a stale
answer. The record dies with its source: `removeSource` forgets it beside the key
and the statements, and delete-all gains a part for it.

### 5. The key resolves stored row, session value, no key

A check reads the account's stored key first (`readStrikeKey`, by source id and
never through a list). With none stored it uses the value the intake kept in
module scope for this session, whether or not the opt-in was chosen; with neither
it states `no key` and issues no request. The session value is memory only: it is
written to no storage, appears in no query key, query payload, mutation variable
or mutation result, and reaches no rendered node, log sink or error report.
`Sources.strikeKey.privacy` — "It is not kept after this session" — stays true of
it.

### 6. Five states, each with its own string

| State | Reached by |
| --- | --- |
| `Sources.reconcile.refused` | a `401` — one string for a wrong key and an expired one, because the host's body does not separate them |
| `Sources.reconcile.rateLimited` | a `429` |
| `Sources.reconcile.unreachable` | a rejected request, a DNS or TLS failure, a CORS refusal |
| `Sources.reconcile.unusableAnswer` | a `200` whose body fails either payload schema, a `BTC` row present and unusable, or any status other than `200`, `401` and `429` — a `201` or a `204` included |
| `Sources.reconcile.noKey` | no stored key and no session value |

An expired key is not a state of its own: it is the refusal a `401` reaches. A
`403` or a `500` is neither the `401` refusal, the `429` rate limit nor a
transport failure, and the only one of the five that is true of a host that
answered is the unusable answer (ADR-0058), so it reaches that state rather than
a sixth. A refusal, the rate limit, the unreachable host and the unusable answer
each write no record, so the record the dialog was showing stands.

### 7. Deposits join on the exchange-side id, `COMPLETED` only

Only a `COMPLETED` item is a fiat deposit the statement's row records, so only
those enter the record. The join is on `id` against the stored
`StrikeCsvDeposit.transactionId` — `strikeCsvDepositSchema` carries no source id
and `listDeposits` has no per-source read, so the app's side is the device's rows
by that id, and nothing is claimed about a stored row the host did not list for
this account. A matched id compares `amount.amount` in minor units (the exponent
is two for `USD` and `EUR`) and `amount.currency` against `settlementCurrency`,
reporting a difference per field; `fee` and `totalAmount` are not compared
because the stored row holds neither, and `occurredAt` is not compared because the
host item carries no timestamp. A matched id in a currency the app does not
support is a currency difference with no amount comparison.

"What changed" is read at the visit, from the record's own host entries against
the deposit rows as they stand: a statement imported after the check makes its
line read as imported without a second call, and each line belongs to the
record's `checkedAt`. The row stores no added, removed or changed id array,
because a replaced row has no predecessor to diff against. The limit is stated
where it bites: a deposit the host no longer lists after a `REVERSED` leaves no
line.

### 8. A failed record write is not a failed check

The answer is rendered and one copy, `Sources.reconcile.notStored`, says the
record was not stored. The shared `Errors.storageWrite` would claim the check
wrote nothing, which is false about the answer the visit exists to show; ADR-0028
makes a refusal true of what survived, which here is the answer and not the row.
A retry writes normally. A check writes the record and nothing else: no ledger
event, deposit, source, statement, key or chain-state row is written or rewritten,
because the statement stays the ledger of record and the exchange's answer is
enrichment (ADR-0002).

## Consequences

- **The call is one line of policy and one of copy.**
  `apps/web/src/lib/csp.ts` pushes `STRIKE_API_ORIGIN` beside `'self'` and the
  relay origin in both environments, and `apps/web/src/lib/csp.test.ts` holds the
  token in the built policy while `apps/web/playwright/csp.spec.ts` holds it in
  the delivered header. `apps/web/src/lib/strike-api.ts` is the only `fetch` on
  that host.
- **The transport contract is held by unit cases.**
  `packages/core/src/strike/client.test.ts`'s "reads both routes through the
  transport it is handed" and "pages deposits until a page is empty";
  `packages/core/src/strike/payloads.test.ts`'s eight schema cases.
- **The reading is held without a database.**
  `packages/core/src/reconciliation/compare-balances.test.ts`'s "adds every open
  Stack to current so an account with a Stack reads a match" and "compares an
  absent BTC row against zero";
  `packages/core/src/reconciliation/compare-deposits.test.ts`'s "reports a
  matched id in an unsupported currency as a currency difference with no amount
  comparison"; `packages/core/src/reconciliation/read-visit.test.ts`'s "reads a
  statement imported after the check as matched";
  `packages/core/src/reconciliation/record.test.ts`'s "carries the figures, the
  Stack pairs and the host's deposit entries, and nothing derived".
- **The store's ladder is held by its migration case.**
  `apps/web/src/lib/db/client.test.ts`'s "C28 — upgrades a version-10 database,
  keeping every stored row and declaring an empty reconciliations store", and
  `docs/design/schema-versions.md`'s version-11 row.
- **The check's shape is held by the hook's cases.**
  `apps/web/src/hooks/use-run-strike-reconciliation.test.tsx`'s "writes the
  reconciliation row and no other row when the host answers", "runs with the
  session key when no key is stored" and "states no key and calls nothing when
  neither source holds one".
- **The surface is held by the dialog's cases.**
  `apps/web/src/app/(app)/sources/_components/source-reconciliation-dialog.test.tsx`
  holds the five states' strings, the Stack name as text, the four figures only
  beside a difference, that opening the dialog issues no request, and that a
  record the read could not load and a check that failed each carry their own
  copy rather than the shared storage message.
- **The browser path is a case, not a claim.**
  `apps/web/playwright/strike-reconcile.spec.ts` drives the flow against the MSW
  handlers: a match, the stored record after a reload, a difference with the four
  figures, each refusal and the no-key account.
- **The payload facts are not reproducible from a checkout.** The probe commands
  that produced §Context were run on 2026-12-01 and are quoted there, and a
  checkout can re-run them: `curl -s -o /dev/null -w '%{http_code}'
  -X OPTIONS https://api.strike.me/v1/balances -H 'Origin: http://localhost:3000'
  -H 'Access-Control-Request-Headers: authorization'` prints `204`, and a bare
  `curl -s https://api.strike.me/v1/balances` prints the `401` envelope. A
  `200` needs a key no checkout holds; the authenticated body was recorded
  on 2026-12-12 by that probe and is held, sanitised, as fixtures beside
  the schemas (#535); the readings are built so an
  added field, a padded decimal or a `403` does not invalidate them (ADR-0072's
  evidence rule).
