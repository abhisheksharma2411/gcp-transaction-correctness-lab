# What this model is, and every way it differs from the real thing

This module runs on one machine with no cloud project. It models the date and
time logic of a money system and the behaviour of a daily scheduled job. It does
not run Cloud Scheduler, Workflows, Cloud Run, Spanner or BigQuery.

## Departures from Google Cloud

1. **Cloud Scheduler is two hand-written models, not the service.** The
   documentation says a job in a daylight-saving zone "might observe execution
   anomalies" and that delivery is at least once. It does not say what happens.
   `twice-and-skip` (a repeated time fires twice, a missing time never fires) is
   the worst reading; `once-and-shift` is the kindest. The real service may do
   either, neither, or something else. Every handler is judged under both, and
   the design's claim is only that it is correct under both.
2. **Retries are planted, not produced.** Three fires in the year get one
   duplicate request each. Real duplicates come from attempt deadlines and lost
   acknowledgements, at a rate this model does not know.
3. **The `X-CloudScheduler-ScheduleTime` header is the fire instant.** The real
   header is an RFC 3339 string with an offset; the model uses the instant it
   denotes. Manual runs, which the documentation says carry the next scheduled
   run's time or no header, are not modelled.
4. **The ledger is an in-memory `Set`.** In the design it is a Spanner (or
   Firestore) row inserted in a transaction. The model has no concurrency: two
   requests are never handled at the same time, so the race between two
   concurrent runs of the same period is not tested.
5. **Spanner commit timestamps are not modelled.** The article cites their
   documented properties (not unique across non-overlapping writes; a hotspot as
   the first key part); nothing here tests them.
6. **BigQuery is not run.** `localToInstant` follows BigQuery's documented rule
   for skipped and repeated civil times, and tests Z01-Z02 use BigQuery's own
   examples, but no query was executed. `docs/checks.sql` is an unrun sketch.
7. **Workflows is not run.** The article cites `time.format` and `sys.now`; the
   module has no workflow definition.
8. **No leap seconds.** Instants are Unix-style milliseconds, as in BigQuery
   `TIMESTAMP`. Google's NTP servers smear leap seconds; nothing here models a
   smeared or stepped clock.

## Departures from real calendars and zones

9. **Zone rules are today's rules applied to every year.** Checked against the
   host database by `make tz-crosscheck`: on Node v25.2.1 with tz database
   2026a, all 2,772 probes from 2008 to 2040 agree, and 78 of 672 probes from
   2000 to 2007 differ (New York, Los Angeles, Auckland). The module must not be
   used for dates before 2008, and a future rule change will not appear in it.
10. **Five zones only.** UTC, New York, Los Angeles, Stockholm, Auckland. No
    zone with a 30-minute shift, no zone that changed its standard offset.
11. **The holiday rules are checked against one published table** (Federal
    Reserve Financial Services, 2026-2030) and nothing else. Years outside that
    table, including 2021 in the Juneteenth scenario, are the rules' output, not
    a published calendar.
12. **The `federal-offices` policy is one observation, generalised.** In June
    2021 federal offices observed a Saturday holiday on the Friday before. The
    module applies that to every Saturday holiday. That is a modelling choice,
    not a statement of what any agency does in a given year.
13. **The bank in the Juneteenth scenario is synthetic.** Its choice to close on
    18 June 2021, its calendar versions and the instant it published the change
    are invented. The real facts used are the dates of the law and of the
    Federal Reserve statement.
14. **The 16:45 cut-off is synthetic.** It is not any rail's cut-off.

## Where the checker shares code with what it checks

- **Properties P3 and P5a** compare `businessDateOf` with `oracleBusinessDate`.
  The oracle walks days with `Date` and its own holiday set, but it calls the
  module's `toLocal` to turn an instant into local time. A bug in `toLocal`
  would be invisible to P3. `toLocal` is checked separately: against BigQuery's
  documented examples (Z01-Z02), against a brute-force inverse (Z07, which
  itself uses `toLocal`, so it checks `resolveLocal`, not `toLocal`), and
  against the host database (`make tz-crosscheck`, outside `verify`).
- **Property P4 and the year simulation** count effects with `auditPeriods`,
  which enumerates expected days with the module's `addDays` and `daysFromCivil`.
  Those are checked against `Date` for every day from 1900 to 2199 (D02), so a
  shared error there would already be red.
- **Properties P1 and P2** share nothing: the oracle uses `Date.setUTCFullYear`.
- **The analytic check of the uniform B1 curve** (`results/properties.json`,
  `analyticB1`) counts bad cases with `oracleIsRealDate`, not with the module's
  leap-year function.

## What the numbers mean

Every number in `results/` is a *Simulated result*. The detection rates of the
property suite depend on the generators written here: the date range, the share
of edge cases, the window lengths. A different generator gives different rates.
The claim that survives a change of generator is the shape: a uniform generator
over a wide range rarely draws 29 February or the one hour a year that a
daylight-saving change removes, and an edge-biased one draws them often.
