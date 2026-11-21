# The entry files state this repository's facts and link the factory

`CONTRIBUTING.md` and `AGENTS.md` are the two files every contributor and every
agent reads first. [0008](0008-the-machinery-moved-to-the-factory.md) decided
that the machinery is the factory's and that `docs/agents/` keeps only what this
repository owns, and [`../README.md`](../README.md) states the test that decides
a fact's home — but neither file was ever held to it. Reading them against that
test turned up engine prose in both: `AGENTS.md` carried the run's verb, its
`nextAction`, its stop kinds, its gate and its review entry point;
`CONTRIBUTING.md` §3.3 carried which stage runs the review and where its verdict
lands, and §8.5 asserted what the run's loop does not do. Every one of those
sentences becomes false when dark-factory releases, and nothing in this
repository can stop it.

The rule itself was the third finding. "Restating the engine is a review
finding" lived only in `docs/agents/README.md`, a file an agent reads after
`AGENTS.md` or not at all, so nothing held the next sentence written in either
file to it. Meanwhile §3.3 spent its words on the engine and never stated the
rule nine runs asked it for — that is [0013](0013-a-finding-is-disposed-of-in-one-of-three-records.md).

## Decision

- **The rule is stated where a reader meets it.** `CONTRIBUTING.md`'s preamble
  and `AGENTS.md` both say that a sentence which would become false when the
  factory releases is a review finding. The preamble names `review` as its oracle,
  as every rule in that file does, and points at `docs/agents/README.md` for the
  longer form.
- **`AGENTS.md` is a contract plus pointers.** The factory owns the pipeline, the
  stages, the review and the run's state, and states them; this file links that
  README and its decision index. What this repository states is what the work is
  judged against — its standard, its decision records, its tests' oracles, its
  label vocabulary — plus the one rule that does not move: a driver composes a run
  and brings its decisions to a person, and decides nothing a person owns.
- **A fact another file here owns is named, not copied.** The approval paths are
  `factory.toml`'s and `.github/CODEOWNERS`'; how a decision record is superseded
  is each log's index; what makes a change ready to merge is §3.3's. `AGENTS.md`
  is intended to be the same document in every project the factory drives, so
  anything that differs between projects is a path inside a pointer and never
  prose — a copy that describes this repository's reasons is a copy that no other
  project can use. The same test reaches what the files do not say: §8.5's
  "the loop makes no Stryker run" is a negative the script itself already
  answers, so the sentence leaves `CONTRIBUTING.md` and `factory-verify.sh` keeps
  one line naming [0010](0010-the-loop-runs-no-mutation.md) as the reason the step
  is absent — the exception §4.10 allows a build script, and no more than that.

## Considered alternatives

- **Keep the paragraph and keep it in sync.** Rejected: nothing here can stop the
  factory changing, so "in sync" is a promise with no keeper. It is the drift
  [0008](0008-the-machinery-moved-to-the-factory.md) removed from `docs/agents/`,
  surviving in the one file that was never audited.
- **Move the paragraph into a document under `docs/agents/`.** Rejected: the
  reason it was in `AGENTS.md` is that an agent has read `AGENTS.md` before it has
  a shell, and a pointer to a pointer is what this change exists to end.
- **Cut `AGENTS.md` down to a link and nothing else.** Rejected: an agent that
  reads only that file must still be able to say where a defect is fixed, where a
  gap is filed, and that a finding is a person's to dispose of. Those are the
  sentences that stay.
- **State the rule once, here, and leave the two files alone.** Rejected as the
  option that has already failed: [0008](0008-the-machinery-moved-to-the-factory.md)
  and `docs/agents/README.md` both said it, in files written for whoever audits
  this repository rather than for whoever contributes to it.

## Consequences

- Neither file grows engine prose again without a rule to cite against it, and the
  rule is in the diff a reviewer is already reading.
- **The rule's oracle is `review`, and its mechanical half is deferred.** A
  reviewer reading "would this become false when the factory releases" is a
  judgement, not a check, which is the shape [0011](0011-an-oracle-runs-or-is-withdrawn.md)
  warns about. The check that would settle it needs the engine's contract, so a
  per-project blocklist is the wrong shape: it is filed upstream, as
  [dark-factory#103](https://github.com/bqpedrosa/dark-factory/issues/103), which
  asks for the template `AGENTS.md` is a copy of and a check that a copy still
  matches it. Until that lands, this repository's copy is the reference and
  `review` is what keeps it one.
- An agent reading only `AGENTS.md` no longer knows the engine's stop kinds or the
  name of the command it drives with. It knows what it is for: compose the run,
  bring the decisions to a person, and leave the findings where they were found.
- Reversal: if a future audit finds engine prose in either file twice more, the
  remedy is the upstream check arriving, not a third pass over the prose.
