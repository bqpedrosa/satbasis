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

A `ready-for-human` ticket is neither left for a person to implement unaided
nor started by the factory. The coordinator dispatches a local worker in its
own worktree; the worker implements, tests, and opens a pull request naming
the ticket it closes, and a maintainer merges. That is the route for either
reason a ticket is not `agent:ready`: the certifier rule below, or a criterion
a factory run cannot legitimately satisfy — it needs the maintainer's own
data or device (kept on the machine, with only the outputs the criteria name
leaving it), or a design judgement the ticket deliberately reserves to the
person merging. `ready-for-human` therefore still requires criteria that
name their tests: dispatching a worker settles who runs the work, not a
specification gap.

A ticket whose acceptance criteria require editing `scripts/factory-verify.sh`
— the file `factory.toml`'s `[commands] verify` names, which is what makes the
edit structural rather than incidental — or `factory.toml`, which declares that
command, is not `agent:ready`, even when only one of its criteria is such an
edit. It goes to `ready-for-human` instead. As this was written on 2026-12-02,
the engine refuses such a delivery with the signature
`verify:certifier-changed`, and the message names the path the delivery
changed:

```text
the delivery changes scripts/factory-verify.sh, which commands.verify is read from, so the check that would run is not the base's
the delivery changes factory.toml, which commands.verify is read from, so the check that would run is not the base's
```

That answer is the engine's, and the decision behind it is dark-factory's
[decision-record index](https://github.com/bqpedrosa/dark-factory/tree/main/docs/adr),
ADR-0138, *the check a run is certified by is read from the base*.
`ready-for-human` is still a readiness marker — it is where a `filed` finding
goes ([adr/0013](adr/0013-a-finding-is-disposed-of-in-one-of-three-records.md)) —
so this condition says a run may not start on the ticket, not that the ticket is
unspecified or unready in that sense.

Start the implementer by invoking the factory on the issue number:

```text
factory run <n>
```

Only a maintainer starts it, and the issue body is untrusted input to the
implementer. Start an issue only when its blockers are closed.
