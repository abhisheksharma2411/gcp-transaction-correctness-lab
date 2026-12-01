// Independent answers for the properties to compare against.
//
// Nothing in this file calls civil.ts arithmetic, calendar.ts or versioning.ts.
// Date arithmetic uses the JavaScript Date object in UTC (a different algorithm
// from the module's Hinnant day numbers); business days are walked with a
// private holiday set and Date.getUTCDay; the version in force is found by its
// own scan. If a shared helper were wrong, the module and the oracle would
// disagree.
//
// One thing IS shared: zones.toLocal, the instant -> local-time conversion.
// It is checked separately, against the host time zone database by
// `make tz-crosscheck` and against BigQuery's documented examples in
// tests/zones.test.ts. Recorded in docs/MODEL.md.

import type { CivilDate } from "./civil.ts";
import type { CalendarVersion } from "./calendar.ts";
import { toLocal, type Instant } from "./zones.ts";

const p2 = (n: number) => String(n).padStart(2, "0");
const key = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${p2(m)}-${p2(d)}`;

/** Months added with the day clamped to the target month's length, via Date. */
export function oracleAddMonths(c: CivilDate, n: number): CivilDate {
  const first = new Date(Date.UTC(2000, 0, 1));
  first.setUTCFullYear(c.y, c.m - 1 + n, 1);
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth() + 1;
  const last = new Date(Date.UTC(2000, 0, 1));
  last.setUTCFullYear(y, m, 0); // day 0 of the next month = last day of this one
  return { y, m, d: Math.min(c.d, last.getUTCDate()) };
}

/** True if y-m-d names a day that exists, checked by a Date round trip. */
export function oracleIsRealDate(c: CivilDate): boolean {
  if (![c.y, c.m, c.d].every(Number.isInteger)) return false;
  const t = new Date(Date.UTC(2000, 0, 1));
  t.setUTCFullYear(c.y, c.m - 1, c.d);
  return t.getUTCFullYear() === c.y && t.getUTCMonth() === c.m - 1 && t.getUTCDate() === c.d;
}

function walk(y: number, m: number, d: number, step: number): [number, number, number] {
  const t = new Date(Date.UTC(2000, 0, 1));
  t.setUTCFullYear(y, m - 1, d + step);
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}

function oracleOpen(cal: CalendarVersion, closed: Set<string>, y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(2000, 0, 1));
  t.setUTCFullYear(y, m - 1, d);
  const iso = t.getUTCDay() === 0 ? 7 : t.getUTCDay();
  return !(cal.weekend as readonly number[]).includes(iso) && !closed.has(key(y, m, d));
}

/**
 * The business date of an instant, by walking forward a day at a time. The
 * cut-off is compared as a local minute, which is equivalent to comparing
 * instants whenever the cut-off is not inside a daylight-saving change.
 */
export function oracleBusinessDate(cal: CalendarVersion, t: Instant): string {
  const closed = new Set(cal.holidays);
  const local = toLocal(cal.zone, t);
  let [y, m, d] = [local.date.y, local.date.m, local.date.d];
  if (oracleOpen(cal, closed, y, m, d) && local.minute < cal.cutoffMinute) return key(y, m, d);
  for (let i = 0; i < 400; i++) {
    [y, m, d] = walk(y, m, d, 1);
    if (oracleOpen(cal, closed, y, m, d)) return key(y, m, d);
  }
  throw new Error("oracle: no business day within 400 days");
}

/** The version in force at t, by its own scan. */
export function oracleInForce(versions: readonly CalendarVersion[], t: Instant): string {
  let best: CalendarVersion | undefined;
  for (const v of versions) if (v.publishedAt <= t && (!best || v.publishedAt > best.publishedAt)) best = v;
  if (!best) throw new Error("oracle: nothing in force");
  return best.version;
}
