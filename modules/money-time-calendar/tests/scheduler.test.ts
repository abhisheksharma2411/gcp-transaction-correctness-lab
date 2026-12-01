// One year of a daily interest accrual, in New York, under three schedules, two
// models of what a scheduler does on a daylight-saving night, and three
// handlers. Effects are counted per day by auditPeriods, which does not use any
// handler's ledger.

import { test } from "node:test";
import assert from "node:assert/strict";
import { accrualYear, doubleFireNight } from "../src/scenarios.ts";

const rows = accrualYear();
const row = (schedule: string, model: string, handler: string) => {
  const r = rows.find((x) => x.schedule === schedule && x.model === model && x.handler === handler);
  if (!r) throw new Error(`no row ${schedule} ${model} ${handler}`);
  return r.audit;
};

test("S01 the night the clocks go back, a 01:30 New York job gets two different schedule-time headers", () => {
  const n = doubleFireNight();
  assert.equal(n.length, 2);
  assert.notEqual(n[0].scheduleTimeHeader, n[1].scheduleTimeHeader);
  assert.equal(n[0].naivePeriod, n[1].naivePeriod);
});

test("S02 naive handler on 01:30 local, worst model: 6 November accrued twice, plus every retry", () => {
  const a = row("01:30 America/New_York", "twice-and-skip", "naive");
  assert.deepEqual(a.duplicated, ["2027-02-10", "2027-06-30", "2027-10-28", "2027-11-06"]);
  assert.deepEqual(a.missing, []);
});

test("S03 header de-duplication stops retries but not the daylight-saving double run", () => {
  const a = row("01:30 America/New_York", "twice-and-skip", "header-dedupe");
  assert.deepEqual(a.duplicated, ["2027-11-06"]);
});

test("S04 02:30 local, worst model: 13 March is never accrued by naive or header-dedupe", () => {
  assert.deepEqual(row("02:30 America/New_York", "twice-and-skip", "naive").missing, ["2027-03-13"]);
  assert.deepEqual(row("02:30 America/New_York", "twice-and-skip", "header-dedupe").missing, ["2027-03-13"]);
});

test("S05 period ledger: every day exactly once, in every schedule and both models", () => {
  for (const r of rows.filter((x) => x.handler === "period-ledger")) {
    assert.equal(r.audit.expected, 363, r.schedule);
    assert.deepEqual(r.audit.missing, [], `${r.schedule} ${r.model}`);
    assert.deepEqual(r.audit.duplicated, [], `${r.schedule} ${r.model}`);
  }
});

test("S06 period ledger on 02:30 local, worst model: 13 March is caught up a day late", () => {
  assert.deepEqual(row("02:30 America/New_York", "twice-and-skip", "period-ledger").late, ["2027-03-13"]);
  assert.deepEqual(row("07:30 UTC", "twice-and-skip", "period-ledger").late, []);
});

test("S07 kindest model: no daylight-saving damage at all, only retries", () => {
  for (const s of ["01:30 America/New_York", "02:30 America/New_York"]) {
    assert.deepEqual(row(s, "once-and-shift", "header-dedupe").duplicated, []);
    assert.deepEqual(row(s, "once-and-shift", "header-dedupe").missing, []);
  }
});

test("S08 a UTC schedule alone does not make a naive handler safe: retries still double", () => {
  assert.equal(row("07:30 UTC", "twice-and-skip", "naive").duplicated.length, 3);
});
