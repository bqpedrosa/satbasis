# ADR-0072: ADR-0066's item count is corrected by supersession

- Status: Accepted
- Date: 2026-11-24
- Issues: #448
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0066 (the record whose
  counting phrase this one supersedes), ADR-0059 (the clause ADR-0066 quotes and
  counts), ADR-0065 (the record that carries five of its items), ADR-0056 (the
  shape: supersede a counting clause, never edit the record) and `#459` (the home
  the sixth and seventh items have)
- Supersedes: one counting phrase of ADR-0066. Nothing in ADR-0066 is edited, and
  no rule it states moves.

  1. ADR-0066 §Supersedes, item 1
     (`docs/design/adr/0066-the-hsts-and-trusted-types-pointer-is-corrected-by-supersession.md:26-33`):

     > ADR-0065's header records the split the pointer gets wrong …: it carries
     > five of the six items that clause counts — `frame-ancestors`,
     > `form-action`, `X-Content-Type-Options`, `Referrer-Policy` and
     > `Permissions-Policy` — and leaves `Strict-Transport-Security` to the
     > ticket's own out-of-scope, while Trusted Types is declined as real later
     > work …

     "five of the six items that clause counts" is displaced by §Decision's
     "The clause counts seven". The split ADR-0066 states — five carried by
     ADR-0065, `Strict-Transport-Security` the ticket's own out-of-scope, Trusted
     Types handed to `#459` — is right and stands; only the total it divides is
     wrong.

## Context

ADR-0066 quotes ADR-0059's declined-items clause and then counts it: "it carries
five of the six items that clause counts". The clause it quotes carries seven.
`sed -n '159,165p' docs/design/adr/0059-*.md` prints:

> **`frame-ancestors`, `form-action`, `Trusted Types`
> (`require-trusted-types-for 'script'`) and the response headers this change does
> not add (`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy`,
> `Strict-Transport-Security`).**

Read as a list, that is `frame-ancestors`, `form-action`, `Trusted Types`,
`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy` and
`Strict-Transport-Security` — seven. ADR-0065's header
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`)
names the five it carries: `frame-ancestors`, `form-action`,
`X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`. ADR-0066
itself names the remaining two: `Strict-Transport-Security` (:31-32) and Trusted
Types (:32-33). Five plus two is seven, and the count is the only part of the
sentence the tree does not show.

The log is append-only (`docs/design/adr/README.md`), so the correction is a
record that quotes the phrase rather than an edit of ADR-0066 — the shape
ADR-0056 set for a counting clause.

## Decision

### The clause counts seven

ADR-0059's declined list has seven items: `frame-ancestors`, `form-action`,
`Trusted Types`, `Referrer-Policy`, `X-Content-Type-Options`,
`Permissions-Policy` and `Strict-Transport-Security`. ADR-0065 carries five of
them; `Strict-Transport-Security` is the ticket's own out-of-scope; `Trusted
Types` is declined as later work and its home is `#459`. ADR-0066's §Decision and
its two subsections already say each of those things correctly, and this record
changes none of them: only "six" becomes "seven".

Nothing else in ADR-0066 moves. The pointer it corrects, the two homes it gives,
and its statement that ADR-0059's bytes stand are unchanged.

## Consequences

- **The superseded phrase and the list it counts are printed from a fresh
  checkout.** `sed -n '26,33p'
  docs/design/adr/0066-the-hsts-and-trusted-types-pointer-is-corrected-by-supersession.md`
  prints the counting phrase, and `sed -n '159,165p'
  docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md`
  prints the seven items it counts, so a reader checks both without opening a
  run.
- **The corrected total is held by two headers and `rg`.** The five ADR-0065
  carries are named in its own header
  (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`),
  and the two ADR-0066 gives their own homes are named at `:31-33`;
  `rg -n 'Strict-Transport-Security|Trusted Types' docs/design/adr/0065-*.md
  docs/design/adr/0066-*.md` prints both sites.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0066-the-hsts-and-trusted-types-pointer-is-corrected-by-supersession.md`
  prints the commit that wrote ADR-0066, not this change's commit, and `git show
  --stat HEAD -- docs/design/adr/0066-*.md` names no file: this change adds a
  record and an index row and edits neither ADR-0066 nor any other accepted
  record.
- **The index row is where a reader following ADR-0066's count lands.**
  `rg -n '0072' docs/design/adr/README.md` prints it, and it names
  `Strict-Transport-Security`, `Trusted Types` and "seven", which are the words
  the superseded phrase is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0059, ADR-0065 or ADR-0066, or renumbering the index.** The log
  is append-only; the correction is this record.
- **Re-opening what each item's home is.** ADR-0065 and ADR-0066 state those, and
  `#459` carries the Trusted Types work; this record restates nothing of either.
- **Carrying `Strict-Transport-Security` or Trusted Types here.** Both remain
  declined exactly as ADR-0065 and ADR-0066 record.
