// Holiday rules and observance policies.
//
// A holiday is a rule (a fixed date or the n-th weekday of a month). Whether a
// rule closes a particular day depends on an observance policy, and two
// institutions can follow different policies for the same holiday. The two
// policies below are the ones the article discusses:
//
//   reserve-banks:  Saturday holiday -> open the Friday before; Sunday -> closed the Monday after
//                   (the footnotes to the Federal Reserve Financial Services holiday table)
//   federal-offices: Saturday holiday -> closed the Friday before; Sunday -> closed the Monday after
//                   (as in June 2021, when the federal government observed Juneteenth on Friday 18 June)

import { addDays, date, fmtDate, nthWeekday, weekday, type CivilDate, type IsoWeekday } from "./civil.ts";

export type HolidayRule =
  | { readonly name: string; readonly kind: "fixed"; readonly month: number; readonly day: number; readonly since?: number }
  | {
      readonly name: string;
      readonly kind: "nth-weekday";
      readonly month: number;
      readonly weekday: IsoWeekday;
      readonly nth: number;
      readonly since?: number;
    };

export type ObservancePolicy = "reserve-banks" | "federal-offices";

export const US_RULES: readonly HolidayRule[] = [
  { name: "New Year's Day", kind: "fixed", month: 1, day: 1 },
  { name: "Martin Luther King Jr. Day", kind: "nth-weekday", month: 1, weekday: 1, nth: 3 },
  { name: "Washington's Birthday", kind: "nth-weekday", month: 2, weekday: 1, nth: 3 },
  { name: "Memorial Day", kind: "nth-weekday", month: 5, weekday: 1, nth: -1 },
  { name: "Juneteenth National Independence Day", kind: "fixed", month: 6, day: 19, since: 2021 },
  { name: "Independence Day", kind: "fixed", month: 7, day: 4 },
  { name: "Labor Day", kind: "nth-weekday", month: 9, weekday: 1, nth: 1 },
  { name: "Columbus Day", kind: "nth-weekday", month: 10, weekday: 1, nth: 2 },
  { name: "Veterans Day", kind: "fixed", month: 11, day: 11 },
  { name: "Thanksgiving Day", kind: "nth-weekday", month: 11, weekday: 4, nth: 4 },
  { name: "Christmas Day", kind: "fixed", month: 12, day: 25 },
];

export function ruleDate(rule: HolidayRule, year: number): CivilDate {
  if (rule.kind === "fixed") return date(year, rule.month, rule.day);
  return nthWeekday(year, rule.month, rule.weekday, rule.nth);
}

/** The day an institution following `policy` is closed for a holiday, or null. */
export function observedClosure(policy: ObservancePolicy, holiday: CivilDate): CivilDate | null {
  const wd = weekday(holiday);
  if (wd === 7) return addDays(holiday, 1);
  if (wd === 6) return policy === "federal-offices" ? addDays(holiday, -1) : null;
  return holiday;
}

/**
 * Closed days for the given years. A closure is attributed to the year of the
 * holiday, not of the closed day: a Saturday 1 January under federal-offices
 * closes 31 December of the year before, and that day is returned too.
 */
export function closures(rules: readonly HolidayRule[], policy: ObservancePolicy, fromYear: number, toYear: number): string[] {
  const out: string[] = [];
  for (let y = fromYear; y <= toYear; y++) {
    for (const r of rules) {
      if (r.since !== undefined && y < r.since) continue;
      const c = observedClosure(policy, ruleDate(r, y));
      if (c) out.push(fmtDate(c));
    }
  }
  return out.sort();
}
