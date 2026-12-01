// Business calendars, holiday rules, and the cut-off. The holiday rules are
// checked against a real published table: the Federal Reserve Financial
// Services holiday schedule for 2026-2030.

import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtDate, parseDate } from "../src/civil.ts";
import { addBusinessDays, businessDateOf, cutoffInstant, isBusinessDay, lastClosedBusinessDate } from "../src/calendar.ts";
import { closures, observedClosure, US_RULES } from "../src/holidays.ts";
import { rng } from "../src/prng.ts";
import { checkPublishedTable, cutoffExample, policyDisagreements, RAIL_2027 } from "../src/scenarios.ts";
import { fmtInstant, instant } from "../src/zones.ts";

test("K01 published table: every footnote mark agrees with the weekday the module computes", () => {
  const c = checkPublishedTable();
  assert.equal(c.cells, 55);
  assert.equal(c.marksAgreeWithWeekday, 55);
});

test("K02 published table: the eleven rules reproduce all 55 printed dates", () => {
  assert.equal(checkPublishedTable().rulesReproduceDates, 55);
});

test("K03 published table: the reserve-banks policy reproduces the 50 closed days", () => {
  const c = checkPublishedTable();
  assert.equal(c.closuresGenerated, 50);
  assert.equal(c.closuresFromTable, 50);
  assert.equal(c.closuresEqual, true);
  assert.deepEqual(c.disagreements, []);
});

test("K04 Juneteenth 2021 fell on a Saturday: federal offices closed Friday 18 June, reserve banks open", () => {
  const h = parseDate("2021-06-19");
  assert.equal(fmtDate(observedClosure("federal-offices", h) ?? h), "2021-06-18");
  assert.equal(observedClosure("reserve-banks", h), null);
});

test("K05 the two policies disagree on nine days in 2021-2030, two of them in the year before the holiday", () => {
  const d = policyDisagreements();
  assert.equal(d.length, 9);
  assert.ok(d.some((x) => x.falls === "2028-01-01" && x.federalOfficesClosed === "2027-12-31"));
  assert.ok(d.some((x) => x.falls === "2022-01-01" && x.federalOfficesClosed === "2021-12-31"));
  assert.ok(closures(US_RULES, "federal-offices", 2028, 2028).includes("2027-12-31"));
});

test("K06 Juneteenth is not a rule before 2021", () => {
  assert.ok(!closures(US_RULES, "reserve-banks", 2020, 2020).some((d) => d.startsWith("2020-06-19")));
  assert.ok(closures(US_RULES, "reserve-banks", 2022, 2022).includes("2022-06-20")); // Sunday -> Monday
});

test("K07 cut-off worked example (simulated): 16:50 New York is next-day in March whatever the offset", () => {
  const rows = Object.fromEntries(cutoffExample().map((r) => [r.id, r]));
  assert.equal(rows.W1.businessDate, "2027-03-12");
  assert.equal(rows.W2.businessDate, "2027-03-15");
  assert.equal(rows.S1.businessDate, "2027-03-15");
  assert.equal(rows.S2.businessDate, "2027-03-16");
  assert.equal(rows.S3.businessDate, "2027-03-16");
  assert.equal(rows.H1.businessDate, "2027-06-21");
});

test("K08 the cut-off instant moves by an hour when New York changes offset", () => {
  assert.equal(fmtInstant(cutoffInstant(RAIL_2027, parseDate("2027-03-12"))), "2027-03-12T21:45:00Z");
  assert.equal(fmtInstant(cutoffInstant(RAIL_2027, parseDate("2027-03-15"))), "2027-03-15T20:45:00Z");
});

test("K09 business days: 18 June 2027 is open on the reserve-banks calendar, 5 July 2027 is closed", () => {
  assert.equal(isBusinessDay(RAIL_2027, parseDate("2027-06-18")), true);
  assert.equal(isBusinessDay(RAIL_2027, parseDate("2027-07-05")), false);
  assert.equal(fmtDate(addBusinessDays(RAIL_2027, parseDate("2027-07-02"), 1)), "2027-07-06");
});

test("K10 property (seed 11, 3,000 instants): business dates never go backwards as time moves forward", () => {
  const r = rng(11);
  const lo = instant("2026-01-01T00:00Z");
  const ts = Array.from({ length: 3000 }, () => lo + r.int(0, 3 * 365 * 24 * 60) * 60_000).sort((a, b) => a - b);
  let prev = "";
  for (const t of ts) {
    const a = businessDateOf(RAIL_2027, t);
    const d = fmtDate(a.businessDate);
    assert.ok(isBusinessDay(RAIL_2027, a.businessDate), `${fmtInstant(t)} -> closed day ${d}`);
    assert.ok(d >= prev, `${fmtInstant(t)} went back to ${d}`);
    prev = d;
  }
});

test("K11 a close at 06:00 UTC on Monday 15 March 2027 may close Friday 12 March, not later", () => {
  assert.equal(fmtDate(lastClosedBusinessDate(RAIL_2027, instant("2027-03-15T06:00Z"))), "2027-03-12");
  assert.equal(fmtDate(lastClosedBusinessDate(RAIL_2027, instant("2027-03-15T20:45Z"))), "2027-03-15");
});
