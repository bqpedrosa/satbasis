# Architecture Decision Records

Short, dated records of decisions and why they were made. An accepted record's
non-decisional correction is made in place with a `Corrected:` line naming the
issue and the commit, and a change to what a record decides is a new record
naming the one it supersedes in a `Supersedes:` header. The current
specification stays in `docs/design/`, not here.

A record's §Consequences must name evidence a reader can open: a path in the
tree, a test, or a command a fresh checkout carries. What exists only while a
run lives — a `.factory/runs/<id>/…` file, a chat — is not evidence, and an
issue points to where work lives without proving a claim. The rule binds this
log's records from here on, read off their `Date:` lines, so an earlier record
is before it rather than in breach; ADR-0047 is the one record whose cited
evidence no checkout holds, and #319 is where that sentence was superseded.

A record's number is allocated when its file is written, so a record that lands
on `master` while another branch is still in flight can take the number that
branch wrote, and the two then add a row at the same line of the index below.
The record that lands first keeps the number it wrote. A branch still in flight
renumbers its own record and its file to the next free number, read from
`origin/master`'s directory at the moment of the renumber
(`git ls-tree --name-only origin/master docs/design/adr/`) rather than from the
number it allocated earlier.

The renumber moves the bytes and changes no decision the record takes: the file
name, the `# ADR-nnnn:` heading and the index row agree on the new number, and
every clause, quotation and evidence bullet is the one that was written.
`factory.toml`'s `protectedPaths` lists `docs/design/adr/`, so the rename is
staged for a person again, and the approval is of the same record under its new
name — the reconciliation is that index row, not a review of a different
record.

| ADR | Decision |
| --- | --- |
| [0001](0001-strike-csv-tokenizer.md) | Tokenize exchange CSVs with papaparse behind one core wrapper |
| [0002](0002-strike-csv-is-the-ledger.md) | The Strike statement is the ledger of record; the API is enrichment |
| [0003](0003-deposits-are-reconciliation-records.md) | A Strike deposit is a reconciliation record, not a ledger event |
| [0004](0004-core-is-pure.md) | packages/core stays pure and dependency-thin |
| [0005](0005-ledger-event-is-a-discriminated-union.md) | LedgerEvent is a Zod discriminated union in packages/core |
| [0006](0006-schema-ownership.md) | Domain schemas live in core; transport schemas live in apps/api |
| [0007](0007-send-classification-deferred-to-pairing.md) | A Send's final classification is deferred to transfer pairing |
| [0008](0008-one-exchange-package.md) | One exchange package, not one per exchange |
| [0009](0009-field-list-before-core-schemas.md) | Consolidate the contract and field list before deriving core schemas |
| [0010](0010-drop-withdrawal-and-fee.md) | Drop `withdrawal` and `fee` from the ledger event taxonomy |
| [0011](0011-union-ships-all-five-variants.md) | The LedgerEvent union ships all five variants up front |
| [0012](0012-ledger-event-variant-fields.md) | LedgerEvent variant fields and sync metadata |
| [0013](0013-no-mock-drift-test.md) | No mock drift test |
| [0014](0014-event-identity-and-reimport-merge.md) | An external id identifies an event; a re-import merges by field ownership |
| [0015](0015-pairing-heuristic-deferred.md) | The transfer-pairing heuristic is deferred to #33 |
| [0016](0016-repository-port-shape.md) | The repository port carries events and deposits, in domain terms |
| [0017](0017-demo-data-and-the-mock-boundary.md) | Demo data lives in core fixtures; MSW mocks only surviving network boundaries |
| [0018](0018-ledger-port-cursor-query.md) | The ledger port gains a cursor query on `(occurredAt, id)` — supersedes ADR-0006, supersedes ADR-0016 |
| [0019](0019-append-only-schema-versions.md) | Dexie schema versions are append-only |
| [0020](0020-zksats-v1-backup-format.md) | The `.zksats` v1 backup format |
| [0021](0021-restore-replaces-local-state.md) | Restore replaces local state in one transaction |
| [0022](0022-an-inbound-strike-row-is-a-pending-self-transfer.md) | An inbound Strike row is a `selfTransferIn` left `pending` — supersedes ADR-0015 |
| [0023](0023-a-source-is-an-account.md) | A source is an account; a feed is an intake — supersedes ADR-0014 |
| [0024](0024-storage-durability-and-backup-staleness.md) | Storage durability and the backup-age warning |
| [0025](0025-the-chain-query-relay.md) | The chain-query relay — one port, three queries, and no client in the log |
| [0026](0026-chain-state-is-derived.md) | Chain state is derived, disposable and excluded from the backup — supersedes ADR-0019, supersedes ADR-0021 |
| [0027](0027-a-wallets-outputs-become-ledger-decisions.md) | A wallet's outputs become ledger decisions — supersedes ADR-0007, supersedes ADR-0015, supersedes ADR-0022 |
| [0028](0028-a-write-that-leaves-a-source-reports-its-own-refusal.md) | A write that leaves a source saved reports its own refusal — narrows ADR-0024 |
| [0029](0029-the-client-paces-the-walk.md) | The client paces the walk across relay windows — names ADR-0025 |
| [0030](0030-an-upstream-429-is-the-relays-own-rate-limit.md) | An upstream 429 is the relay's own rate limit, not a cap — answers ADR-0025 |
| [0031](0031-a-walk-that-has-not-proven-its-gap-offers-the-deeper-scan.md) | A walk that has not proven its gap offers the deeper scan |
| [0032](0032-a-statement-import-runs-each-wallets-receipt-pass.md) | A statement import runs each wallet's receipt pass — adds a trigger to ADR-0027, names ADR-0028 |
| [0033](0033-lots-are-read-from-the-event-log.md) | Lots are read from the event log |
| [0034](0034-a-stack-is-valued-from-the-log-in-minor-units.md) | A stack is valued from the log in exact floor minor units — narrows ADR-0027 |
| [0035](0035-a-coinbase-export-imports-with-a-recorded-fee-inclusive-basis.md) | A Coinbase export imports with a recorded, fee-inclusive basis — names ADR-0022 |
| [0036](0036-a-wallets-spend-is-one-ledger-outflow.md) | A wallet's spend is one ledger outflow — adds to ADR-0025, adds to ADR-0026, narrows ADR-0027, adds to ADR-0032 |
| [0037](0037-one-movement-may-be-many-events.md) | One movement may be many events — adds to ADR-0004, adds to ADR-0006, adds to ADR-0007, adds to ADR-0014, adds to ADR-0019, adds to ADR-0020, adds to ADR-0021, adds to ADR-0027, narrows ADR-0033, adds to ADR-0034, adds to ADR-0035, narrows ADR-0036 |
| [0038](0038-a-wallets-history-is-read-to-its-last-page.md) | A wallet's history is read to its last page — overtakes ADR-0025, adds to ADR-0026, adds to ADR-0029, adds to ADR-0031, adds to ADR-0035, adds to ADR-0036 |
| [0039](0039-a-history-page-is-paged-by-the-chain-route.md) | A history page is paged by the chain route, not a query parameter — overtakes ADR-0038 |
| [0040](0040-a-wallets-spend-reports-the-sats-that-left-it.md) | A wallet's spend reports the sats that left it — supersedes ADR-0036, adds to ADR-0004, adds to ADR-0007, adds to ADR-0014, adds to ADR-0019, adds to ADR-0020, adds to ADR-0021, adds to ADR-0026, adds to ADR-0027, adds to ADR-0033, adds to ADR-0037, adds to ADR-0038 |
| [0041](0041-the-breakdown-has-two-unknown-buckets.md) | The breakdown has two unknown buckets, and a pending outflow links to Activity — supersedes ADR-0023, supersedes ADR-0033 |
| [0042](0042-a-completed-search-marks-an-outflow-unpaired.md) | A completed search marks an outflow unpaired — supersedes ADR-0027, answers ADR-0032 |
| [0043](0043-a-recorded-zero-is-a-figure-not-an-absent-amount.md) | A recorded zero is a figure, not an absent amount — supersedes ADR-0012 |
| [0044](0044-a-sync-failure-warns-once-per-source-and-links-to-sources.md) | A sync failure warns once per source and links to Sources — supersedes ADR-0041 |
| [0045](0045-a-row-with-no-bitcoin-in-it-is-skipped-not-unreadable.md) | A row with no bitcoin in it is skipped, not unreadable — names ADR-0035 |
| [0046](0046-a-count-the-view-can-derive-is-not-stored.md) | A count the view can derive is not stored — names ADR-0035, supersedes ADR-0045 |
| [0047](0047-a-read-only-strike-key-may-be-kept-on-this-device.md) | A read-only Strike key may be kept on this device — names ADR-0019, names ADR-0023 |
| [0048](0048-the-cases-that-hold-adr-0047-are-named-by-path.md) | The cases that hold ADR-0047 are named by path — supersedes ADR-0047 |
| [0049](0049-an-account-is-one-wallet-source.md) | An account is one wallet source — supersedes ADR-0036 |
| [0050](0050-a-movements-remainder-is-unplaced-and-a-fee-is-read-once.md) | A movement's remainder is unplaced, and one transaction's fee is read once — supersedes ADR-0027, supersedes ADR-0033, supersedes ADR-0036, supersedes ADR-0037, supersedes ADR-0040, adds to ADR-0046 |
| [0051](0051-the-version-6-rewrite-reads-no-pairing-status.md) | The version-6 rewrite reads no pairing status — adds to ADR-0019, adds to ADR-0037, supersedes ADR-0040 |
| [0052](0052-a-spend-whose-net-figure-could-not-be-derived-is-counted.md) | A spend whose net figure could not be derived is counted — supersedes ADR-0040, supersedes ADR-0051, adds to ADR-0004, adds to ADR-0026, adds to ADR-0027, adds to ADR-0032, adds to ADR-0036, adds to ADR-0041, adds to ADR-0044, adds to ADR-0046, adds to ADR-0049 |
| [0053](0053-the-band-decides-a-floor-shaped-pair-and-the-outflow-names-its-residue.md) | The band decides a floor-shaped pair, and the outflow names its residue — supersedes ADR-0040, answers ADR-0052, adds to ADR-0007, adds to ADR-0014, adds to ADR-0021, adds to ADR-0026, adds to ADR-0027, adds to ADR-0036, adds to ADR-0041, adds to ADR-0042, adds to ADR-0046, adds to ADR-0050 |
| [0054](0054-a-query-is-invalidated-when-the-store-it-reads-changed.md) | A query is invalidated when the store it reads changed |
| [0055](0055-five-evidence-clauses-are-corrected-by-supersession.md) | Five evidence clauses are corrected by supersession — names ADR-0047, names ADR-0054 |
| [0056](0056-the-sources-md-headings-enumeration-in-adr-0055-is-replaced.md) | The sources.md headings enumeration in ADR-0055 is replaced — supersedes ADR-0055 |
| [0057](0057-a-deletion-removes-the-named-rows-and-a-producer-writes-them-back.md) | A deletion removes the named rows, and a producer writes them back — supersedes ADR-0023, supersedes ADR-0027, supersedes ADR-0036 |
| [0058](0058-a-rejected-request-is-not-a-payload.md) | A rejected request is not a payload — adds to ADR-0025 |
| [0059](0059-the-origin-runs-only-what-a-per-request-nonce-names.md) | The origin runs only what a per-request nonce names — answers ADR-0047, answers ADR-0048 |
| [0060](0060-a-refused-strike-key-write-undoes-the-account-it-created.md) | A refused Strike key write undoes the account it created — supersedes ADR-0047, supersedes ADR-0054 |
| [0061](0061-a-demo-seed-that-has-not-settled-in-four-seconds-says-so.md) | A demo seed that has not settled in four seconds says so |
| [0062](0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md) | A deleted entry leaves a tombstone the producers read — supersedes ADR-0027, supersedes ADR-0036, supersedes ADR-0057 |
| [0063](0063-two-evidence-clauses-are-corrected-by-supersession.md) | Two evidence clauses are corrected by supersession — supersedes ADR-0057, supersedes ADR-0059, names ADR-0062 |
| [0064](0064-the-trunk-guard-answers-the-clean-environment-question.md) | The trunk guard answers the clean-environment question and nothing else — supersedes agents ADR-0003 |
| [0065](0065-the-framing-form-and-response-headers-join-the-policy.md) | The framing, form and response headers join the policy — names ADR-0047, names ADR-0048, answers ADR-0059 |
| [0066](0066-the-hsts-and-trusted-types-pointer-is-corrected-by-supersession.md) | The HSTS and Trusted Types pointer is corrected by supersession — supersedes ADR-0059, names ADR-0065 |
| [0067](0067-the-theme-provider-forwards-next-themes-props-unchanged.md) | The theme provider forwards `next-themes`' props unchanged |
| [0068](0068-the-mutation-pr-item-in-adr-0064-is-withdrawn-by-supersession.md) | The `mutation-pr` item in ADR-0064 is withdrawn by supersession — names agents ADR-0003, names agents ADR-0015, supersedes ADR-0064 |
| [0069](0069-adr-0062s-restore-mapping-clause-is-corrected-by-supersession.md) | ADR-0062's restore-mapping clause is corrected by supersession — supersedes ADR-0062 |
| [0070](0070-adr-0057s-deleted-entry-limit-is-superseded-by-the-tombstone.md) | ADR-0057's deleted-entry limit is superseded by the tombstone — supersedes ADR-0057, names ADR-0062 |
| [0071](0071-adr-0062s-nothing-reads-it-is-corrected-by-supersession.md) | ADR-0062's "nothing reads it" is corrected by supersession — supersedes ADR-0062, names ADR-0063 |
| [0072](0072-adr-0066s-item-count-is-corrected-by-supersession.md) | ADR-0066's item count is corrected by supersession — names ADR-0059, names ADR-0065, supersedes ADR-0066 |
| [0073](0073-adr-0066s-numstat-evidence-clause-is-corrected-by-supersession.md) | ADR-0066's numstat evidence clause is corrected by supersession — supersedes ADR-0066 |
| [0074](0074-a-mock-worker-that-has-not-started-in-four-seconds-says-so.md) | A mock worker that has not started in four seconds says so — answers ADR-0061 |
| [0075](0075-a-statement-record-is-carried-not-derived.md) | A statement record is carried, not derived — names ADR-0023 |
| [0076](0076-a-document-publishes-its-boot-state-and-a-browser-test-settles-on-it.md) | A document publishes its boot state and a browser test settles on it — answers ADR-0017, carries ADR-0061, carries ADR-0074 |
| [0077](0077-a-wallet-output-with-no-ledger-event-is-reported.md) | A wallet output with no ledger event is reported |
| [0078](0078-a-refused-address-leaves-the-walks-rows-committed.md) | A refused address leaves the walk's rows committed — supersedes ADR-0029, extends ADR-0031, supersedes ADR-0038, supersedes ADR-0042 |
| [0079](0079-a-wallets-history-is-walked-and-paced-by-the-relay.md) | A wallet's history is walked and paced by the relay — adds to ADR-0018, overtakes ADR-0025, adds to ADR-0026, names ADR-0029, overtakes ADR-0030, adds to ADR-0031, overtakes ADR-0038, overtakes ADR-0039 |
| [0080](0080-adr-0021s-restore-clause-is-corrected-by-supersession.md) | ADR-0021's restore clause is corrected by supersession — supersedes ADR-0021, names ADR-0026 |
| [0081](0081-adr-0072s-two-pointers-are-corrected-by-supersession.md) | ADR-0072's two pointers are corrected by supersession — names ADR-0059, names ADR-0065, names ADR-0066, supersedes ADR-0072 |
| [0082](0082-adr-0078s-quotation-and-predicate-are-corrected-by-supersession.md) | ADR-0078's quotation, its §2 closing paragraph and its predicate are corrected by supersession — supersedes ADR-0078 |
| [0083](0083-adr-0076s-five-red-notes-is-superseded-by-the-eight.md) | ADR-0076's "five red notes" is superseded by the eight — supersedes ADR-0076 |
| [0084](0084-a-wallets-range-extends-by-a-batch-and-a-sync-costs-its-usage.md) | A wallet's range extends by a batch, and a sync costs its usage — names ADR-0029, supersedes ADR-0031, names ADR-0036, names ADR-0042, supersedes ADR-0078 |
| [0085](0085-a-strike-account-is-reconciled-from-the-browser.md) | A Strike account is reconciled from the browser — answers ADR-0003, answers ADR-0047, answers ADR-0059, answers ADR-0065, answers ADR-0077 |
| [0086](0086-adr-0080s-store-count-is-corrected-by-supersession.md) | ADR-0080's store count is corrected by supersession — supersedes ADR-0080, names ADR-0084, names ADR-0085 |
| [0087](0087-a-single-currency-log-is-valued-in-its-own-currency.md) | A single-currency log is valued in its own currency — answers ADR-0034 |
| [0088](0088-realised-pnl-is-read-from-the-lots-a-disposal-drew.md) | Realised P&L is read from the lots a disposal drew — answers ADR-0033, answers ADR-0036 |
| [0089](0089-a-dismissed-transfer-is-a-persons-claim.md) | A dismissed transfer is a person's claim — names ADR-0007, supersedes ADR-0022, supersedes ADR-0027, supersedes ADR-0033, supersedes ADR-0037, supersedes ADR-0041, supersedes ADR-0042, names ADR-0053 |
| [0090](0090-an-unpaired-verdict-waits-out-an-unclaimed-receipt.md) | An unpaired verdict waits out an unclaimed receipt — supersedes ADR-0042, names ADR-0053 |
| [0091](0091-a-declared-disposal-consumes-the-outflows-lots.md) | A declared disposal consumes the outflow's lots |
| [0092](0092-the-pairing-bands-are-chosen-not-measured.md) | The pairing bands are chosen, not measured — names ADR-0010, supersedes ADR-0015, names ADR-0027, names ADR-0042, names ADR-0050, names ADR-0053, names ADR-0089, answers ADR-0090 |
| [0093](0093-a-stored-estimated-basis-is-not-re-decidable.md) | A stored estimated basis is not re-decidable — answers ADR-0027, answers ADR-0034, names ADR-0042, names ADR-0077, names ADR-0090, names ADR-0091 |
| [0094](0094-the-relay-s-rate-limit-buckets-are-bounded.md) | The relay's rate-limit buckets are bounded — adds to ADR-0025 |
| [0095](0095-adr-0081s-three-readings-of-the-answers-block-are-corrected-by-supersession.md) | ADR-0081's three readings of the `Answers:` block are corrected by supersession — names ADR-0059, supersedes ADR-0065, names ADR-0066, supersedes ADR-0081 |
| [0096](0096-adr-0031s-summary-bullet-is-superseded-by-the-boundary-state.md) | ADR-0031's summary bullet is superseded by the boundary state — supersedes ADR-0031, names ADR-0084 |
| [0097](0097-a-no-proceeds-row-shows-its-cost-and-an-asserted-receipt-withholds.md) | A no-proceeds row shows its cost, and an asserted receipt withholds the verdict — names ADR-0053, supersedes ADR-0088, names ADR-0090, supersedes ADR-0093 |
| [0098](0098-the-pairing-band-widths-are-confirmed-by-measurement.md) | The pairing band widths are confirmed by measurement — supersedes ADR-0092 |
| [0099](0099-the-outflow-a-stored-estimated-basis-holds-is-its-own-warning.md) | The outflow a stored estimated basis holds is its own warning — names ADR-0041, names ADR-0044, names ADR-0091, answers ADR-0093, answers ADR-0097 |
| [0100](0100-a-deleted-ledger-entry-can-be-undone-in-the-same-session.md) | A deleted ledger entry can be undone in the same session — supersedes ADR-0057, supersedes ADR-0062 |
| [0101](0101-wallet-found-totals-count-only-unspent-outputs.md) | Wallet found totals count only unspent outputs — supersedes ADR-0036, supersedes ADR-0062, names ADR-0077 |
| [0102](0102-basis-less-lots-are-attributed-to-their-source.md) | Basis-less lots are attributed to their source — supersedes ADR-0041 |
| [0103](0103-a-delete-all-ends-the-undo-window.md) | A delete-all ends the undo window — supersedes ADR-0100 |
| [0104](0104-adr-0100s-mutation-seam-bullet-is-corrected-by-supersession.md) | ADR-0100's mutation-seam bullet is corrected by supersession — supersedes ADR-0100, names ADR-0103 |
| [0105](0105-adr-0083s-eight-evidence-notes-are-superseded-by-fourteen.md) | ADR-0083's "eight evidence notes" is superseded by fourteen — names ADR-0076, supersedes ADR-0083 |
| [0106](0106-per-source-breakdown-rows-are-valued-in-their-own-currency.md) | Per-source breakdown rows are valued in their own currency — names ADR-0034, supersedes ADR-0041, supersedes ADR-0087, names ADR-0088, names ADR-0097, supersedes ADR-0102 |
| [0107](0107-home-is-valued-in-the-display-currency.md) | Home is valued in the display currency — names ADR-0014, names ADR-0027, supersedes ADR-0034, names ADR-0046, names ADR-0080, supersedes ADR-0087, supersedes ADR-0088, supersedes ADR-0097, supersedes ADR-0106 |
| [0108](0108-activity-pages-by-offset-under-the-url.md) | Activity pages by offset, under the URL — supersedes ADR-0018, names ADR-0079 |
| [0109](0109-statement-lag-is-assumed-and-labelled.md) | Statement lag is assumed and labelled — answers/adds to ADR-0002, answers/adds to ADR-0033, answers/adds to ADR-0034, answers/adds to ADR-0085 |
| [0110](0110-a-breakdown-row-shows-the-observed-figure-beside-the-derived.md) | A breakdown row shows the observed figure beside the derived — names ADR-0043, names ADR-0046, answers/adds to ADR-0085, answers/adds to ADR-0107, answers/adds to ADR-0109 |
| [0111](0111-statement-lag-corrections-are-plural-and-source-agnostic.md) | Statement-lag corrections are plural and source-agnostic — answers/adds to ADR-0109 |
| [0112](0112-count-an-unexplained-exchange-difference-at-the-observed-figure.md) | Count an unexplained exchange difference at the observed figure — names ADR-0002, names ADR-0033, names ADR-0034, names ADR-0085, names ADR-0107, answers/adds to ADR-0109, answers/adds to ADR-0110, names ADR-0111 |
| [0113](0113-an-unpaired-outflow-reopens-for-an-amount-matching-receipt.md) | An unpaired outflow reopens for an amount-matching receipt — supersedes ADR-0042, supersedes ADR-0053, names ADR-0089, supersedes ADR-0090, names ADR-0091, names ADR-0092, names ADR-0093, names ADR-0097, names ADR-0098 |
| [0114](0114-the-statement-lag-fee-allowance-is-confirmed-by-measurement.md) | The statement-lag fee allowance is confirmed by measurement — supersedes ADR-0109 |
| [0115](0115-disposals-draw-only-from-their-own-source.md) | Disposals and unpaired outflows draw only from their own source — supersedes ADR-0033, names ADR-0050, supersedes ADR-0088 |
| [0116](0116-a-stale-statement-lag-check-warns-and-the-total-reads-counted-holdings-at-the-head-rate.md) | A stale statement-lag check warns and the total reads counted holdings at the head rate — names ADR-0034, names ADR-0109, answers/adds to ADR-0112 |
| [0117](0117-chart-animation-is-held-off-while-a-chart-resizes.md) | Chart animation is held off while a chart resizes |
| [0118](0118-a-resized-chart-stays-static-until-the-next-data-change.md) | A resized chart stays static until the next data change, and its wrapper freezes during the burst — answers/adds to ADR-0117 |
| [0119](0119-desktop-sidebar-stays-expanded-and-chart-animation-restores-at-settle.md) | The desktop sidebar stays expanded, and chart animation restores at settle — answers/adds to ADR-0117, names ADR-0118 |
| [0120](0120-adr-0038s-wallet-row-section-is-superseded-by-the-wallet-panel.md) | ADR-0038's wallet-row section is superseded by the wallet panel — supersedes ADR-0038, names ADR-0101 |
| [0121](0121-adr-0108s-footer-and-evidence-clauses-are-corrected-by-supersession.md) | ADR-0108's footer and evidence clauses are corrected by supersession — supersedes ADR-0108 |
| [0122](0122-an-unexplained-statement-lag-exclusion-is-anchored-at-the-drawn-lots-acquisition-time.md) | An unexplained statement-lag exclusion is anchored at the drawn lots' acquisition time — answers/adds to ADR-0112, answers/adds to ADR-0116 |
| [0123](0123-same-origin-relay-and-static-deployment-copy.md) | The relay is same-origin `/api` and the Deployment card is static copy — supersedes ADR-0059, supersedes ADR-0085 |
| [0124](0124-one-image-one-port-and-one-trusted-proxy-hop.md) | One image, one published port and one trusted proxy hop |
| [0125](0125-the-image-is-published-on-every-master-push.md) | The image is published on every master push — names ADR-0064 |
| [0126](0126-the-container-build-is-credential-free-and-gated-before-landing.md) | The container build is credential-free and gated before landing — names ADR-0124, names ADR-0125 |
| [0127](0127-the-delivery-runs-every-check-a-push-to-master-can-fail.md) | The delivery runs every check a push to master can fail — names ADR-0064, names dark-factory ADR-0074, names dark-factory ADR-0217, names ADR-0125, names ADR-0126 |
| [0128](0128-deleted-entries-capture-provenance-and-render-read-only-in-settings.md) | Deleted entries capture provenance and render read-only in Settings — supersedes ADR-0062, supersedes ADR-0100 |
| [0129](0129-a-landed-restore-ends-the-undo-window.md) | A landed restore ends the undo window — supersedes ADR-0100, supersedes ADR-0103 |
| [0130](0130-the-image-is-published-by-manual-dispatch-on-master.md) | The image is published by manual dispatch on master — supersedes ADR-0125 |
| [0131](0131-transaction-hash-is-the-primary-pairing-key.md) | Transaction hash is the primary pairing key — supersedes ADR-0027, supersedes ADR-0092, names ADR-0098, names ADR-0113 |
| [0132](0132-automatic-pairing-of-pending-transfers-by-transaction-hash.md) | Automatic pairing of pending transfers by transaction hash — supersedes ADR-0036, names ADR-0027, names ADR-0032, names ADR-0037, names ADR-0050, names ADR-0042, names ADR-0089, names ADR-0091, names ADR-0113, names ADR-0131 |
| [0133](0133-the-statement-lag-cap-is-24-and-only-a-ledger-mismatch-makes-a-record-dormant.md) | The statement-lag cap is 24 and only a ledger mismatch makes a record dormant — supersedes ADR-0109, supersedes ADR-0111, supersedes ADR-0112, supersedes ADR-0114, supersedes ADR-0116, supersedes ADR-0122, names ADR-0085 |
| [0134](0134-heuristic-unreconciled-statement-lag-warning.md) | A heuristic unreconciled-statement-lag warning is speculative and non-correcting — names ADR-0109, names ADR-0116, names ADR-0133 |
| [0135](0135-a-pending-transfer-double-count-warning-is-retained-beside-the-pending-outflow-warning.md) | A pending-transfer double-count warning is retained beside the pending-outflow warning — names ADR-0022, names ADR-0033, names ADR-0037, names ADR-0041, names ADR-0046, names ADR-0099, names ADR-0113, names ADR-0132, names ADR-0134 |
| [0136](0136-a-statement-lag-candidate-carries-its-exchange-lot-basis.md) | A statement-lag candidate carries its exchange-lot basis — supersedes ADR-0034, supersedes ADR-0107, names ADR-0109, names ADR-0111, names ADR-0112, names ADR-0116, names ADR-0122, names ADR-0133, names ADR-0134 |
| [0137](0137-the-auto-refresh-hook-reads-the-statement-set-to-detect-a-retry-trigger.md) | The auto-refresh hook reads the statement set to detect a retry trigger — supersedes ADR-0133, names ADR-0116, names ADR-0109, names ADR-0085, names ADR-0075, names ADR-0047 |
| [0138](0138-the-backup-export-is-named-satbasis-and-legacy-zksats-still-restores.md) | The backup export is named satbasis and legacy .zksats still restores — supersedes ADR-0020 |
| [0139](0139-deleted-entries-render-inside-the-collapsed-advanced-disclosure.md) | Deleted entries render inside the collapsed Advanced disclosure — supersedes ADR-0128 |
| [0140](0140-the-settings-trust-copy-citations-are-corrected-by-supersession.md) | The Settings trust-copy citations are corrected by supersession — supersedes ADR-0055, supersedes ADR-0047, supersedes ADR-0056, supersedes ADR-0138 |
| [0141](0141-backup-headers-cap-kdf-iterations-and-pin-salt-iv-lengths.md) | Backup headers cap KDF iterations at 2,000,000 and pin salt and IV lengths — supersedes ADR-0020 |
| [0142](0142-the-relay-guards-price-and-fx-and-refuses-redirects.md) | The relay guards price and FX, and refuses upstream redirects — adds to ADR-0025 |
| [0143](0143-the-backup-carries-the-wallet-script-type.md) | The backup carries the wallet's script type at format version 6 — adds to ADR-0020, names ADR-0062, names ADR-0026, names ADR-0128 |
| [0144](0144-the-backup-carries-a-taproot-script-type-at-format-version-7.md) | The backup carries a taproot script type at format version 7 — adds to ADR-0143, names ADR-0020, names ADR-0062, names ADR-0026 |
