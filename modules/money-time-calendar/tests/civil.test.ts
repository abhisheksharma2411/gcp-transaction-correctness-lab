// Civil dates. The day-number functions are checked against JavaScript Date for
// every day from 1900 to 2199, which shares no code with the Hinnant algorithm.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addMonths,
  addYears,
  civilFromDays,
  daysFromCivil,
  daysInMonth,
  fmtDate,
  isLeapYear,
  isValidDate,
  nthWeekday,
  parseDate,
  weekday,
} from "../src/civil.ts";
import { oracleAddMonths } from "../src/oracle.ts";

test("D01 leap years: 2000 and 2024 are, 1900 and 2100 are not", () => {
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2100), false);
  assert.equal(daysInMonth(2100, 2), 28);
  assert.equal(daysInMonth(2000, 2), 29);
});

test("D02 every day 1900-2199: day numbers, dates and weekdays agree with Date", () => {
  const lo = daysFromCivil({ y: 1900, m: 1, d: 1 });
  const hi = daysFromCivil({ y: 2199, m: 12, d: 31 });
  for (let n = lo; n <= hi; n++) {
    const c = civilFromDays(n);
    const ms = Date.UTC(2000, 0, 1);
    const t = new Date(ms);
    t.setUTCFullYear(c.y, c.m - 1, c.d);
    if (Math.round(t.getTime() / 86_400_000) !== n) assert.fail(`day ${n} -> ${fmtDate(c)}`);
    if (daysFromCivil(c) !== n) assert.fail(`round trip ${n}`);
    const iso = t.getUTCDay() === 0 ? 7 : t.getUTCDay();
    if (weekday(c) !== iso) assert.fail(`weekday ${fmtDate(c)}`);
    if (!isValidDate(c)) assert.fail(`invalid ${fmtDate(c)}`);
  }
});

test("D03 the Azure date: 29 February 2012 plus one year is 28 February 2013", () => {
  assert.equal(fmtDate(addYears(parseDate("2012-02-29"), 1)), "2013-02-28");
  assert.equal(isValidDate({ y: 2013, m: 2, d: 29 }), false);
});

test("D04 month arithmetic clamps to the month's last day", () => {
  assert.equal(fmtDate(addMonths(parseDate("2024-01-31"), 1)), "2024-02-29");
  assert.equal(fmtDate(addMonths(parseDate("2023-01-31"), 1)), "2023-02-28");
  assert.equal(fmtDate(addMonths(parseDate("2023-03-31"), 6)), "2023-09-30");
  assert.equal(fmtDate(addYears(parseDate("2096-02-29"), 4)), "2100-02-28");
  assert.equal(fmtDate(addYears(parseDate("1996-02-29"), 4)), "2000-02-29");
});

test("D05 addMonths agrees with the Date-based oracle for every start day of 2023-2025 and every n to 48", () => {
  const lo = daysFromCivil({ y: 2023, m: 1, d: 1 });
  const hi = daysFromCivil({ y: 2025, m: 12, d: 31 });
  for (let n = lo; n <= hi; n++) {
    const c = civilFromDays(n);
    for (let k = 0; k <= 48; k++) {
      const a = addMonths(c, k);
      const b = oracleAddMonths(c, k);
      if (a.y !== b.y || a.m !== b.m || a.d !== b.d) assert.fail(`${fmtDate(c)} + ${k}m`);
    }
  }
});

test("D06 n-th weekday: US daylight saving 2027 starts 14 March, ends 7 November", () => {
  assert.equal(fmtDate(nthWeekday(2027, 3, 7, 2)), "2027-03-14");
  assert.equal(fmtDate(nthWeekday(2027, 11, 7, 1)), "2027-11-07");
  assert.equal(fmtDate(nthWeekday(2024, 5, 1, -1)), "2024-05-27");
});

test("D07 parseDate refuses a date that does not exist", () => {
  assert.throws(() => parseDate("2025-02-29"), RangeError);
  assert.throws(() => parseDate("2100-02-29"), RangeError);
  assert.equal(fmtDate(parseDate("2000-02-29")), "2000-02-29");
});
