# ADR-003: De-duplicate a daily job on the period it covers, not on its schedule time

## Context

Cloud Scheduler delivers at least once and sends an `X-CloudScheduler-ScheduleTime`
header that "remains constant across all retry attempts for the same scheduled
run". Its documentation recommends using that header, with the job name, as a
de-duplication key.

That key identifies a *scheduled run*. On the night clocks go back, a job set for
01:30 in a daylight-saving zone can have two scheduled runs at 01:30, one hour
apart, with two different headers (scenario `doubleFireNight`). The documentation
says such a job "might observe execution anomalies"; it does not say which.

## Options

1. **Header key** `(job, scheduleTime)`, as documented.
2. **Period key** `(job, period)`: the job computes which business period(s) are
   closed at its schedule time, and records each period once in a ledger.
3. **Schedule in UTC** and keep the handler as it is.

## Decision

Option 2, with option 3 as well. The handler processes every closed period in a
seven-day catch-up window that is not yet in its ledger.

## Why

The year simulation (`results/accrual-year.json`, Simulated result) runs all
three handlers under two models of what the scheduler does on a daylight-saving
night:

- the header key stops every retry, but on the worst model accrues 6 November
  twice and never accrues 13 March;
- a UTC schedule alone stops the daylight-saving damage, but a naive handler
  still accrues three days twice, once per retry;
- the period key gives every day exactly once under every schedule and both
  models, and catches up 13 March one day late on the worst model.

## What the alternative would have cost

The header key costs nothing to add and is the right defence against retries.
On its own it leaves the daylight-saving double run. The period key needs a
ledger with a conditional insert (the module's `Set`; Spanner or Firestore in
the design) and a definition of "period closed", which is business logic the
job did not need before.

## Consequences

A manual re-run must name its period explicitly. The documentation warns that a
manually triggered run's header "uses the next scheduled run's timestamp or might
be omitted", so a manual run de-duplicated by header can suppress the next
scheduled run. Keyed by period, a manual run of an already-processed period is a
no-op.
