# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those
roles to the actual label strings used in this repo's issue tracker.

| Label in the skills | Label in our tracker | Meaning                                      |
| ------------------- | -------------------- | -------------------------------------------- |
| `needs-triage`      | `needs-triage`       | Maintainer needs to evaluate this issue      |
| `needs-info`        | `needs-info`         | Waiting on reporter for more information     |
| `ready-for-agent`   | `agent:ready`        | Fully specified, ready for the unattended implementer |
| `ready-for-human`   | `ready-for-human`    | Requires human implementation                |
| `wontfix`           | `wontfix`            | Will not be actioned                         |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the
corresponding label string from this table.

`agent:ready` is a readiness marker: it records that an issue is fully specified
and safe for the implementer's unattended execution. It starts nothing.

`.github/workflows/implement-issue.yml` is started by dispatching it with an
issue number, and dispatching is the authorization: only a maintainer can do it,
and the issue body is untrusted input to the agent. Do not make the label a
trigger — GitHub fires `issues: labeled` for labels applied at issue creation, so
a label trigger starts a run for every issue created ready. Start an issue only
when its blockers are closed; the workflow refuses one that still has an open
blocker.

```bash
gh workflow run implement-issue.yml -f issue=<n>
```
