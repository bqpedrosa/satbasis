# ADR-0066: The HSTS and Trusted Types pointer is corrected by supersession

- Status: Accepted
- Date: 2026-11-22
- Issues: #430
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0059 (the two clauses this
  record supersedes), ADR-0063 (the corrective shape this record copies), ADR-0065
  (the record that answers ADR-0059's hand-off and declines both items this record
  is about), and `#459` (the home this record gives Trusted Types)
- Supersedes: two clauses of ADR-0059 that hand `Strict-Transport-Security` and
  `Trusted Types` to `#427`. Nothing in ADR-0059 or ADR-0065 is edited, and no
  rule either states moves.

  1. ADR-0059 §"The baseline tokens and headers this change declines"
     (`docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md:159-165`):

     > - **`frame-ancestors`, `form-action`, `Trusted Types`
     >   (`require-trusted-types-for 'script'`) and the response headers this change does
     >   not add (`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy`,
     >   `Strict-Transport-Security`).** #427 carries their values and criteria. Trusted
     >   Types additionally needs `next-themes`' theme bootstrap — written through
     >   React's `dangerouslySetInnerHTML`, a string sink Trusted Types blocks — to move
     >   first; it cannot land in this repository until that upstream write changes.

     `#427 carries their values and criteria` is displaced by §Decision. ADR-0065's
     header records the split the pointer gets wrong
     (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`):
     it carries five of the six items that clause counts — `frame-ancestors`,
     `form-action`, `X-Content-Type-Options`, `Referrer-Policy` and
     `Permissions-Policy` — and leaves `Strict-Transport-Security` to the ticket's
     own out-of-scope, while Trusted Types is declined as real later work
     (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:131-135`).
     So the pointer names a ticket whose own record carries neither of the two this
     record is about. HSTS's home is stated in the first subsection; Trusted
     Types' is `#459`, in the second. The clause's own account of the sink —
     `next-themes`' write through React's `dangerouslySetInnerHTML` — is accurate
     and stands.
  2. ADR-0059 §Non-goals
     (`docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md:228-229`):

     > - **`frame-ancestors`, `form-action`, `Trusted Types`, and the other security
     >   headers.** #427 carries them, with their criteria and their own out-of-scope.

     `#427 carries them, with their criteria and their own out-of-scope` is
     displaced by §Decision for the same reason: ADR-0065's §"What this record
     declines, and why" is where the ticket's record declines both
     (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:123-135`).

## Context

ADR-0059 shipped one header for every document response and handed the rest of
the house guidance's baseline to `#427`, naming two directives, Trusted Types and
four response headers in one clause and repeating the hand-off in its non-goals.
ADR-0065 answers that hand-off: it appends `frame-ancestors 'none'` and
`form-action 'self'` to the policy, ships `X-Content-Type-Options`,
`Referrer-Policy` and `Permissions-Policy`, and declines the two items this
record is about — `Strict-Transport-Security` as the TLS terminator's to set
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:123-127`)
and Trusted Types as real later work behind the `next-themes` string sink
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:131-135`).

ADR-0065 declares `Supersedes: none`
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:13`),
and its §Consequences says why
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:173-175`):
"ADR-0059 is answered, not edited. Its hand-off sentence and its non-goal are
quoted in this record's header; its bytes stand, and the index row in
`docs/design/adr/README.md` is what makes the answer followable." So ADR-0059's
two clauses are still the log's current statement while their pointer names
`#427`, the ticket ADR-0065's header is filed under
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:5`)
and whose record declines both. A reader who opens the clause to learn where HSTS
and Trusted Types live is sent to a document that does not carry them, which is
what `docs/design/adr/README.md`'s evidence rule and `CONTRIBUTING.md` §3.3's
"every acceptance criterion it states is met" do not allow. The log is
append-only, so the correction is a record that quotes the clauses and supersedes
them, as ADR-0055, ADR-0056 and ADR-0063 each did for an earlier record.

The finding names a second site outside this tree: a run's own pull-request
description. No checkout holds it and the evidence rule refuses such a path, so
this record repairs the site the tree carries and claims nothing about that one.

## Decision

### HSTS's decision belongs to whatever terminates TLS, and no issue here carries it

ADR-0065 §"What this record declines, and why"
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:123-126`)
already states the home: "Its value belongs to whatever terminates TLS, not to
the app: `includeSubDomains` over a host that also answers plain HTTP is
irreversible in every browser that has seen it, and setting it from the app pins
`http://localhost` in development." Its §Non-goals
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:179-180`)
records the same decision against the ticket's out-of-scope:

> - **`Strict-Transport-Security`.** Decided against above, and by the ticket's
>   §Out of scope.

The header's value is the operator's, at whatever terminates TLS, so an issue
filed here could only carry a header the app must not send: the value has no home
in this tracker, and none should be filed for it. The pointer is therefore
replaced by the home itself, not by another ticket number. This record decides
nothing about HSTS beyond what ADR-0065 already decided, and ADR-0065 is not
edited.

### Trusted Types' home is `#459`

ADR-0065's §Non-goals keeps Trusted Types deferred — "Deferred until the
`next-themes` theme write moves; the reason is the `dangerouslySetInnerHTML`
string sink, not this change's scope"
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:183-184`)
— and names no home. `#459` is that home: it is the ticket this record hands the
decision to, and it is a pointer to where the work lives rather than proof of
anything. An issue points to where work lives; it proves no claim in this record.

The sink is where ADR-0059's superseded clause and ADR-0065 both put it:
`next-themes` writes its theme bootstrap through React's
`dangerouslySetInnerHTML`. Neither record says what that write becomes, and this
record does not decide it; `#459` is where the work lives.

## Consequences

- **The superseded clauses are printed from a fresh checkout.** `sed -n
  '159,165p' docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md`
  prints the quotation at
  `docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md:159-165`,
  and `sed -n '228,229p'
  docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md`
  prints the one at
  `docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md:228-229`,
  so a reader checks both against the record's own bytes without opening a run.
- **No accepted record is edited.** `git diff --numstat --
  docs/design/adr/0059-*.md docs/design/adr/0065-*.md` prints nothing, the index
  gains one row, and no behaviour, store, schema version, route, copy or backup
  member changes: nothing here writes a row, so
  `docs/design/schema-versions.md` is untouched (ADR-0019).
- **The index row is where a reader following ADR-0059's clause lands.**
  `rg -n '0066' docs/design/adr/README.md` prints it, and it names
  `Strict-Transport-Security`, `Trusted Types` and `#427`, which are the words the
  superseded clause is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line, because the change judges no source under the package
  roots.
- **No case holds these sentences, stated so this record claims none does.** No
  test reads either ADR, and `pnpm lint` does not process Markdown, so both
  corrections are held by the commands and paths above and by a reader opening
  them.

## Non-goals

- **Editing ADR-0059 or ADR-0065, or renumbering the index.** The log is
  append-only; the correction is this record.
- **Repairing the finding's other site, a run's pull-request description.** No
  checkout holds it and the log's evidence rule refuses a run path; ADR-0059's own
  `'report-sample'` bullet is accurate and is not what the finding names.
- **Adopting `require-trusted-types-for 'script'` and moving the `next-themes`
  write off its string sink.** That is `#459`'s work.
- **Setting `Strict-Transport-Security` from the app, or filing an issue here
  carrying its value.** ADR-0065 declines the first
  (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:123-127`),
  and the second is the operator's, at whatever terminates TLS.
- **Re-deciding the two directives and three headers `#427` shipped, or ADR-0065's
  other declensions.** That record states them with their reasons, and neither the
  finding nor this ticket reaches them.
- **Correcting ADR-0059's `Reads:` parenthetical at
  `docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md:18`.**
  It describes the ticket's scope, carries no pointer to criteria `#427`
  declined, and the ticket's §Out of scope is "anything the observation does not
  name".
