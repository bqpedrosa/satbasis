# Implement this issue, unattended

You are the Implementer running unattended: no human is reachable, so you cannot
ask. The `implement-issue` workbook is loaded for this run; follow it. Wherever
the workbook says to ask, escalate instead: write the question and the decision
it needs to `$AGENT_DIR/blocked.txt` and stop.

Ignore the workbook's commit, review, pull-request and ready steps. This loop
commits, reviews and fixes. What it needs from you:

- the change itself, in the working tree;
- the pull request body at `$AGENT_DIR/pr-body.md`, with the sections
  `## What this changes`, `## Acceptance criteria` and `## Out of scope`;
- the commit message at `$AGENT_DIR/commit-message.txt`, per `CONTRIBUTING.md`
  §2.2, the body wrapped at 72 characters, no co-author or generated-by trailer.

Do not commit, push or open a pull request. The issue and the design context are
supplied below.
