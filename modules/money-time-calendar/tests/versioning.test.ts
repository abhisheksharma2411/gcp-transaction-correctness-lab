// Calendar versions. A synthetic bank adds 18 June 2021 as a closed day on the
// evening of 17 June 2021 (the real law was approved that day).

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDate } from "../src/civil.ts";
import { juneteenth2021, BANK_STORE_VERSIONS } from "../src/scenarios.ts";
import { auditVersions, CalendarStore, diffVersions, impactOf, type DatedItem } from "../src/versioning.ts";
import { instant } from "../src/zones.ts";

const [V1, V2] = BANK_STORE_VERSIONS;

test("V01 the version in force is the latest published at or before the instant", () => {
  const s = new CalendarStore([V1, V2]);
  assert.equal(s.inForce("synthetic-bank", instant("2021-06-17T21:59Z")).version, "2021.1");
  assert.equal(s.inForce("synthetic-bank", instant("2021-06-17T22:00Z")).version, "2021.2");
  assert.throws(() => s.inForce("synthetic-bank", instant("2020-01-01T00:00Z")));
});

test("V02 versions are append-only and in publication order", () => {
  const s = new CalendarStore([V1]);
  assert.throws(() => s.publish(V1));
  assert.throws(() => s.publish({ ...V2, publishedAt: V1.publishedAt }));
});

test("V03 the diff names the one new closed day", () => {
  const d = diffVersions(V1, V2);
  assert.deepEqual(d.closedAdded, ["2021-06-18"]);
  assert.deepEqual(d.closedRemoved, []);
  assert.equal(d.cutoffChanged, false);
});

test("V04 impact: future items are re-planned, past ones only reported", () => {
  const d = diffVersions(V1, V2);
  const items: DatedItem[] = [
    { id: "a", rail: "synthetic-bank", date: "2021-06-18", decidedAt: 0, calendarVersion: "2021.1" },
    { id: "b", rail: "synthetic-bank", date: "2021-06-17", decidedAt: 0, calendarVersion: "2021.1" },
    { id: "c", rail: "synthetic-bank", date: "2021-06-18", decidedAt: 0, calendarVersion: "2021.2" },
  ];
  assert.deepEqual(impactOf(d, items, parseDate("2021-06-17")), [{ id: "a", date: "2021-06-18", action: "re-plan" }]);
  assert.deepEqual(impactOf(d, items, parseDate("2021-06-19")), [{ id: "a", date: "2021-06-18", action: "already-past" }]);
});

test("V05 Juneteenth scenario (simulated): 18 of 240 scheduled items need a new date", () => {
  const j = juneteenth2021();
  assert.equal(j.items, 240);
  assert.equal(j.itemsDatedJune18, 18);
  assert.deepEqual(j.impact, { rePlan: 18, alreadyPast: 0 });
});

test("V06 a service that loaded its calendar in the morning is caught by the version audit on every decision", () => {
  const j = juneteenth2021();
  assert.equal(j.decisions, 48);
  assert.equal(j.staleService.flaggedByVersionAudit, 48);
  assert.equal(j.staleService.differentAnswer, 46);
  assert.equal(j.correctService.flaggedByVersionAudit, 0);
});

test("V07 the audit flags a decision that names a version not yet published", () => {
  const s = new CalendarStore([V1, V2]);
  const f = auditVersions(s, [{ id: "x", rail: "synthetic-bank", decidedAt: instant("2021-06-17T12:00Z"), calendarVersion: "2021.2", date: "2021-06-21" }]);
  assert.deepEqual(f, [{ id: "x", used: "2021.2", inForce: "2021.1" }]);
});
