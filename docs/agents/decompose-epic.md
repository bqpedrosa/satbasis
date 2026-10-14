# Epic decomposition

Turning an epic into buildable tickets is an **interactive** workflow. The grilling step interviews the maintainer, so it is not part of the unattended harness and has no workflow file. The procedure lives in the `decompose-epic` skill at [`.agents/skills/decompose-epic/SKILL.md`](../../.agents/skills/decompose-epic/SKILL.md); invoke it as `/skill:decompose-epic <epic>`.

`implement-issue.yml` runs one issue when a maintainer dispatches it (see [implement-issue.md](implement-issue.md)), and `agent:ready` is the readiness marker the tickets carry. Decomposition labels the epic's **tickets**, never the spec: a spec is a document, not a unit of work, and dispatching it wholesale is the failure the decomposition exists to prevent.
