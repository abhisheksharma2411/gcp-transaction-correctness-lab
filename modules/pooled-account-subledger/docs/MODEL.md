# What this model is, and every way it is not Google Cloud or a real programme

This module is a TypeScript model of a daily reconciliation for a pooled
(for-benefit-of) account programme at two partner banks. It runs in one
process, on one machine, with no network. Nothing here has been deployed.

## The data is synthetic, and small

- Six owners, two banks, five business days, twelve clean events, nine plants.
  Real programmes have many more owners and records; nothing here says how the
  approach behaves at that size.
- Every plant was designed by the same person who wrote the reconciler. The
  plants test the classes of break the article discusses; they say nothing
  about how often each class happens in real programmes.
- The plants are run one at a time (the control matrix) and all together (the
  main report). They never interact in ways the author did not foresee,
  because the author chose them.
- Bank names, owner ids and references are invented. No real bank's statement
  format is modelled. A real statement arrives as a file in a bank's format
  (this module does not parse any) and often reports references in truncated or
  changed form; here every bank line carries the exact reference the ledger
  expects.

## The reconciler is simpler than a real one

- **Matching is exact on (bank, reference, amount).** Real matching needs
  fuzzy rules, partial amounts and many-to-one grouping. Article 19's module
  deals with those for provider settlement; none of it is repeated here.
- **One business calendar, no holidays, no cut-off times, no time zones.**
  "Close of business" is the end of a calendar entry.
- **The in-transit limit is one number (2 business days) for every kind of
  item.** Real ACH, wire and card flows settle on different schedules.
- **A move between banks is assumed to be a wire with the same reference on
  both statements.** Real moves may be batched, netted, or done through an
  intermediate account.
- **Fees and interest are never allocated in the model.** A real programme
  needs allocation rules (who earns interest, who pays a fee), and those rules
  are contractual and outside this module.
- **Every owner holds one ownership category.** The FDIC proposal's records
  include an ownership category; this model carries the field and uses one
  value.
- **Breaks have no workflow.** No assignment, no ageing of breaks, no write-off.
  Article 19's exception lifecycle is the reference for that.
- **A missing statement file is read as a closing balance of zero.** The day
  is not silent: the whole balance comes back as one `UNEXPLAINED_RESIDUAL`
  (bank B on 2026-03-04 shows -3,250.00 when its file is removed). But a
  missing input is reported as if it were missing money. A real run should
  refuse to reconcile a bank-day with no statement and raise a separate
  missing-input alert instead.
- **The "bank view" is a list in memory**, not a BigQuery linked dataset, not a
  file in the proposal's format, and not access-controlled by anything but a
  function argument.

## Google Cloud behaviour the model does not exercise

- **Spanner.** No transaction, no lock, no retry, no commit timestamp. The model
  assumes the two legs of a move are written atomically; it does not show it.
  The exact-staleness read at close of business is modelled as "every posting
  with day <= d", which ignores postings committed late for an earlier
  business day.
- **BigQuery.** No scheduled query runs. `docs/daily-reconciliation.sql` is an
  unrun sketch. No federated query, no Data Boost, no row-level security, no
  BigQuery sharing listing. Cost, latency and quota behaviour are not measured.
- **Cloud Storage.** No bucket, no retention policy, no Bucket Lock. Statement
  files are arrays in memory.
- **Cloud Audit Logs and IAM.** Not modelled at all.
- **Concurrency.** None. Postings, statements and app records all exist before
  the reconciliation starts. Late-arriving records, partial files and two runs
  of the same day at once are absent.

## The tests prove less than they might seem to

- The full reconciler names all nine plants. That shows the reconciler handles
  the cases its author planted, not that it handles real data.
- The controls show that removing each mechanism loses specific plants. They do
  not show that the remaining mechanisms are sufficient.
- The oracle (`src/oracle.ts`) shares no arithmetic with the reconciler, but it
  shares the record types and the scenario builder. ADR-004 lists what is still
  shared.
- Every break cause is raised by at least one fixture (test R15). That check
  was added late: its first run found three causes (`BANK_ONLY_ITEM`,
  `LEDGER_ONLY_FOR_OWNER`, `OWNER_UNEXPLAINED`) that no test or plant had ever
  triggered. R14 now drives each one with a hand-built fixture, which shows the
  code path works, not that real data reaches it.
- `inTransitLimitDays = 2` was chosen so that P3 clears before its age limit
  and P4 and P5 do not. Change it and the first-seen days change.

## No legal claim

Nothing in this module says what any regulation requires. The FDIC's 2024
recordkeeping proposal for custodial accounts is a proposal; as of 2026-11-30
it has not been made final. The module borrows two ideas from it (daily
reconciliation against per-owner records, and a bank's direct access to those
records) and implements neither in the form the proposal describes.
