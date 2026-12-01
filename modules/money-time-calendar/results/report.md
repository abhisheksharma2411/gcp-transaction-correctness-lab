# money-time-calendar: report

All numbers: **Simulated result**. Regenerate with `make report`.

## 1. Leap-day arithmetic

| input | add | correct | B1 add-one-to-year | B2 date-rollover |
|---|---|---|---|---|
| 2012-02-29 | +1 year | 2013-02-28 | 2013-02-29 (invalid) | 2013-03-01 |
| 2024-02-29 | +1 year | 2025-02-28 | 2025-02-29 (invalid) | 2025-03-01 |
| 2024-01-31 | +1 month | 2024-02-29 | 2024-02-29 | 2024-03-02 |
| 2096-02-29 | +4 years | 2100-02-28 | 2100-02-29 (invalid) | 2100-03-01 |
| 2023-03-31 | +6 months | 2023-09-30 | 2023-09-30 | 2023-10-01 |

## 2. Holiday rules against the published Federal Reserve Financial Services table (2026-2030)

- cells: 55; footnote marks agreeing with computed weekday: 55; dates reproduced by the rules: 55
- closed days generated: 50; closed days implied by the table: 50; identical: true

Days where a Saturday-to-Friday policy and the reserve-banks policy disagree, 2021-2030:

| holiday | falls on | closed under federal-offices | reserve banks |
|---|---|---|---|
| Juneteenth National Independence Day 2021 | 2021-06-19 | 2021-06-18 | open |
| Christmas Day 2021 | 2021-12-25 | 2021-12-24 | open |
| New Year's Day 2022 | 2022-01-01 | 2021-12-31 | open |
| Veterans Day 2023 | 2023-11-11 | 2023-11-10 | open |
| Independence Day 2026 | 2026-07-04 | 2026-07-03 | open |
| Juneteenth National Independence Day 2027 | 2027-06-19 | 2027-06-18 | open |
| Christmas Day 2027 | 2027-12-25 | 2027-12-24 | open |
| New Year's Day 2028 | 2028-01-01 | 2027-12-31 | open |
| Veterans Day 2028 | 2028-11-11 | 2028-11-10 | open |

## 3. Cut-off 16:45 New York (synthetic rail)

| id | instant (UTC) | local | business date | B4 fixed-offset cut-off |
|---|---|---|---|---|
| W1 | 2027-03-12T21:40:00Z | 2027-03-12 16:40 (UTC-05:00) | 2027-03-12 (before-cutoff) | 2027-03-12 |
| W2 | 2027-03-12T21:50:00Z | 2027-03-12 16:50 (UTC-05:00) | 2027-03-15 (after-cutoff) | 2027-03-15 |
| S1 | 2027-03-15T20:40:00Z | 2027-03-15 16:40 (UTC-04:00) | 2027-03-15 (before-cutoff) | 2027-03-15 |
| S2 | 2027-03-15T20:50:00Z | 2027-03-15 16:50 (UTC-04:00) | 2027-03-16 (after-cutoff) | 2027-03-15 **wrong** |
| S3 | 2027-03-15T21:40:00Z | 2027-03-15 17:40 (UTC-04:00) | 2027-03-16 (after-cutoff) | 2027-03-15 **wrong** |
| H1 | 2027-06-18T20:50:00Z | 2027-06-18 16:50 (UTC-04:00) | 2027-06-21 (after-cutoff) | 2027-06-18 **wrong** |

## 4. One year of daily accrual (2027, New York days)

The night the clocks go back, a 01:30 New York job (worst model):

- schedule-time header 2027-11-07T05:30:00Z = 2027-11-07 01:30 (UTC-04:00); naive handler accrues 2027-11-06
- schedule-time header 2027-11-07T06:30:00Z = 2027-11-07 01:30 (UTC-05:00); naive handler accrues 2027-11-06

| schedule | model | handler | requests | missing | twice | late |
|---|---|---|---:|---|---|---|
| 01:30 America/New_York | twice-and-skip | naive | 368 | - | 2027-02-10, 2027-06-30, 2027-10-28, 2027-11-06 | - |
| 01:30 America/New_York | twice-and-skip | header-dedupe | 368 | - | 2027-11-06 | - |
| 01:30 America/New_York | twice-and-skip | period-ledger | 368 | - | - | - |
| 01:30 America/New_York | once-and-shift | naive | 367 | - | 2027-02-10, 2027-06-30, 2027-10-28 | - |
| 01:30 America/New_York | once-and-shift | header-dedupe | 367 | - | - | - |
| 01:30 America/New_York | once-and-shift | period-ledger | 367 | - | - | - |
| 02:30 America/New_York | twice-and-skip | naive | 366 | 2027-03-13 | 2027-02-10, 2027-07-01, 2027-10-29 | - |
| 02:30 America/New_York | twice-and-skip | header-dedupe | 366 | 2027-03-13 | - | - |
| 02:30 America/New_York | twice-and-skip | period-ledger | 366 | - | - | 2027-03-13 |
| 02:30 America/New_York | once-and-shift | naive | 367 | - | 2027-02-10, 2027-06-30, 2027-10-28 | - |
| 02:30 America/New_York | once-and-shift | header-dedupe | 367 | - | - | - |
| 02:30 America/New_York | once-and-shift | period-ledger | 367 | - | - | - |
| 07:30 UTC | twice-and-skip | naive | 367 | - | 2027-02-10, 2027-06-30, 2027-10-28 | - |
| 07:30 UTC | twice-and-skip | header-dedupe | 367 | - | - | - |
| 07:30 UTC | twice-and-skip | period-ledger | 367 | - | - | - |
| 07:30 UTC | once-and-shift | naive | 367 | - | 2027-02-10, 2027-06-30, 2027-10-28 | - |
| 07:30 UTC | once-and-shift | header-dedupe | 367 | - | - | - |
| 07:30 UTC | once-and-shift | period-ledger | 367 | - | - | - |

Retries: fires at indices 40, 180, 300 each get one at-least-once duplicate with the same schedule-time header.

## 5. A holiday with one day's notice (synthetic bank, real dates)

- scheduled items decided 1-17 June 2021: 240; dated 18 June: 18; to re-plan: 18; already past: 0
- decisions after the new version (17 June 22:05Z to 18 June 21:55Z, every 30 min): 48
- stale service: flagged by version audit 48; gave a different date 46; correct service flagged 0

## 6. Property suite

Seed 20240229, 1000 cases per property.

| implementation | uniform: caught by | edge: caught by |
|---|---|---|
| correct | none | none |
| B1-add-one-to-year | none | P1 |
| B2-date-rollover | P2 | P1, P2 |
| B3-wall-clock-batch | P4 | P4 |
| B4-fixed-offset-cutoff | P3, P5a | P3, P5a |
| B5-stale-holiday-table | P5a, P5b | P5a, P5b |

Seeds (of 200) whose run found the bug within N cases:

| bug | property | generator | 10 | 30 | 100 | 300 | 1000 | 3000 | 10000 | median cases to first failure |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| B1-add-one-to-year | P1 | uniform | 0 | 2 | 7 | 31 | 84 | 159 | 199 | 1216 |
| B1-add-one-to-year | P1 | edge | 60 | 135 | 195 | 200 | 200 | 200 | 200 | 20 |
| B2-date-rollover | P2 | uniform | 28 | 63 | 147 | 195 | 200 | 200 | 200 | 56 |
| B2-date-rollover | P2 | edge | 116 | 184 | 200 | 200 | 200 | 200 | 200 | 8 |
| B3-wall-clock-batch | P4 | uniform | 2 | 4 | 13 | 25 | 89 | 159 | 200 | 1152 |
| B3-wall-clock-batch | P4 | edge | 179 | 200 | 200 | 200 | 200 | 200 | 200 | 4 |
| B4-fixed-offset-cutoff | P3 | uniform | 39 | 95 | 169 | 199 | 200 | 200 | 200 | 33 |
| B4-fixed-offset-cutoff | P3 | edge | 79 | 155 | 199 | 200 | 200 | 200 | 200 | 13 |
| B5-stale-holiday-table | P5a | uniform | 18 | 74 | 162 | 196 | 200 | 200 | 200 | 41 |
| B5-stale-holiday-table | P5a | edge | 183 | 200 | 200 | 200 | 200 | 200 | 200 | 3 |
| B5-stale-holiday-table | P5b | uniform | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 1 |
| B5-stale-holiday-table | P5b | edge | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 1 |

Generator check: in 10000 dates (seed 20240229), 29 February was drawn 5 times by the uniform generator and 407 times by the edge generator.

Independent check, B1 under uniform: exact per-case probability 0.0005042; expected share of seeds finding it: 10: 0.005, 30: 0.015, 100: 0.049, 300: 0.14, 1000: 0.396, 3000: 0.78, 10000: 0.994.
