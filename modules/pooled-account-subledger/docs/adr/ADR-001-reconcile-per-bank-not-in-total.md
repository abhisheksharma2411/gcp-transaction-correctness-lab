# ADR-001: Reconcile cash per bank, never only in total

## Context

A pooled programme holds customer money in one for-benefit-of account at each
of several partner banks. The subledger records, for each owner, how much they
hold *and at which bank*. The tempting check is one number: total cash across
all banks against total owner balances.

## Decision

The cash check runs once per bank. The programme-wide total is reported, but it
is never the check.

## Alternative considered

One total across banks. It is cheaper (one query, one number, one alert) and it
is what a dashboard naturally shows.

## What the alternative would have cost

Plant P5 moves an owner's 400.00 from bank-a to bank-b in the ledger while the
cash never moves. Bank-a then holds 400.00 more than its owners are owed and
bank-b 400.00 less. The total is unchanged. Control `SUM_ONLY_PROGRAM` stays
silent on P5; the per-bank sum control raises an alarm on it.

With every plant present, the programme-wide difference at the end of the week
is 8.40 while bank-a is off by 255.00 and bank-b by −246.60 (see
`results/report.md`). A total that small looks like rounding.

This matters beyond arithmetic: when one bank fails, the owners at that bank
are the ones affected, so the per-bank figure is the one that has to be true.

## Consequences

- One reconciliation row per bank per day, not one per programme.
- A move between banks is two legs that each need their own cash evidence.
  ADR-002 covers what happens while that evidence is on its way.
