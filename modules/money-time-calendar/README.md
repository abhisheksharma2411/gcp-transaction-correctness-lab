# money-time-calendar

Companion lab for **Article 30 — Leap Days, Cut-Offs, and Holidays: Time Bugs in
Money Systems**.

Money systems run on three kinds of time at once: the instant something happened
(stored in UTC), the local business date it belongs to (decided by a time zone, a
cut-off and a holiday calendar), and the schedule of the jobs that close those
dates. This module models all three, with no clock: every function takes the
time it needs as a parameter.

It contains:

- civil-date arithmetic with a written policy for 29 February and month ends;
- five time zones as hand-written rules, with full answers for missing and
  repeated wall-clock times;
- versioned business calendars with a cut-off, and holiday rules checked against
  the Federal Reserve Financial Services 2026-2030 table;
- a daily job under two models of a scheduler on daylight-saving nights, with
  three handlers;
- a calendar-change impact report and a version audit (the Juneteenth 2021 case,
  with a synthetic bank);
- a seeded property suite, run against the correct code and five planted bugs.

```bash
npm install         # typescript and @types/node only, for the typecheck
make verify         # typecheck, no-clock gate, 55 tests, report, byte-identical re-run, 9 source mutations, secret scan
make report         # writes results/
make tz-crosscheck  # compares the zone rules with this host's time zone database (not part of verify)
```

No cloud project, no credentials, no network. Node 22.18 or later.

## What it shows (Simulated result)

**The planted bugs.**

| id | bug | caught by (edge generator, seed 20240229, 1,000 cases) |
|---|---|---|
| B1 | 29 Feb + 1 year built by adding one to the year field | P1 |
| B2 | months added with JavaScript `Date`, which rolls 31 Jan + 1 month into March | P1, P2 |
| B3 | a daily accrual on local wall-clock time, accruing "yesterday" per request | P4 |
| B4 | the cut-off stored as one UTC time all year | P3, P5a |
| B5 | the holiday calendar loaded once when the service started | P5a, P5b |

**Uniform random testing misses the rare days.** Of 200 seeds, each running 1,000
uniform cases, 84 found B1 and 89 found B3. With half the cases drawn near known
boundaries, all 200 found both. An exact count of the bad cases gives an
expected 39.6% for B1 under uniform generation at 1,000 cases; the seeds gave 42%.

**De-duplicating on the scheduler's header is not enough.** In one simulated year
of daily accrual in New York, a job scheduled at 01:30 local time gets two
different `X-CloudScheduler-ScheduleTime` headers on the night the clocks go
back, so header de-duplication accrues 6 November twice (on the worst model). A
ledger keyed by the day accrued gives every day exactly once under every
schedule and both models.

Full numbers: `results/report.md`.

## Layout

```
src/civil.ts        dates: day numbers, weekdays, addMonths/addYears with a month-end clamp
src/zones.ts        five zones as rules; toLocal, resolveLocal (unique/gap/overlap), localToInstant
src/calendar.ts     business days, cut-off, businessDateOf, lastClosedBusinessDate
src/holidays.ts     holiday rules and two observance policies
src/published.ts    the Federal Reserve Financial Services 2026-2030 table, transcribed
src/versioning.ts   calendar store, version diff, impact report, version audit
src/scheduler.ts    fire times under two scheduler models; naive, header-dedupe and period-ledger handlers; audit
src/impls.ts        the correct implementation and five planted bugs
src/properties.ts   generators (uniform, edge) and properties P1-P5b
src/oracle.ts       independent answers (JavaScript Date, own holiday walk, own version scan)
src/scenarios.ts    the fixed scenarios the report and tests share
src/prng.ts         seeded generator (mulberry32)
scripts/report.ts   writes results/
scripts/source-mutations.py   breaks the real source nine ways
scripts/tz-crosscheck.ts      zone rules against the host database
docs/MODEL.md       every way this departs from Google Cloud and from real calendars
docs/adr/           four decisions and what the alternatives would have cost
docs/SCHEMA.sql     unrun Spanner schema sketch
docs/checks.sql     unrun BigQuery check sketches
```

## Not legal advice

This is an engineering model. Holiday and cut-off rules belong to the rail, the
bank and the law; the module shows how to carry them as versioned data, not what
they are. Checked 2026-11-30.
