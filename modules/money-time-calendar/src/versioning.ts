// Calendar versions over time, and what a new version changes.
//
// Versions are append-only. A version is "in force" at instant t if it is the
// latest version of that rail published at or before t. A decision records the
// version it used; the audit compares that with the version in force at the
// decision's own instant. A late holiday (Juneteenth 2021 was signed on 17 June
// and observed by federal offices on 18 June) is the case this exists for.

import { compareDate, parseDate, type CivilDate } from "./civil.ts";
import type { CalendarVersion } from "./calendar.ts";
import type { Instant } from "./zones.ts";

export class CalendarStore {
  private readonly _byRail = new Map<string, CalendarVersion[]>();

  constructor(versions: readonly CalendarVersion[]) {
    for (const v of versions) this.publish(v);
  }

  publish(v: CalendarVersion): void {
    const list = this._byRail.get(v.rail) ?? [];
    if (list.some((x) => x.version === v.version)) throw new Error(`duplicate version ${v.rail}/${v.version}`);
    const last = list[list.length - 1];
    if (last && v.publishedAt <= last.publishedAt) throw new Error(`versions of ${v.rail} must be published in order`);
    list.push(v);
    this._byRail.set(v.rail, list);
  }

  /** The version of `rail` in force at t: the latest published at or before t. */
  inForce(rail: string, t: Instant): CalendarVersion {
    const list = this._byRail.get(rail) ?? [];
    let found: CalendarVersion | undefined;
    for (const v of list) if (v.publishedAt <= t) found = v;
    if (!found) throw new Error(`no version of ${rail} in force at ${t}`);
    return found;
  }

  versions(rail: string): readonly CalendarVersion[] {
    return this._byRail.get(rail) ?? [];
  }
}

export interface VersionDiff {
  readonly from: string;
  readonly to: string;
  readonly closedAdded: string[]; // were business days, now closed
  readonly closedRemoved: string[]; // were closed, now business days
  readonly cutoffChanged: boolean;
}

export function diffVersions(a: CalendarVersion, b: CalendarVersion): VersionDiff {
  const sa = new Set(a.holidays);
  const sb = new Set(b.holidays);
  return {
    from: a.version,
    to: b.version,
    closedAdded: [...sb].filter((d) => !sa.has(d)).sort(),
    closedRemoved: [...sa].filter((d) => !sb.has(d)).sort(),
    cutoffChanged: a.cutoffMinute !== b.cutoffMinute,
  };
}

/** A stored decision: an answer, when it was given, and the calendar behind it. */
export interface Decision {
  readonly id: string;
  readonly rail: string;
  readonly decidedAt: Instant;
  readonly calendarVersion: string;
  readonly date: string; // the business date or value date decided
}

export interface StaleFinding {
  readonly id: string;
  readonly used: string;
  readonly inForce: string;
}

/** Decisions that used a calendar other than the one in force when they were made. */
export function auditVersions(store: CalendarStore, decisions: readonly Decision[]): StaleFinding[] {
  const out: StaleFinding[] = [];
  for (const d of decisions) {
    const v = store.inForce(d.rail, d.decidedAt);
    if (v.version !== d.calendarVersion) out.push({ id: d.id, used: d.calendarVersion, inForce: v.version });
  }
  return out;
}

/** A future-dated item: a scheduled payment, a maturity, a promised delivery date. */
export interface DatedItem {
  readonly id: string;
  readonly rail: string;
  readonly date: string;
  readonly decidedAt: Instant;
  readonly calendarVersion: string;
}

export interface ImpactRow {
  readonly id: string;
  readonly date: string;
  readonly action: "re-plan" | "already-past";
}

/**
 * Items whose date became a closed day in the new version. Items whose date is
 * already behind `asOf`'s local date are reported, not moved: what happened,
 * happened (ADR-004).
 */
export function impactOf(diff: VersionDiff, items: readonly DatedItem[], asOfLocalDate: CivilDate): ImpactRow[] {
  const changed = new Set(diff.closedAdded);
  const out: ImpactRow[] = [];
  for (const it of items) {
    if (!changed.has(it.date) || it.calendarVersion !== diff.from) continue;
    const past = compareDate(parseDate(it.date), asOfLocalDate) < 0;
    out.push({ id: it.id, date: it.date, action: past ? "already-past" : "re-plan" });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
