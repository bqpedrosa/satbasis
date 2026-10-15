# Agent workflow

The machinery that produces and judges work in this repository. The product's own language is in [../design/glossary.md](../design/glossary.md); this file covers only what `docs/agents/` and `.agents/skills/` are made of.

## Language

**Change**:
The unit of work: a behaviour to add, fix or remove, described by an issue, a ticket or a paragraph. A ticket is the tracker's form of one.
_Avoid_: task, work item, feature

**Plan**:
What the implementer intends to do and why — the seam, the slices, the non-goals and the riskiest unknown — written after the criteria and before the code. It is an artifact of the execution, not a committed document.
_Avoid_: build plan (turbo's `build` is a task), design (that is the design context)

**Agent**:
A role with a mandate — the thing a person or a trigger invokes. An agent runs a workbook; it is not a procedure itself.
_Avoid_: agent (for the program that runs it — say *provider*, or name it: pi), persona, bot

**Skill**:
One procedure, followed by a person mid-flow or by an agent. It holds no trigger and no credentials. A skill may compose other skills; a workbook is the kind that does.
_Avoid_: agent, prompt

**Workbook**:
The skill that opens an agent's mandate: it sequences the skills the job composes and decides when each runs. It is a skill, not a fourth layer.
_Avoid_: playbook, workflow, runbook

**Execution**:
One way an agent is run. Where it runs and who is reachable are independent of each other.
_Avoid_: run (Orca's "Run" is its own supervised container)

**Harness**:
The deterministic half of an execution: it builds the diff, parses the verdict, does the arithmetic and applies the gate. A harness script is judge-owned and scored by fixtures; an execution script only sequences, and may not restate the procedure.
_Avoid_: script (unqualified), workflow (GitHub's own sense)

**Worker**:
The machine-side execution: one agent running in one terminal on one checkout, under Orca. The CI-side equivalent is a runner.
_Avoid_: agent (unqualified), subagent

**Attended**:
An execution with a person reachable to answer, so its procedure may ask instead of stopping. An unattended execution holds the trigger and the credentials; an attended one holds neither.
_Avoid_: manual, human, interactive, HITL

**Record**:
What a maintainer needs to operate an agent: its mandate, its setup, its trust boundary, and how each execution is dispatched. A record never restates a procedure.
_Avoid_: doc, readme

**Axis**:
One of the two judgments a review makes independently — Standards or Spec — reported separately so that neither can mask the other.
_Avoid_: dimension, pass

**Verdict**:
The machine-readable outcome of a review: counts per axis, and whether a spec was stated.
_Avoid_: result, score

**Review gate**:
The rule that a change with a Hard finding, or an unmet stated spec, may not merge.
_Avoid_: gate (unqualified — Orca's "decision gate" is a different thing)

**Design context**:
The decision records and specification documents a change is judged against.
_Avoid_: context, docs

**Vendored skill**:
A skill synchronized from an outside source and never edited here, so that updating it stays diffable.
_Avoid_: external, third-party
