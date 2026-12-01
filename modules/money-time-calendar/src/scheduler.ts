// A daily job, the requests a scheduler sends it, and what the job does with them.
//
// Cloud Scheduler documents that on daylight-saving changes a job "might observe
// execution anomalies" and that delivery is at-least-once. It does not say
// exactly what happens. So this file has two scheduler models and the tests run
// every handler under both:
//
//   "twice-and-skip": a wall-clock time that happens twice fires twice; one that
//                     never happens does not fire. (The worst reading.)
//   "once-and-shift": a repeated time fires once, at the earlier instant; a
//                     skipped time fires an hour later. (The kindest reading.)
//
// A handler is correct only if it is correct under both.

import { addDays, compareDate, daysFromCivil, fmtDate, type CivilDate } from "./civil.ts";
import { nextLocalDayStart, resolveLocal, toLocal, type Instant, type Zone } from "./zones.ts";

export type SchedulerModel = "twice-and-skip" | "once-and-shift";

export interface DailySchedule {
  readonly job: string;
  readonly zone: Zone; // the zone the cron expression is evaluated in
  readonly minute: number; // local minute of the day
}

/** Scheduled fire instants for local dates from..to inclusive. */
export function fireTimes(s: DailySchedule, from: CivilDate, to: CivilDate, model: SchedulerModel): Instant[] {
  const out: Instant[] = [];
  for (let d = from; compareDate(d, to) <= 0; d = addDays(d, 1)) {
    const r = resolveLocal(s.zone, { date: d, minute: s.minute });
    if (r.kind === "unique") out.push(r.instant);
    else if (r.kind === "overlap") {
      out.push(r.earlier);
      if (model === "twice-and-skip") out.push(r.later);
    } else if (model === "once-and-shift") out.push(r.instant);
  }
  return out;
}

/** One HTTP request to the job's handler. `scheduleTime` is the X-CloudScheduler-ScheduleTime value. */
export interface JobRequest {
  readonly job: string;
  readonly scheduleTime: Instant;
}

/** Requests for the given fires, with an at-least-once duplicate after each fire listed in `retried`. */
export function requestsFor(job: string, fires: readonly Instant[], retried: ReadonlySet<number>): JobRequest[] {
  const out: JobRequest[] = [];
  fires.forEach((t, i) => {
    out.push({ job, scheduleTime: t });
    if (retried.has(i)) out.push({ job, scheduleTime: t });
  });
  return out;
}

/** The work a handler did: one accrual (or close) for one period. */
export interface Effect {
  readonly job: string;
  readonly period: string; // the local calendar date accrued
  readonly scheduleTime: Instant;
}

export type HandlerKind = "naive" | "header-dedupe" | "period-ledger";

export interface PeriodJob {
  readonly job: string;
  /** The zone whose calendar days are the periods (the bank's zone, not the scheduler's). */
  readonly periodZone: Zone;
  /** First period the job is responsible for. */
  readonly firstPeriod: CivilDate;
}

/** A period (local calendar day) is complete once the next local day has started. */
export function periodCloses(job: PeriodJob, period: CivilDate): Instant {
  return nextLocalDayStart(job.periodZone, period);
}

/**
 * Run the requests through a handler and return the effects.
 *
 *   naive:         accrue "yesterday", read from the request's schedule time in the bank's zone.
 *   header-dedupe: as naive, but ignore a request whose (job, scheduleTime) was seen before.
 *   period-ledger: accrue every closed period in the catch-up window not yet in the
 *                  ledger, keyed by (job, period).
 */
export function runHandler(kind: HandlerKind, job: PeriodJob, requests: readonly JobRequest[]): Effect[] {
  const effects: Effect[] = [];
  const seenHeaders = new Set<string>();
  const ledger = new Set<string>();
  for (const r of requests) {
    if (kind === "period-ledger") {
      for (const p of closedPeriods(job, r.scheduleTime)) {
        const key = `${r.job}|${fmtDate(p)}`;
        if (ledger.has(key)) continue;
        ledger.add(key);
        effects.push({ job: r.job, period: fmtDate(p), scheduleTime: r.scheduleTime });
      }
      continue;
    }
    if (kind === "header-dedupe") {
      const key = `${r.job}|${r.scheduleTime}`;
      if (seenHeaders.has(key)) continue;
      seenHeaders.add(key);
    }
    const yesterday = addDays(toLocal(job.periodZone, r.scheduleTime).date, -1);
    if (compareDate(yesterday, job.firstPeriod) >= 0) {
      effects.push({ job: r.job, period: fmtDate(yesterday), scheduleTime: r.scheduleTime });
    }
  }
  return effects;
}

/** How far back a run looks for periods it has not yet processed. */
export const CATCH_UP_DAYS = 7;

/** Closed periods within the catch-up window before t, oldest first. */
export function closedPeriods(job: PeriodJob, t: Instant): CivilDate[] {
  const out: CivilDate[] = [];
  const today = toLocal(job.periodZone, t).date;
  let p = addDays(today, -CATCH_UP_DAYS);
  if (compareDate(p, job.firstPeriod) < 0) p = job.firstPeriod;
  for (; compareDate(p, today) <= 0; p = addDays(p, 1)) {
    if (periodCloses(job, p) <= t) out.push(p);
  }
  return out;
}

export interface PeriodAudit {
  readonly expected: number;
  readonly missing: string[];
  readonly duplicated: string[];
  readonly late: string[]; // processed more than 24 hours after the period closed
}

/**
 * Count effects per period, independently of any handler's ledger. Expected
 * periods are firstPeriod .. lastPeriod inclusive.
 */
export function auditPeriods(job: PeriodJob, effects: readonly Effect[], lastPeriod: CivilDate): PeriodAudit {
  const count = new Map<string, number>();
  const firstAt = new Map<string, Instant>();
  for (const e of effects) {
    count.set(e.period, (count.get(e.period) ?? 0) + 1);
    if (!firstAt.has(e.period)) firstAt.set(e.period, e.scheduleTime);
  }
  const missing: string[] = [];
  const duplicated: string[] = [];
  const late: string[] = [];
  let expected = 0;
  for (let n = daysFromCivil(job.firstPeriod); n <= daysFromCivil(lastPeriod); n++) {
    const p = addDays(job.firstPeriod, n - daysFromCivil(job.firstPeriod));
    const k = fmtDate(p);
    expected++;
    const c = count.get(k) ?? 0;
    if (c === 0) missing.push(k);
    if (c > 1) duplicated.push(k);
    const at = firstAt.get(k);
    if (at !== undefined && at - periodCloses(job, p) > 24 * 3_600_000) late.push(k);
  }
  return { expected, missing, duplicated, late };
}
