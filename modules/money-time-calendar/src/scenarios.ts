// The fixed scenarios the report and the tests share. Every time is a literal
// parameter. Synthetic values are labelled as such where they are defined.

import { addDays, date, fmtDate, isValidDate, parseDate, weekday } from "./civil.ts";
import { addBusinessDays, businessDateOf, type CalendarVersion } from "./calendar.ts";
import { closures, observedClosure, ruleDate, US_RULES } from "./holidays.ts";
import { IMPLS, type ImplName } from "./impls.ts";
import { PUBLISHED_TABLE } from "./published.ts";
import { rng } from "./prng.ts";
import {
  auditPeriods,
  fireTimes,
  requestsFor,
  runHandler,
  type HandlerKind,
  type PeriodAudit,
  type PeriodJob,
  type SchedulerModel,
} from "./scheduler.ts";
import { auditVersions, CalendarStore, diffVersions, impactOf, type DatedItem, type Decision } from "./versioning.ts";
import { fmtInstant, fmtLocal, instant, NEW_YORK, toLocal, UTC, type Instant, type Zone } from "./zones.ts";

// ---------------------------------------------------------------- leap arithmetic

export interface LeapExample {
  readonly input: string;
  readonly add: string;
  readonly results: Record<string, string>;
}

const LEAP_INPUTS: ReadonlyArray<readonly [string, "y" | "m", number]> = [
  ["2012-02-29", "y", 1], // the valid-to date in Microsoft's 2012 post-mortem
  ["2024-02-29", "y", 1],
  ["2024-01-31", "m", 1],
  ["2096-02-29", "y", 4], // 2100 is not a leap year
  ["2023-03-31", "m", 6],
];

export function leapExamples(): LeapExample[] {
  const impls: ImplName[] = ["correct", "B1-add-one-to-year", "B2-date-rollover"];
  return LEAP_INPUTS.map(([s, unit, n]) => {
    const c = parseDate(s);
    const results: Record<string, string> = {};
    for (const name of impls) {
      const impl = IMPLS[name];
      const out = unit === "y" ? impl.addYears(c, n) : impl.addMonths(c, n);
      results[name] = isValidDate(out) ? fmtDate(out) : `${out.y}-${String(out.m).padStart(2, "0")}-${out.d} (invalid)`;
    }
    return { input: s, add: `+${n} ${unit === "y" ? (n === 1 ? "year" : "years") : n === 1 ? "month" : "months"}`, results };
  });
}

// ---------------------------------------------------------------- the published table

export interface TableCheck {
  readonly cells: number;
  readonly marksAgreeWithWeekday: number;
  readonly rulesReproduceDates: number;
  readonly closuresGenerated: number;
  readonly closuresFromTable: number;
  readonly closuresEqual: boolean;
  readonly disagreements: string[];
}

export function checkPublishedTable(): TableCheck {
  const disagreements: string[] = [];
  let marks = 0;
  let dates = 0;
  const fromTable: string[] = [];
  for (const cell of PUBLISHED_TABLE) {
    const d = parseDate(cell.date);
    const wd = weekday(d);
    const expectMark = wd === 6 ? "*" : wd === 7 ? "**" : "";
    if (expectMark === cell.mark) marks++;
    else disagreements.push(`${cell.holiday} ${cell.year}: mark '${cell.mark}', weekday ${wd}`);
    const rule = US_RULES.find((r) => r.name === cell.holiday);
    if (rule && fmtDate(ruleDate(rule, cell.year)) === cell.date) dates++;
    else disagreements.push(`${cell.holiday} ${cell.year}: rule gives a different date`);
    if (cell.mark === "**") fromTable.push(fmtDate(addDays(d, 1)));
    else if (cell.mark === "") fromTable.push(cell.date);
  }
  fromTable.sort();
  const generated = closures(US_RULES, "reserve-banks", 2026, 2030);
  return {
    cells: PUBLISHED_TABLE.length,
    marksAgreeWithWeekday: marks,
    rulesReproduceDates: dates,
    closuresGenerated: generated.length,
    closuresFromTable: fromTable.length,
    closuresEqual: JSON.stringify(generated) === JSON.stringify(fromTable),
    disagreements,
  };
}

/** Days on which the two observance policies disagree, 2021-2030. */
export function policyDisagreements(): Array<{ holiday: string; falls: string; federalOfficesClosed: string; reserveBanks: string }> {
  const out: Array<{ holiday: string; falls: string; federalOfficesClosed: string; reserveBanks: string }> = [];
  for (let y = 2021; y <= 2030; y++) {
    for (const r of US_RULES) {
      if (r.since !== undefined && y < r.since) continue;
      const h = ruleDate(r, y);
      const a = observedClosure("federal-offices", h);
      const b = observedClosure("reserve-banks", h);
      if ((a && fmtDate(a)) !== (b && fmtDate(b))) {
        out.push({ holiday: `${r.name} ${y}`, falls: fmtDate(h), federalOfficesClosed: a ? fmtDate(a) : "-", reserveBanks: b ? `closed ${fmtDate(b)}` : "open" });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- cut-off worked example

/** A synthetic rail: New York time, Fed-style closures, a 16:45 cut-off (synthetic). */
export const RAIL_2027: CalendarVersion = {
  rail: "synthetic-rail",
  version: "2027.1",
  publishedAt: instant("2026-10-01T00:00Z"),
  zone: NEW_YORK,
  weekend: [6, 7],
  holidays: closures(US_RULES, "reserve-banks", 2026, 2028),
  cutoffMinute: 16 * 60 + 45,
};

export const CUTOFF_PAYMENTS: ReadonlyArray<readonly [string, string]> = [
  ["W1", "2027-03-12T21:40Z"], // a Friday in winter
  ["W2", "2027-03-12T21:50Z"],
  ["S1", "2027-03-15T20:40Z"], // the Monday after the clocks change
  ["S2", "2027-03-15T20:50Z"],
  ["S3", "2027-03-15T21:40Z"],
  ["H1", "2027-06-18T20:50Z"], // the Friday before a Saturday Juneteenth
];

export function cutoffExample() {
  return CUTOFF_PAYMENTS.map(([id, iso]) => {
    const t = instant(iso);
    const right = IMPLS.correct.businessDateOf(RAIL_2027, t);
    const wrong = IMPLS["B4-fixed-offset-cutoff"].businessDateOf(RAIL_2027, t);
    return {
      id,
      utc: fmtInstant(t),
      local: fmtLocal(NEW_YORK, t),
      businessDate: fmtDate(right.businessDate),
      reason: right.reason,
      fixedOffsetBusinessDate: fmtDate(wrong.businessDate),
      agree: fmtDate(right.businessDate) === fmtDate(wrong.businessDate),
    };
  });
}

// ---------------------------------------------------------------- one year of a daily accrual

export interface ScheduleCase {
  readonly schedule: string;
  readonly zone: Zone;
  readonly minute: number;
}

export const SCHEDULES: readonly ScheduleCase[] = [
  { schedule: "01:30 America/New_York", zone: NEW_YORK, minute: 90 },
  { schedule: "02:30 America/New_York", zone: NEW_YORK, minute: 150 },
  { schedule: "07:30 UTC", zone: UTC, minute: 450 },
];

/** Fire indices that get an at-least-once duplicate (synthetic: three in the year). */
export const RETRIED = new Set([40, 180, 300]);

export const ACCRUAL_JOB: PeriodJob = { job: "interest-accrual", periodZone: NEW_YORK, firstPeriod: date(2027, 1, 1) };
const YEAR_FIRES_FROM = date(2027, 1, 2);
const YEAR_FIRES_TO = date(2027, 12, 31);
const YEAR_LAST_PERIOD = date(2027, 12, 29);

export interface YearRow {
  readonly schedule: string;
  readonly model: SchedulerModel;
  readonly handler: HandlerKind;
  readonly requests: number;
  readonly audit: PeriodAudit;
}

export function accrualYear(): YearRow[] {
  const rows: YearRow[] = [];
  for (const s of SCHEDULES) {
    for (const model of ["twice-and-skip", "once-and-shift"] as const) {
      const fires = fireTimes({ job: ACCRUAL_JOB.job, zone: s.zone, minute: s.minute }, YEAR_FIRES_FROM, YEAR_FIRES_TO, model);
      const requests = requestsFor(ACCRUAL_JOB.job, fires, RETRIED);
      for (const handler of ["naive", "header-dedupe", "period-ledger"] as const) {
        const effects = runHandler(handler, ACCRUAL_JOB, requests);
        rows.push({ schedule: s.schedule, model, handler, requests: requests.length, audit: auditPeriods(ACCRUAL_JOB, effects, YEAR_LAST_PERIOD) });
      }
    }
  }
  return rows;
}

/** The two requests the 01:30 local job receives on the night the clocks go back. */
export function doubleFireNight(): Array<{ scheduleTimeHeader: string; local: string; naivePeriod: string }> {
  const fires = fireTimes({ job: "x", zone: NEW_YORK, minute: 90 }, date(2027, 11, 7), date(2027, 11, 7), "twice-and-skip");
  return fires.map((t) => ({
    scheduleTimeHeader: fmtInstant(t),
    local: fmtLocal(NEW_YORK, t),
    naivePeriod: fmtDate(addDays(toLocal(NEW_YORK, t).date, -1)),
  }));
}

// ---------------------------------------------------------------- a holiday with one day's notice

// Synthetic bank calendar. The real facts: Public Law 117-17 was approved on
// 17 June 2021; federal offices observed the holiday on Friday 18 June; Federal
// Reserve Financial Services operated normally that day. The bank, its choice
// to close, its calendar versions and the publication instant are synthetic.
const BANK_V1: CalendarVersion = {
  rail: "synthetic-bank",
  version: "2021.1",
  publishedAt: instant("2020-12-01T15:00Z"),
  zone: NEW_YORK,
  weekend: [6, 7],
  holidays: closures(US_RULES.filter((r) => r.since === undefined), "reserve-banks", 2021, 2021),
  cutoffMinute: 16 * 60 + 45,
};
const BANK_V2: CalendarVersion = {
  ...BANK_V1,
  version: "2021.2",
  publishedAt: instant("2021-06-17T22:00Z"), // synthetic: the evening the law was approved
  holidays: [...BANK_V1.holidays, "2021-06-18"].sort(),
};

export const BANK_STORE_VERSIONS = [BANK_V1, BANK_V2] as const;

export function juneteenth2021() {
  const store = new CalendarStore([...BANK_STORE_VERSIONS]);
  const r = rng(20210617);
  // 240 synthetic scheduled transfers, decided 1-17 June 2021 before the new version.
  const lo = instant("2021-06-01T13:00Z");
  const hi = instant("2021-06-17T21:00Z");
  const items: DatedItem[] = [];
  for (let i = 0; i < 240; i++) {
    const t = lo + Math.floor(r.next() * (hi - lo));
    const cal = store.inForce("synthetic-bank", t);
    const bd = businessDateOf(cal, t).businessDate;
    const value = addBusinessDays(cal, bd, r.int(0, 3));
    items.push({ id: `T${String(i + 1).padStart(3, "0")}`, rail: cal.rail, date: fmtDate(value), decidedAt: t, calendarVersion: cal.version });
  }
  const diff = diffVersions(BANK_V1, BANK_V2);
  const asOf = BANK_V2.publishedAt;
  const impact = impactOf(diff, items, toLocal(NEW_YORK, asOf).date);

  // Decisions made after the new version, by a service that loaded its calendar at
  // 08:00 New York time that morning (synthetic), and by one that looks it up each time.
  const startedAt = instant("2021-06-17T12:00Z");
  const decisionTimes: Instant[] = [];
  for (let t = instant("2021-06-17T22:05Z"); t <= instant("2021-06-18T21:55Z"); t += 30 * 60_000) decisionTimes.push(t);
  const decide = (name: "correct" | "B5-stale-holiday-table"): Decision[] =>
    decisionTimes.map((t, i) => {
      const impl = IMPLS[name];
      const cal = impl.calendarFor(store, "synthetic-bank", t, startedAt);
      const a = impl.businessDateOf(cal, t);
      return { id: `D${String(i + 1).padStart(2, "0")}`, rail: "synthetic-bank", decidedAt: t, calendarVersion: a.calendarVersion, date: fmtDate(a.businessDate) };
    });
  const good = decide("correct");
  const stale = decide("B5-stale-holiday-table");
  const differentAnswer = stale.filter((d, i) => d.date !== good[i].date).length;
  return {
    label: "Simulated result",
    items: items.length,
    itemsDatedJune18: items.filter((x) => x.date === "2021-06-18").length,
    diff,
    impact: { rePlan: impact.filter((x) => x.action === "re-plan").length, alreadyPast: impact.filter((x) => x.action === "already-past").length },
    decisions: decisionTimes.length,
    staleService: {
      flaggedByVersionAudit: auditVersions(store, stale).length,
      differentAnswer,
    },
    correctService: { flaggedByVersionAudit: auditVersions(store, good).length },
    sampleStale: stale.slice(0, 3).map((d, i) => ({ decidedAt: fmtInstant(d.decidedAt), stale: `${d.date} (${d.calendarVersion})`, correct: `${good[i].date} (${good[i].calendarVersion})` })),
  };
}
