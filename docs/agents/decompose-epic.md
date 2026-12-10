# Decomposing an epic — this repository's guardrails

The decomposition procedure is the factory's: `factory decompose <epic>`
loads the factory's `decompose-epic`, `grilling`, `grill-with-docs`,
`domain-modeling`, `to-spec`, `to-tickets` and `codebase-design` skills
(dark-factory ADR-0307). Read those procedures there. What lives here is
what only this repository can state: how big a ticket may be, and which
moves in it cannot be taken back. The factory skill reads this record
before its generic guardrails; where the two differ, this record wins.

Every decomposed ticket must satisfy these rules.

- **Size for one execution.** The review reads the whole diff, this
  repository sets no per-file or total line budget in `factory.toml`, and
  Playwright runs inside the run — so a ticket is sized by what one
  execution can hold, not by a context window or a skip threshold. Target
  a few hundred lines. A multi-thousand-line ticket is the anti-pattern
  decomposition exists to prevent.
- **At most one irreversible move per ticket.** A declared version is the
  change a wrong ticket cannot take back. In this repository the concrete
  irreversible moves are: a Dexie schema version, which cannot be
  un-migrated (ADR-0019); a `.zksats` backup format version, which must
  round-trip with every format already written (ADR-0020, ADR-0021); a
  relay route contract, which is consumed by clients already shipped
  (ADR-0025); and a source-identity scheme, which is permanent
  (ADR-0023, ADR-0026). A ticket declares at most one of them and names it
  in its body. Two in one ticket is two tickets, sequenced so the
  irreversible one lands last, on arithmetic that is already green.
- **A ticket names its surfaces, and may name three.** The surfaces are:
  core domain · local store and schema · backup and restore · UI · relay
  · e2e. Name them in the ticket body. A fourth surface is a second
  ticket, cut along the irreversible line above, so that being wrong
  costs one revert rather than three.
- **The parent link is the check.** A ticket that carries a readiness
  marker and no parent epic is a ticket nothing sized: no guardrail here
  ran on it, so its size is whatever its author happened to write. When a
  ticket is promoted from a conversation, a review finding or a single
  issue instead of being decomposed from an epic, say so in its body and
  say which of the rules above were applied by hand.
- **Acceptance criteria trace to the spec.** `CONTRIBUTING.md` §8.5 governs
  their detail — one criterion per field for any structure the change
  stores, parses or transports. The implementer carries them into the
  pull request body, which is what the review reads; see
  [test-strategy.md](test-strategy.md).
- **The epic stays open and unmodified.** Decomposition adds children; it
  never closes or edits the parent.
