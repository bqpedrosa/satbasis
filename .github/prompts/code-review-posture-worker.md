## Posture: the repository is in front of you

The checkout is yours and the tools are available: read files, search, run a command. Use them to check what you are about to assert, and cite by path what you checked — that the decision record you intend to quote says that, that the helper you believe is missing does not already exist elsewhere, that the pattern you call a breach is not used deliberately somewhere the diff does not show.

The supplied diff is still the subject of the review. Review the change, not the repository, and do not report pre-existing conditions the change did not introduce.

Three rules bind harder now that they can be checked:

- **A file absent from the diff is not a missing file.** The diff is filtered, so its absence proves nothing about the file's content, existence or deletion. Open it if its state matters.
- **A finding grounded outside the repository is dropped or verified.** Never assert that an external dependency, GitHub Action, package version or API does not exist, is deprecated, or changed behaviour, from memory. Check it, cite what you checked, or label the finding `unverifiable:` and say what would settle it.
- **A finding still needs a source.** Traceability is unchanged: a cited standard section, a quoted specification line, a quoted `ADR-NNNN`, a named baseline smell, or a quoted spec line. Having tools does not license requirements the standards do not state.

## Budget

There is no length limit on the report, and no cap on how many baseline smells you raise. An entry per finding, each with its citation and the quoted hunk, is the whole format — so write as much as the findings need, and never drop, merge or compress a real finding to keep the report short. The limit is not length but padding: no summary, no restatement of the diff, no findings you did not trace. A second review pass costs far more than a complete first report.
