// Business calendars: which days a rail or a bank works, and when each day ends.
//
// A calendar is data with a version and a publication instant. Every answer the
// module gives about business days carries the version that produced it, so a
// stored decision can be checked later against the calendar that was in force.

import { addDays, compareDate, fmtDate, weekday, type CivilDate, type IsoWeekday } from "./civil.ts";
import { localToInstant, toLocal, type Instant, type Zone } from "./zones.ts";

export interface CalendarVersion {
  readonly rail: string;
  readonly version: string;
  /** When this version became known. Decisions made before it cannot have used it. */
  readonly publishedAt: Instant;
  readonly zone: Zone;
  readonly weekend: readonly IsoWeekday[];
  /** Closed days, YYYY-MM-DD. */
  readonly holidays: readonly string[];
  /** Local minute of the day at which the business day ends (the cut-off). */
  readonly cutoffMinute: number;
}

const holidaySets = new WeakMap<CalendarVersion, Set<string>>();

function holidaySet(cal: CalendarVersion): Set<string> {
  let s = holidaySets.get(cal);
  if (!s) {
    s = new Set(cal.holidays);
    holidaySets.set(cal, s);
  }
  return s;
}

export function isBusinessDay(cal: CalendarVersion, d: CivilDate): boolean {
  if (cal.weekend.includes(weekday(d))) return false;
  return !holidaySet(cal).has(fmtDate(d));
}

/** The first business day strictly after d. */
export function nextBusinessDay(cal: CalendarVersion, d: CivilDate): CivilDate {
  let c = addDays(d, 1);
  for (let i = 0; i < 400; i++) {
    if (isBusinessDay(cal, c)) return c;
    c = addDays(c, 1);
  }
  throw new RangeError(`no business day within 400 days after ${fmtDate(d)} in ${cal.rail}/${cal.version}`);
}

/** The last business day strictly before d. */
export function previousBusinessDay(cal: CalendarVersion, d: CivilDate): CivilDate {
  let c = addDays(d, -1);
  for (let i = 0; i < 400; i++) {
    if (isBusinessDay(cal, c)) return c;
    c = addDays(c, -1);
  }
  throw new RangeError(`no business day within 400 days before ${fmtDate(d)} in ${cal.rail}/${cal.version}`);
}

/** d itself if it is a business day, otherwise the next one. */
export function rollForward(cal: CalendarVersion, d: CivilDate): CivilDate {
  return isBusinessDay(cal, d) ? d : nextBusinessDay(cal, d);
}

export function addBusinessDays(cal: CalendarVersion, d: CivilDate, n: number): CivilDate {
  if (n < 0) throw new RangeError("addBusinessDays takes n >= 0");
  let c = rollForward(cal, d);
  for (let i = 0; i < n; i++) c = nextBusinessDay(cal, c);
  return c;
}

/** The instant a business day's cut-off falls, resolved in the calendar's zone. */
export function cutoffInstant(cal: CalendarVersion, d: CivilDate): Instant {
  return localToInstant(cal.zone, { date: d, minute: cal.cutoffMinute });
}

export interface BusinessDateAnswer {
  readonly businessDate: CivilDate;
  readonly reason: "before-cutoff" | "after-cutoff" | "closed-day";
  readonly calendarVersion: string;
}

/**
 * Which business date an instant belongs to. The instant is converted to the
 * calendar's local time first; the cut-off is a local time, so its UTC value
 * moves when the zone changes offset.
 */
export function businessDateOf(cal: CalendarVersion, t: Instant): BusinessDateAnswer {
  const local = toLocal(cal.zone, t);
  if (!isBusinessDay(cal, local.date)) {
    return { businessDate: nextBusinessDay(cal, local.date), reason: "closed-day", calendarVersion: cal.version };
  }
  if (t < cutoffInstant(cal, local.date)) {
    return { businessDate: local.date, reason: "before-cutoff", calendarVersion: cal.version };
  }
  return { businessDate: nextBusinessDay(cal, local.date), reason: "after-cutoff", calendarVersion: cal.version };
}

/** The latest business date whose cut-off is at or before t: what a close at t may close. */
export function lastClosedBusinessDate(cal: CalendarVersion, t: Instant): CivilDate {
  let d = toLocal(cal.zone, t).date;
  if (!isBusinessDay(cal, d) || cutoffInstant(cal, d) > t) d = previousBusinessDay(cal, d);
  return d;
}

/** Business dates in [from, to], inclusive. */
export function businessDatesBetween(cal: CalendarVersion, from: CivilDate, to: CivilDate): CivilDate[] {
  const out: CivilDate[] = [];
  for (let c = from; compareDate(c, to) <= 0; c = addDays(c, 1)) if (isBusinessDay(cal, c)) out.push(c);
  return out;
}
