# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those
roles to the actual label strings used in this repo's issue tracker.

| Label in the skills | Label in our tracker | Meaning                                      |
| ------------------- | -------------------- | -------------------------------------------- |
| `needs-triage`      | `needs-triage`       | Maintainer needs to evaluate this issue      |
| `needs-info`        | `needs-info`         | Waiting on reporter for more information     |
| `ready-for-agent`   | `agent:ready`        | Settled and sized, so a run may start on it  |
| `ready-for-human`   | `ready-for-human`    | Requires human implementation                |
| `wontfix`           | `wontfix`            | Will not be actioned                         |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the
corresponding label string from this table.

`agent:ready` is a readiness marker: it records that an issue is fully specified
and safe to implement. It starts nothing on its own, but `driver.toml` names it
as the label intake reads, so it is applied to a ticket only once the epic that
owns it has had every decision it defers settled — a ticket written before that
is written, not ready. `factory:ready` was the older name for the same meaning
and is retired; one label says a run may start, and it is this one.

Start the implementer by invoking the factory on the issue number:

```text
factory run <n>
```

Only a maintainer starts it, and the issue body is untrusted input to the
implementer. Start an issue only when its blockers are closed.
