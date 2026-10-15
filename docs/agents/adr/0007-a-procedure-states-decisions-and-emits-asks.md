# A procedure states decisions and emits asks

The Implementer's workbook was written for an attended execution: its first
step said "if the reference is ambiguous, ask", and its guardrails assumed a
person at the other end. That works until a second execution wants the same
procedure. The unattended prompt had to patch around it — *"wherever the
workbook says to ask, escalate instead"* — and had to name the workbook's
steps it should ignore. A procedure whose instructions depend on who is
reachable cannot be pointed at a new execution without editing it, which is
the one thing [ADR-0002](0002-agent-is-a-role.md) exists to prevent.

A procedure now **states** the decision it needs and **emits** it; the
execution **binds** it. An attended execution turns the ask into a prompt;
an unattended one writes it to `$AGENT_DIR/blocked.txt` and stops. The
execution owns the trigger, the credentials and the trust boundary, and it
also owns the artifacts it alone can place — the plan, the commit and the
pull request. The workbook names them; it does not perform or assume them.

## Considered options

- **Keep the attended phrasing and let each new execution patch it.** This
  is what produced a prompt that instructs a run to ignore half the
  procedure. Rejected: every execution would carry the same patch, and they
  would drift.
- **Write two workbooks, one per reachability.** Rejected in
  [ADR-0005](0005-a-workbook-sequences-skills.md)'s spirit: the
  reachability is an execution property, not a second procedure.
- **Make the ask a tool call.** Deferred, not rejected. The output needs to
  be an artifact an execution can read; whether that artifact is a sentinel
  line or a tool is an implementation choice, and the sentinel needs no new
  interface.

## Consequences

- `docs/agents/glossary.md` gains **Plan** and **Change**; the unattended
  prompt binds `ASK:` to `blocked.txt`. Splitting the workbook's delivery
  steps so an execution no longer ignores them is the follow-up this
  decision names, not part of it.
- A workbook step that produces an artifact an execution owns is written as
  an output, the same shape as `<!-- ai-review-verdict -->`.
- Going dark-factory is a new execution that binds the same asks and owns
  the same artifacts; it is not a rewrite of any procedure.
