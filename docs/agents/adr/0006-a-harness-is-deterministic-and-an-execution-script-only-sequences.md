# A harness is deterministic; an execution script may only sequence

The scripts under `.github/scripts/` had grown into two kinds of thing with
one word for both. `parse-verdict.sh`, `merge-review.sh` and
`check-verdict.sh` **decide** the outcome: they turn a model's prose into
counts, do the arithmetic and apply the gate, and the fixtures under
`.github/code-review/eval/` score them. `run-review.sh`, `run-adversarial.sh` and
`run-agent-loop.sh` **decide nothing**; they sequence the deciding scripts
and the model. Called one undifferentiated "review harness", a rule could
move from the deciding half into the sequencing half and stop being scored
without any diff looking wrong.

The glossary now names the deciding half a **Harness**: deterministic,
judge-owned and scored by fixtures. The sequencing half is an **execution
script**, which may sequence the procedure but never restate it. [ADR-0004]
(0004-agent-executions-run-locally.md) already had to rework
`run-agent-loop.sh` when the procedure moved from prompts to the skill;
that rework is the evidence the line matters.

## Consequences

- A change to a harness script is a change to the judge, so it is scored —
  the reviewer's eval runs whenever a diff touches `.github/**`.
- A change to an execution script is not scored, because it decides
  nothing; it is judged on whether it still sequences the procedure and
  only that.
- `docs/agents/glossary.md` gains **Harness**, so the word has a definition
  where `reviewer.md` uses it.
- The vendor rule is unaffected: the vendored `code-review` skill is a
  procedure, not a harness, and is still never edited.
