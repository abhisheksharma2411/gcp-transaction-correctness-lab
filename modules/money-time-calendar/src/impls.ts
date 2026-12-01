// The correct implementation and five planted bugs, as interchangeable bundles.
//
// The property suite runs every bundle. The correct one must pass every
// property; each planted bug must be caught by the properties declared for it
// in tests/controls.test.ts, and by no others.
//
//   B1 add-one-to-year     29 February + 1 year built by incrementing the year field.
//                          The shape Microsoft describes in its 2012 Azure post-mortem.
//   B2 date-rollover       months added with JavaScript Date, which silently rolls
//                          31 January + 1 month into March.
//   B3 wall-clock-batch    a daily accrual scheduled on local wall-clock time, accruing
//                          "yesterday" once per request.
//   B4 fixed-offset-cutoff the cut-off stored as one UTC time all year.
//   B5 stale-holiday-table the calendar loaded once when the service started.

import { addMonths, addYears, daysFromCivil, type CivilDate } from "./civil.ts";
import { businessDateOf, isBusinessDay, nextBusinessDay, type BusinessDateAnswer, type CalendarVersion } from "./calendar.ts";
import type { HandlerKind } from "./scheduler.ts";
import { CalendarStore } from "./versioning.ts";
import { toLocal, MS_PER_DAY, MS_PER_MINUTE, type Instant } from "./zones.ts";

export type ImplName =
  | "correct"
  | "B1-add-one-to-year"
  | "B2-date-rollover"
  | "B3-wall-clock-batch"
  | "B4-fixed-offset-cutoff"
  | "B5-stale-holiday-table";

export const IMPL_NAMES: readonly ImplName[] = [
  "correct",
  "B1-add-one-to-year",
  "B2-date-rollover",
  "B3-wall-clock-batch",
  "B4-fixed-offset-cutoff",
  "B5-stale-holiday-table",
];

export interface Impl {
  readonly name: ImplName;
  addMonths(c: CivilDate, n: number): CivilDate;
  addYears(c: CivilDate, n: number): CivilDate;
  businessDateOf(cal: CalendarVersion, t: Instant): BusinessDateAnswer;
  /** Which calendar version the service uses for a decision at t. */
  calendarFor(store: CalendarStore, rail: string, t: Instant, serviceStartedAt: Instant): CalendarVersion;
  readonly handler: HandlerKind;
  /** The time zone the daily job's schedule is written in. */
  readonly scheduleIn: "bank-local" | "utc";
}

const CORRECT: Impl = {
  name: "correct",
  addMonths,
  addYears,
  businessDateOf,
  calendarFor: (store, rail, t) => store.inForce(rail, t),
  handler: "period-ledger",
  scheduleIn: "utc",
};

function rolloverAddMonths(c: CivilDate, n: number): CivilDate {
  const t = new Date(Date.UTC(2000, 0, 1));
  t.setUTCFullYear(c.y, c.m - 1 + n, c.d); // rolls 31 Feb into 3 March, silently
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

function fixedOffsetBusinessDate(cal: CalendarVersion, t: Instant): BusinessDateAnswer {
  // The cut-off was converted to UTC once, in winter, and stored as a UTC time of day.
  const cutoffUtcMinute = cal.cutoffMinute - cal.zone.standardOffsetMin;
  const local = toLocal(cal.zone, t);
  if (!isBusinessDay(cal, local.date)) {
    return { businessDate: nextBusinessDay(cal, local.date), reason: "closed-day", calendarVersion: cal.version };
  }
  const cutoff = daysFromCivil(local.date) * MS_PER_DAY + cutoffUtcMinute * MS_PER_MINUTE;
  if (t < cutoff) return { businessDate: local.date, reason: "before-cutoff", calendarVersion: cal.version };
  return { businessDate: nextBusinessDay(cal, local.date), reason: "after-cutoff", calendarVersion: cal.version };
}

export const IMPLS: Readonly<Record<ImplName, Impl>> = {
  correct: CORRECT,
  "B1-add-one-to-year": {
    ...CORRECT,
    name: "B1-add-one-to-year",
    addYears: (c, n) => ({ y: c.y + n, m: c.m, d: c.d }),
  },
  "B2-date-rollover": {
    ...CORRECT,
    name: "B2-date-rollover",
    addMonths: rolloverAddMonths,
    addYears: (c, n) => rolloverAddMonths(c, 12 * n),
  },
  "B3-wall-clock-batch": { ...CORRECT, name: "B3-wall-clock-batch", handler: "naive", scheduleIn: "bank-local" },
  "B4-fixed-offset-cutoff": { ...CORRECT, name: "B4-fixed-offset-cutoff", businessDateOf: fixedOffsetBusinessDate },
  "B5-stale-holiday-table": {
    ...CORRECT,
    name: "B5-stale-holiday-table",
    calendarFor: (store, rail, _t, startedAt) => store.inForce(rail, startedAt),
  },
};
