# Agent is a role, not an execution

`docs/agents/` used "Agent" for an agent's *unattended execution* — a workflow, a trigger, a trust boundary — and left the actor and the procedure half-named. The bill for that came due three times: the layer table needed two rows for one implementer, "Implementer, unattended" and "Implementer, attended"; `decompose-epic` was a procedure composed of four other procedures, which a leaf-shaped container cannot express; and the vendored `code-review` skill already called its two halves "parallel sub-agents", a word this repository had no equivalent for. We name the actor **Agent** and give it a mandate; **Skill** stays the procedure it composes; and an **Execution** is one way the agent is run, split on two independent axes — where it runs (worker or runner) and who is reachable (attended or unattended).

## Consequences

- `docs/agents/<name>.md` finally means what the directory says: an agent's record. The files barely move — `implement-issue.md`, `code-review.md` and `decompose-epic.md` already were agent records.
- The property that carries a safety weight is no longer a noun. It moves into a sentence the glossary states outright: an unattended execution holds the trigger and the credentials; an attended one holds neither. `docs/agents/code-review.md` § Isolation and `check-agent-scope.mjs` both rest on it.
- Untrusted input is a third, separate property: a pull request's diff can carry instructions that steer a reviewer, so the CI reviewer runs with no tools and no context files while the same harness on a worker does not need to.
- "Agent" joins its own `_Avoid_` list for the program's meaning — Orca's `--agent pi`, and pi's own `pi-coding-agent`. Say *provider*, or name the program.
- Vendored skills are not edited to match. `grill-with-docs`, `triage` and `wayfinder` name a `Skill` tool this harness does not have; the invocation vocabulary is corrected in the skills and records authored here, and the incompatibility is recorded rather than patched.
