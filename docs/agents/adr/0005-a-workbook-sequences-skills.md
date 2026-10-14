# A job's skill is a workbook that sequences other skills

The Implementer's procedure — load the issue, assemble the design context,
write criteria, implement, verify, deliver — is not one leaf procedure. It is a
skill whose steps are skills, and calling it a skill beside the ones it
sequences left no word for the difference: `implement-issue` and `run-oracles`
looked like the same kind of thing, one merely longer.

The glossary now names the opening skill a **workbook**: the skill that
sequences the job's other skills and decides when each runs. It is still a
skill — the agent runs it, not a fourth layer — but the vocabulary separates
the whole from its parts, so a record can say which skill opens a mandate and a
change can move one step without rewriting the job.

## Consequences

- `docs/agents/glossary.md` gains **Workbook**, and `Agent` now runs one.
- `docs/agents/implementer.md` points at the workbook as the Implementer's
  entry point.
- A future unattended execution loads the same workbook rather than growing a
  second copy of it.
