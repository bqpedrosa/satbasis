# A finding is disposed of in one of three records

Nine runs asked for this rule and never got it. Signature `review:standards`,
remedy `judgement-finding-needs-a-home`: eleven ledger rows across runs 183,
184, 185, 226, 227, 228, 241, 243 and 244 record findings that their own review
decided, that nobody repaired or filed or named, and that the run then delivered.
Runs 241 and 243 named the fix in as many words — "CONTRIBUTING §3.3/8.5 must
make a decided judgement finding fixed or ticketed before done" — while §3.3
spent its sentences on which stage runs the review and where a verdict lands.

The reason it never landed is the reason it was needed. A judgement never blocks,
so nothing in the run's pass was waiting on one, and prose in a standard that no
oracle reads is what [0011](0011-an-oracle-runs-or-is-withdrawn.md) is about. The
engine now asks instead of trusting prose: a passing review whose decided findings
have no disposition raises a gate that `autoApprove` cannot waive, and
`factory dispose` records one answer per finding
([dark-factory ADR-0070](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/0070-a-decided-judgement-finding-is-disposed-of-before-the-run-ends.md)).
The engine checks that the record a person named exists. It cannot check that the
record is the right one, and it cannot know what a home means here. That is what
this record decides, and what §3.3 now states.

## Decision

`CONTRIBUTING.md` §3.3 states the merge criterion in this repository's terms: a
change is ready to merge when no finding against it names a rule the standard
states, every acceptance criterion it states is met, and every finding a review
raised against it is disposed of. A finding is disposed of in exactly one of
three ways:

- **repaired** in the change — the fix travels with the finding that found it;
- **filed** as an issue carrying acceptance criteria, an out-of-scope section and
  the readiness marker [`../triage-labels.md`](../triage-labels.md) names. An
  issue number alone is not a home: a gap nobody can start is a gap still lost,
  and this repository has no other way to say "the work is defined";
- **named as a non-goal** in the pull request description, on the line that says
  what the change does not do.

A finding with none of the three is not ready, whatever the change's severity
count says. The vocabulary of severities, and which findings reach a person, stay
the engine's; this record adds no severity and no gate.

## Considered alternatives

- **Write the sentence and leave the enforcement to the engine.** This is what
  happened: the sentence is asked for here and enforced there, and neither half
  works alone. The project's half was missing, not the enforcement.
- **Make a decided finding block the merge.** Rejected: a judgement is what no
  check decides, and blocking on one makes a taste a merge gate. The disposition is
  the decision, and it is the person's — the engine refuses to let a policy pick
  one, and so does this record.
- **Let the review dispose of its own finding.** Rejected: a `filed` disposition
  needs an issue number and a `repaired` one a commit, so a reading that wrote its
  own dispositions would be filing the work it just judged and marking it done.
- **Put it in §8.5 as well.** Rejected as scope that duplicates: §8.5 governs how
  a test is derived, §3.3 governs what may merge, and the eleven rows were decided
  findings of every kind — test smells included — that reached a merge with no
  home. One sentence at the gate covers all of them; a second sentence in the
  testing section would state the same duty where nothing reads it.

## Consequences

- A run cannot end with a decided finding nobody disposed of, and the person the
  gate stops for answers once per finding instead of re-reading a review.
- What counts as a home is this repository's sentence, and the strictest part of
  it is the one the engine cannot see: `filed` means an issue with acceptance
  criteria and a readiness marker. A driver that files a bare issue has disposed of
  nothing, and the review says so.
- §3.3's criterion is now stated without the engine's vocabulary — no `Hard`, no
  "stated spec", no "verdict" — so a factory release cannot falsify it. That is the
  same pass [0012](0012-the-entry-files-state-this-repositorys-facts.md) records.
- The ledger's own wording, "§3.3/§8.5", is only half-satisfied by design: §8.5
  gains no sentence of this duty, for the reason above. The one thing it loses in
  this pass is an engine restatement, which
  [0012](0012-the-entry-files-state-this-repositorys-facts.md) records. If findings
  keep arriving from §8.5's subject with no home, the disposition is still
  §3.3's, and the missing rule would be a different one.
- Reversal: if the engine ever allows a fourth answer, or a disposition that names
  no record, this record is superseded rather than edited — the three ways are a
  closed list here because the engine's gate is a closed list there.
