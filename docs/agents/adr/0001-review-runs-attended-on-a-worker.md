# Review runs attended, on a worker

The review harness — two axes judged independently, an adversarial re-check, a machine-readable verdict — was built for a GitHub runner consuming untrusted pull-request input: no tools, no context files, `CONTRIBUTING.md` and the design context pasted into every prompt. Over the 30 days to 14 October it cost about 570 Actions minutes of some 1,980, rounded up per run the way GitHub bills, plus its tokens. It also gated nothing: the repository is private, so branch protection is unavailable, and the check never blocked a merge. We run the same harness on a worker instead, over your own checkout, with tools enabled so the reviewer verifies what it asserts rather than being handed a pre-baked context. The CI workflows keep their files and lose their `pull_request` triggers.

Reversing this is one trigger line. What is not cheap is what it changes: `CONTRIBUTING.md` §3.3 stops being a check that means something and becomes a step someone takes, and the attended review becomes the only path that produces a verdict.

## Considered options

- **Leave both CI workflows in place.** Keeps the gate mechanical, at the price of paying for a check that was never mechanical to begin with.
- **Keep the CI isolation posture locally.** The same tokens for a worse review: the reviewer cannot check any claim it makes.
- **Collapse to one session reviewing both axes.** Rejected — the axes are separate so that one cannot mask the other, which is the design's whole point.
- **Automate the eval on a schedule.** Rejected once Orca's automations turned out to create a worktree per run, so a diff-based precheck is always empty. The eval runs from the attended review instead, when a diff touches the reviewer's own files.

## Consequences

- Neither workflow has a `pull_request` trigger. The eval keeps its `workflow_dispatch` trigger and stays runnable on demand; the review workflow has no dispatch interface today and becomes inert, kept intact so restoring the trigger restores the pipeline. Giving it a dispatch interface would mean new inputs and rewriting six `github.event.pull_request.*` references, which is a separate decision.
- The `ai-review` label retires with the trigger. The `ai-review-verdict` sentinel and the workflow job names stay: they are interfaces.
- The prompt gains a posture section. The CI variant still declares no tools; the worker variant may read the repository.
- The reviewer's regression fixtures stay in the repository and are scored by the attended review, which is exact rather than polled.
- The remaining mechanical CI — lint, typecheck, unit, mutation, security, conventions, the oracle guard — is untouched. It is also the larger bill, and out of scope here.
