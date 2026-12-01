# pooled-account-subledger

Companion lab for **Article 25 — Whose Money Is in the Pooled Account?**

A fintech programme holds customer money in pooled for-benefit-of (FBO)
accounts at two partner banks. This module keeps a per-owner subledger and runs
a daily three-way reconciliation between:

1. each **bank's statement** (what the bank says it holds),
2. the platform's **subledger** (what each owner is owed, and at which bank),
3. the **programme manager's records** (what the customer's app shows).

It checks one invariant per bank and per day, *cash held = the sum of what the
owners at that bank are owed*, and explains every difference item by item.
Anything it cannot explain becomes a break of its own.

```bash
make verify    # typecheck, 72 tests, report, byte-identical re-run, 6 source mutations, secret scan
make report    # writes results/report.md and results/*.json
```

No cloud project, no credentials, no network. Node 22.18 or later. `npm install`
adds only `typescript` and `@types/node`, for the typecheck.

## What it shows (Simulated result)

Nine planted problems, each run on its own, under the full reconciler and under
controls that each remove one mechanism:

| variant | named of 9 | silent on |
|---|---:|---|
| full reconciler | 9 | P3 (money in transit: silence is right) |
| one total per bank (sum only) | 0 | P6, P9 |
| one total across both banks | 0 | P5, P6, P9 |
| no owner check | 7 | P3, P6, P9 |
| moves treated as book entries | 8 | P3 |
| no in-transit age limit | 7 | P3, P4, P5 |

P6 is the offsetting pair: a deposit posted to the wrong owner at the same
bank. The bank's cash and the subledger total agree every day, so a sum-only
check never sees it.

Full numbers: `results/report.md`. Every cell is asserted in
`tests/controls.test.ts` against damage declared before the run.

## Layout

```
src/types.ts        records, breaks, options
src/scenario.ts     the synthetic programme and the nine plants (expectations are literals)
src/reconcile.ts    cash check per bank, owner check per owner, ageing, residual
src/view.ts         the per-owner record one bank could read directly
src/oracle.ts       independent check of the synthetic world (BigInt, no shared code)
src/controls.ts     negative-control variants and the plant-by-variant matrix
scripts/report.ts   writes results/
docs/MODEL.md       every way this departs from Google Cloud and from a real programme
docs/adr/           four decisions and what the alternatives would have cost
docs/SCHEMA.sql     unrun Spanner schema sketch
docs/daily-reconciliation.sql   unrun BigQuery sketch
```

## Not legal advice

This is an engineering model. It does not describe what any regulation
requires. The FDIC's 2024 proposal on custodial-account recordkeeping is cited
in the article as a proposal; it was not final when this module was written
(checked 2026-11-30).
