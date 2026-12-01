// Time zones as data, written by hand.
//
// The module does not use the host's time zone database (Intl), because a
// report must give the same bytes on every machine. Each zone below encodes the
// daylight-saving rule that zone currently follows. The rules are checked
// against the host database by `make tz-crosscheck`, which is outside
// `make verify` on purpose: a host with newer rules is information, not a
// build failure.
//
// An instant is milliseconds since 1970-01-01T00:00:00Z. Leap seconds are not
// represented, as in BigQuery TIMESTAMP and Unix time.

import { addDays, civilFromDays, daysFromCivil, nthWeekday, type CivilDate } from "./civil.ts";

export type Instant = number;

export const MS_PER_MINUTE = 60_000;
export const MS_PER_DAY = 86_400_000;

/** A local wall-clock reading: a civil date and a minute of the day (0..1439). */
export interface LocalDateTime {
  readonly date: CivilDate;
  readonly minute: number;
}

/** When a transition happens. `basis` says which offset `minute` is written in. */
export interface TransitionRule {
  readonly month: number;
  readonly nth: number; // 1, 2, ... or -1 for the last
  readonly minute: number;
  readonly basis: "utc" | "standard" | "daylight";
}

export interface Zone {
  readonly id: string;
  readonly standardOffsetMin: number;
  readonly dst: null | {
    readonly saveMin: number;
    readonly start: TransitionRule;
    readonly end: TransitionRule;
  };
}

export const UTC: Zone = { id: "UTC", standardOffsetMin: 0, dst: null };

// US rule: second Sunday in March 02:00 standard, first Sunday in November 02:00 daylight.
const US = {
  saveMin: 60,
  start: { month: 3, nth: 2, minute: 120, basis: "standard" },
  end: { month: 11, nth: 1, minute: 120, basis: "daylight" },
} as const;

export const NEW_YORK: Zone = { id: "America/New_York", standardOffsetMin: -300, dst: US };
export const LOS_ANGELES: Zone = { id: "America/Los_Angeles", standardOffsetMin: -480, dst: US };

// EU rule: last Sunday in March and October, both at 01:00 UTC.
export const STOCKHOLM: Zone = {
  id: "Europe/Stockholm",
  standardOffsetMin: 60,
  dst: {
    saveMin: 60,
    start: { month: 3, nth: -1, minute: 60, basis: "utc" },
    end: { month: 10, nth: -1, minute: 60, basis: "utc" },
  },
};

// New Zealand: last Sunday in September 02:00 standard, first Sunday in April 03:00 daylight.
export const AUCKLAND: Zone = {
  id: "Pacific/Auckland",
  standardOffsetMin: 720,
  dst: {
    saveMin: 60,
    start: { month: 9, nth: -1, minute: 120, basis: "standard" },
    end: { month: 4, nth: 1, minute: 180, basis: "daylight" },
  },
};

export const ZONES: readonly Zone[] = [UTC, NEW_YORK, LOS_ANGELES, STOCKHOLM, AUCKLAND];

function ruleInstant(zone: Zone, rule: TransitionRule, year: number, saveMin: number): Instant {
  const day = nthWeekday(year, rule.month, 7, rule.nth);
  const localMs = daysFromCivil(day) * MS_PER_DAY + rule.minute * MS_PER_MINUTE;
  let offset = 0;
  if (rule.basis === "standard") offset = zone.standardOffsetMin;
  if (rule.basis === "daylight") offset = zone.standardOffsetMin + saveMin;
  return localMs - offset * MS_PER_MINUTE;
}

/** The two transition instants of a year: [daylight starts, daylight ends]. */
export function transitions(zone: Zone, year: number): Instant[] {
  if (!zone.dst) return [];
  return [
    ruleInstant(zone, zone.dst.start, year, zone.dst.saveMin),
    ruleInstant(zone, zone.dst.end, year, zone.dst.saveMin),
  ];
}

function utcYear(t: Instant): number {
  return civilFromDays(Math.floor(t / MS_PER_DAY)).y;
}

/** UTC offset in minutes in force at an instant. This is the only primitive. */
export function offsetAt(zone: Zone, t: Instant): number {
  if (!zone.dst) return zone.standardOffsetMin;
  const [start, end] = transitions(zone, utcYear(t));
  const northern = start < end;
  const inDst = northern ? t >= start && t < end : t >= start || t < end;
  return zone.standardOffsetMin + (inDst ? zone.dst.saveMin : 0);
}

export function toLocal(zone: Zone, t: Instant): LocalDateTime & { offsetMin: number } {
  const offsetMin = offsetAt(zone, t);
  const localMs = t + offsetMin * MS_PER_MINUTE;
  const dayN = Math.floor(localMs / MS_PER_DAY);
  return {
    date: civilFromDays(dayN),
    minute: Math.floor((localMs - dayN * MS_PER_DAY) / MS_PER_MINUTE),
    offsetMin,
  };
}

/** How a wall-clock reading maps to instants. */
export type Resolution =
  | { readonly kind: "unique"; readonly instant: Instant }
  | { readonly kind: "gap"; readonly instant: Instant } // the reading never happened
  | { readonly kind: "overlap"; readonly earlier: Instant; readonly later: Instant }; // it happened twice

function localMsOf(l: LocalDateTime): number {
  return daysFromCivil(l.date) * MS_PER_DAY + l.minute * MS_PER_MINUTE;
}

/**
 * Resolve a wall-clock reading. For a gap, `instant` follows BigQuery's
 * documented rule: a skipped time is read as if written an hour later (that is,
 * with the offset in force before the jump).
 */
export function resolveLocal(zone: Zone, l: LocalDateTime): Resolution {
  const localMs = localMsOf(l);
  const offsets = zone.dst
    ? [zone.standardOffsetMin + zone.dst.saveMin, zone.standardOffsetMin]
    : [zone.standardOffsetMin];
  const hits: Instant[] = [];
  for (const off of offsets) {
    const t = localMs - off * MS_PER_MINUTE;
    if (offsetAt(zone, t) === off) hits.push(t);
  }
  hits.sort((a, b) => a - b);
  if (hits.length === 1) return { kind: "unique", instant: hits[0] };
  if (hits.length === 2) return { kind: "overlap", earlier: hits[0], later: hits[1] };
  return { kind: "gap", instant: localMs - zone.standardOffsetMin * MS_PER_MINUTE };
}

/**
 * One instant for a reading, using the module's single policy (ADR-002):
 * gap -> the shifted instant, overlap -> the earlier instant. These are the
 * rules BigQuery documents for civil times, so a value computed here and one
 * computed in a BigQuery query agree.
 */
export function localToInstant(zone: Zone, l: LocalDateTime): Instant {
  const r = resolveLocal(zone, l);
  if (r.kind === "overlap") return r.earlier;
  return r.instant;
}

export function localDayStart(zone: Zone, d: CivilDate): Instant {
  return localToInstant(zone, { date: d, minute: 0 });
}

export function nextLocalDayStart(zone: Zone, d: CivilDate): Instant {
  return localDayStart(zone, addDays(d, 1));
}

const p2 = (n: number) => String(n).padStart(2, "0");

export function fmtInstant(t: Instant): string {
  const dayN = Math.floor(t / MS_PER_DAY);
  const c = civilFromDays(dayN);
  const rest = t - dayN * MS_PER_DAY;
  const hh = Math.floor(rest / 3_600_000);
  const mm = Math.floor((rest % 3_600_000) / MS_PER_MINUTE);
  const ss = Math.floor((rest % MS_PER_MINUTE) / 1000);
  return `${String(c.y).padStart(4, "0")}-${p2(c.m)}-${p2(c.d)}T${p2(hh)}:${p2(mm)}:${p2(ss)}Z`;
}

export function fmtLocal(zone: Zone, t: Instant): string {
  const l = toLocal(zone, t);
  const sign = l.offsetMin < 0 ? "-" : "+";
  const a = Math.abs(l.offsetMin);
  const c = l.date;
  return `${String(c.y).padStart(4, "0")}-${p2(c.m)}-${p2(c.d)} ${p2(Math.floor(l.minute / 60))}:${p2(l.minute % 60)} (UTC${sign}${p2(Math.floor(a / 60))}:${p2(a % 60)})`;
}

/** Parse an instant written as YYYY-MM-DDTHH:MM[:SS]Z. Tests and scenarios only. */
export function instant(s: string): Instant {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?Z$/.exec(s);
  if (!m) throw new RangeError(`not a UTC instant: ${s}`);
  const days = daysFromCivil({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) });
  return days * MS_PER_DAY + Number(m[4]) * 3_600_000 + Number(m[5]) * MS_PER_MINUTE + Number(m[6] ?? 0) * 1000;
}
