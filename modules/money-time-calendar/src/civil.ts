// Civil (calendar) dates with no time zone and no clock.
//
// Every function here is pure. Nothing reads the system time. Day numbers are
// counted from 1970-01-01 using Howard Hinnant's days_from_civil algorithm, so
// this file never touches the JavaScript Date object. The test oracle uses Date
// instead, on purpose, so the two cannot share a mistake.

export interface CivilDate {
  readonly y: number;
  readonly m: number; // 1..12
  readonly d: number; // 1..31
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function daysInMonth(y: number, m: number): number {
  if (m === 2 && isLeapYear(y)) return 29;
  return MONTH_DAYS[m - 1];
}

export function isValidDate(c: CivilDate): boolean {
  return (
    Number.isInteger(c.y) &&
    Number.isInteger(c.m) &&
    Number.isInteger(c.d) &&
    c.m >= 1 &&
    c.m <= 12 &&
    c.d >= 1 &&
    c.d <= daysInMonth(c.y, c.m)
  );
}

export function date(y: number, m: number, d: number): CivilDate {
  const c = { y, m, d };
  if (!isValidDate(c)) throw new RangeError(`invalid civil date ${y}-${m}-${d}`);
  return c;
}

/** Days since 1970-01-01 (negative before). Hinnant, days_from_civil. */
export function daysFromCivil(c: CivilDate): number {
  const y = c.m <= 2 ? c.y - 1 : c.y;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (c.m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + c.d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Inverse of daysFromCivil. Hinnant, civil_from_days. */
export function civilFromDays(n: number): CivilDate {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

export function weekday(c: CivilDate): IsoWeekday {
  // 1970-01-01 was a Thursday (ISO 4).
  const n = daysFromCivil(c);
  return ((((n + 3) % 7) + 7) % 7 + 1) as IsoWeekday;
}

export function addDays(c: CivilDate, n: number): CivilDate {
  return civilFromDays(daysFromCivil(c) + n);
}

/**
 * Add calendar months. When the target month is shorter, the day is clamped to
 * the month's last day: 31 January + 1 month = 28 or 29 February. That is a
 * policy, recorded in docs/adr/ADR-001, not a fact about calendars.
 */
export function addMonths(c: CivilDate, n: number): CivilDate {
  const idx = c.y * 12 + (c.m - 1) + n;
  const y = Math.floor(idx / 12);
  const m = idx - y * 12 + 1;
  const d = Math.min(c.d, daysInMonth(y, m));
  return { y, m, d };
}

/** Add years as twelve months each, so 29 February + 1 year = 28 February. */
export function addYears(c: CivilDate, n: number): CivilDate {
  return addMonths(c, 12 * n);
}

export function compareDate(a: CivilDate, b: CivilDate): number {
  return daysFromCivil(a) - daysFromCivil(b);
}

export function sameDate(a: CivilDate, b: CivilDate): boolean {
  return a.y === b.y && a.m === b.m && a.d === b.d;
}

const pad = (n: number, w: number) => String(Math.abs(n)).padStart(w, "0");

export function fmtDate(c: CivilDate): string {
  return `${c.y < 0 ? "-" : ""}${pad(c.y, 4)}-${pad(c.m, 2)}-${pad(c.d, 2)}`;
}

export function parseDate(s: string): CivilDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new RangeError(`not a YYYY-MM-DD date: ${s}`);
  return date(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** The n-th given weekday of a month; nth = -1 means the last one. */
export function nthWeekday(y: number, m: number, wd: IsoWeekday, nth: number): CivilDate {
  if (nth === -1) {
    const last = { y, m, d: daysInMonth(y, m) };
    const back = (weekday(last) - wd + 7) % 7;
    return addDays(last, -back);
  }
  const first = { y, m, d: 1 };
  const fwd = (wd - weekday(first) + 7) % 7;
  return addDays(first, fwd + 7 * (nth - 1));
}
