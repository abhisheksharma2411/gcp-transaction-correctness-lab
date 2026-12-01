// Property-based tests, written without a library so the module keeps zero
// dependencies. A property is a generator plus a check. The runner draws cases
// from a seeded generator and returns the first counterexample it finds.
//
// Two generator modes:
//   uniform  every value equally likely over a wide range
//   edge     half the cases drawn near a known boundary: 28/29 February, month
//            ends, century years, daylight-saving changes, the cut-off minute,
//            the hours around a calendar change
//
// The difference between the two is one of the module's results.

import { addDays, civilFromDays, daysFromCivil, fmtDate, isLeapYear, isValidDate, type CivilDate } from "./civil.ts";
import { cutoffInstant, isBusinessDay, type CalendarVersion } from "./calendar.ts";
import { closures, US_RULES } from "./holidays.ts";
import type { Impl } from "./impls.ts";
import { oracleAddMonths, oracleBusinessDate, oracleInForce, oracleIsRealDate } from "./oracle.ts";
import { rng, type Rng } from "./prng.ts";
import { auditPeriods, fireTimes, requestsFor, runHandler, type PeriodJob } from "./scheduler.ts";
import { CalendarStore } from "./versioning.ts";
import {
  instant,
  localDayStart,
  localToInstant,
  MS_PER_MINUTE,
  NEW_YORK,
  transitions,
  UTC,
  type Instant,
} from "./zones.ts";

export type Mode = "uniform" | "edge";

export type PropertyId = "P1" | "P2" | "P3" | "P4" | "P5a" | "P5b";

export interface Property {
  readonly id: PropertyId;
  readonly name: string;
  /** Returns null when the case passes, or a description of the counterexample. */
  run(impl: Impl, r: Rng, mode: Mode): string | null;
}

/** The synthetic rail the properties use: New York time, Fed-style holidays, 16:45 cut-off. */
export const BASE: CalendarVersion = {
  rail: "synthetic-rail",
  version: "v1",
  publishedAt: instant("2019-01-01T00:00Z"),
  zone: NEW_YORK,
  weekend: [6, 7],
  holidays: closures(US_RULES, "reserve-banks", 2019, 2036),
  cutoffMinute: 16 * 60 + 45,
};

const DAY_LO = daysFromCivil({ y: 1900, m: 1, d: 1 });
const DAY_HI = daysFromCivil({ y: 2199, m: 12, d: 31 });
const T_LO = instant("2020-01-01T00:00Z");
const T_HI = instant("2032-12-31T00:00Z");
const EDGE_YEARS = [1900, 2000, 2024, 2028, 2096, 2100, 2104] as const;

function genDate(r: Rng, mode: Mode): CivilDate {
  if (mode === "uniform" || r.chance(0.5)) return civilFromDays(r.int(DAY_LO, DAY_HI));
  const y = r.chance(0.3) ? r.pick(EDGE_YEARS) : r.int(1900, 2199);
  const kind = r.int(0, 4);
  if (kind === 0) return { y, m: 2, d: isLeapYear(y) ? 29 : 28 };
  if (kind === 1) return { y, m: 2, d: 28 };
  if (kind === 2) return { y, m: 3, d: 1 };
  if (kind === 3) return { y, m: 1, d: 31 };
  const m = r.int(1, 12);
  return addDays({ y: m === 12 ? y + 1 : y, m: m === 12 ? 1 : m + 1, d: 1 }, -1);
}

function genInstant(r: Rng, mode: Mode): Instant {
  const uniform = () => T_LO + r.int(0, Math.floor((T_HI - T_LO) / MS_PER_MINUTE)) * MS_PER_MINUTE;
  if (mode === "uniform" || r.chance(0.5)) return uniform();
  const year = r.int(2020, 2032);
  if (r.chance(0.5)) {
    const tr = r.pick(transitions(NEW_YORK, year));
    return tr + r.int(-180, 180) * MS_PER_MINUTE;
  }
  const d = civilFromDays(r.int(daysFromCivil({ y: year, m: 1, d: 1 }), daysFromCivil({ y: year, m: 12, d: 31 })));
  return localToInstant(NEW_YORK, { date: d, minute: BASE.cutoffMinute + r.int(-90, 90) });
}

const show = (c: CivilDate) => (isValidDate(c) ? fmtDate(c) : `${c.y}-${c.m}-${c.d} (not a date)`);

const P1: Property = {
  id: "P1",
  name: "adding years gives a real date, clamped to the month's end",
  run(impl, r, mode) {
    const c = genDate(r, mode);
    const n = r.int(1, 8);
    const got = impl.addYears(c, n);
    const want = oracleAddMonths(c, 12 * n);
    if (!oracleIsRealDate(got)) return `${fmtDate(c)} + ${n}y = ${show(got)}`;
    if (got.y !== want.y || got.m !== want.m || got.d !== want.d) return `${fmtDate(c)} + ${n}y = ${show(got)}, expected ${fmtDate(want)}`;
    return null;
  },
};

const P2: Property = {
  id: "P2",
  name: "adding months gives a real date, clamped to the month's end",
  run(impl, r, mode) {
    const c = genDate(r, mode);
    const n = r.int(1, 24);
    const got = impl.addMonths(c, n);
    const want = oracleAddMonths(c, n);
    if (!oracleIsRealDate(got)) return `${fmtDate(c)} + ${n}m = ${show(got)}`;
    if (got.y !== want.y || got.m !== want.m || got.d !== want.d) return `${fmtDate(c)} + ${n}m = ${show(got)}, expected ${fmtDate(want)}`;
    return null;
  },
};

const P3: Property = {
  id: "P3",
  name: "an instant belongs to the business date its local time and the cut-off say",
  run(impl, r, mode) {
    const t = genInstant(r, mode);
    const got = fmtDate(impl.businessDateOf(BASE, t).businessDate);
    const want = oracleBusinessDate(BASE, t);
    return got === want ? null : `instant ${t} -> ${got}, expected ${want}`;
  },
};

const P4: Property = {
  id: "P4",
  name: "a daily accrual runs exactly once for every calendar day",
  run(impl, r, mode) {
    let start: CivilDate;
    let minute: number;
    if (mode === "edge" && r.chance(0.5)) {
      const tr = r.pick(transitions(NEW_YORK, r.int(2020, 2032)));
      start = addDays(civilFromDays(Math.floor(tr / 86_400_000)), -r.int(1, 3));
      minute = r.pick([60, 90, 120, 150, 179]);
    } else {
      start = civilFromDays(r.int(daysFromCivil({ y: 2020, m: 1, d: 1 }), daysFromCivil({ y: 2032, m: 12, d: 1 })));
      minute = r.int(0, 1439);
    }
    const days = r.int(1, 4);
    const job: PeriodJob = { job: "accrual", periodZone: NEW_YORK, firstPeriod: start };
    const zone = impl.scheduleIn === "utc" ? UTC : NEW_YORK;
    const utcMinute = impl.scheduleIn === "utc" ? 7 * 60 + 30 : minute; // the design: 07:30 UTC
    const fires = fireTimes({ job: "accrual", zone, minute: utcMinute }, addDays(start, 1), addDays(start, days + 2), "twice-and-skip");
    const effects = runHandler(impl.handler, job, requestsFor("accrual", fires, new Set()));
    const audit = auditPeriods(job, effects, addDays(start, days - 1));
    if (audit.missing.length || audit.duplicated.length) {
      return `schedule ${impl.scheduleIn} ${utcMinute}min from ${fmtDate(start)}: missing ${audit.missing.join(",") || "-"}, twice ${audit.duplicated.join(",") || "-"}`;
    }
    return null;
  },
};

interface ChangeCase {
  store: CalendarStore;
  versions: CalendarVersion[];
  startedAt: Instant;
  decisionAt: Instant;
}

function genChange(r: Rng, mode: Mode): ChangeCase {
  let h: CivilDate;
  do {
    h = civilFromDays(r.int(daysFromCivil({ y: 2021, m: 1, d: 1 }), daysFromCivil({ y: 2030, m: 12, d: 31 })));
  } while (!isBusinessDay(BASE, h));
  const hStart = localDayStart(NEW_YORK, h);
  const H = 3_600_000;
  const edge = mode === "edge" && r.chance(0.5);
  const publishedAt = edge ? hStart - r.int(1, 36) * H : hStart - r.int(1, 60) * 24 * H - r.int(0, 23) * H;
  const startedAt = edge ? publishedAt - r.int(1, 12) * H : publishedAt - r.int(0, 7 * 24) * H;
  const decisionAt = edge ? hStart + r.int(-24, 36) * H : startedAt + r.int(0, 90 * 24 * 60) * MS_PER_MINUTE;
  const v2: CalendarVersion = { ...BASE, version: "v2", publishedAt, holidays: [...BASE.holidays, fmtDate(h)].sort() };
  const versions = [BASE, v2];
  return { store: new CalendarStore(versions), versions, startedAt, decisionAt: Math.max(decisionAt, startedAt) };
}

const P5a: Property = {
  id: "P5a",
  name: "a decision's business date matches the calendar in force when it was made",
  run(impl, r, mode) {
    const c = genChange(r, mode);
    const cal = impl.calendarFor(c.store, BASE.rail, c.decisionAt, c.startedAt);
    const got = fmtDate(impl.businessDateOf(cal, c.decisionAt).businessDate);
    const inForce = c.versions.find((v) => v.version === oracleInForce(c.versions, c.decisionAt));
    const want = oracleBusinessDate(inForce ?? BASE, c.decisionAt);
    return got === want ? null : `decision at ${c.decisionAt} -> ${got}, expected ${want}`;
  },
};

const P5b: Property = {
  id: "P5b",
  name: "a decision records the calendar version in force when it was made",
  run(impl, r, mode) {
    const c = genChange(r, mode);
    const cal = impl.calendarFor(c.store, BASE.rail, c.decisionAt, c.startedAt);
    const got = impl.businessDateOf(cal, c.decisionAt).calendarVersion;
    const want = oracleInForce(c.versions, c.decisionAt);
    return got === want ? null : `decision at ${c.decisionAt} used ${got}, ${want} was in force`;
  },
};

export const PROPERTIES: readonly Property[] = [P1, P2, P3, P4, P5a, P5b];

export interface PropertyRun {
  readonly property: PropertyId;
  readonly impl: string;
  readonly mode: Mode;
  readonly seed: number;
  readonly cases: number;
  readonly failures: number;
  readonly firstFailure: number | null; // 1-based case index
  readonly counterexample: string | null;
}

export function runProperty(p: Property, impl: Impl, seed: number, cases: number, mode: Mode, stopAtFirst = false): PropertyRun {
  const r = rng(seed);
  let failures = 0;
  let firstFailure: number | null = null;
  let counterexample: string | null = null;
  let ran = 0;
  for (let i = 1; i <= cases; i++) {
    ran = i;
    const bad = p.run(impl, r, mode);
    if (bad) {
      failures++;
      if (firstFailure === null) {
        firstFailure = i;
        counterexample = bad;
        if (stopAtFirst) break;
      }
    }
  }
  return { property: p.id, impl: impl.name, mode, seed, cases: ran, failures, firstFailure, counterexample };
}

/** Check the harness itself: the cut-off generator must reach the cut-off minute. */
export function edgeReachesCutoff(seed: number, cases: number): number {
  const r = rng(seed);
  let near = 0;
  for (let i = 0; i < cases; i++) {
    const t = genInstant(r, "edge");
    const d = civilFromDays(Math.floor(t / 86_400_000));
    if (Math.abs(t - cutoffInstant(BASE, d)) <= 90 * MS_PER_MINUTE) near++;
  }
  return near;
}

/** Check the harness itself: how many generated dates are 29 February. */
export function countLeapDays(seed: number, cases: number, mode: Mode): number {
  const r = rng(seed);
  let n = 0;
  for (let i = 0; i < cases; i++) {
    const c = genDate(r, mode);
    if (c.m === 2 && c.d === 29) n++;
  }
  return n;
}
