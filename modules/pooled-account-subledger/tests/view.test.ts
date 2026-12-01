import { test } from "node:test";
import assert from "node:assert/strict";
import { bankView, ownersAt } from "../src/view.ts";
import { reconcileDay } from "../src/reconcile.ts";
import { allPlantedRecords, cleanRecords } from "../src/scenario.ts";

const LAST = "2026-03-06";

test("V01 a bank's view lists only owners whose money that bank holds", () => {
  const r = cleanRecords();
  const view = bankView(r, "bank-a", LAST);
  const allowed = ownersAt(r, "bank-a");
  assert.ok(view.length > 0);
  for (const row of view) assert.ok(allowed.has(row.ownerId), `${row.ownerId} is not a bank-a owner`);
  assert.deepEqual(view.map((v) => v.ownerId), ["u01", "u02", "u03"]);
});

test("V02 negative control: an unfiltered view leaks the other bank's owners", () => {
  const r = cleanRecords();
  const leaky = bankView(r, "bank-a", LAST, false);
  const allowed = ownersAt(r, "bank-a");
  assert.ok(leaky.some((row) => !allowed.has(row.ownerId)), "the control did not leak, so V01 proves nothing");
});

test("V03 the view total is the subledger total at that bank, computed by separate code", () => {
  const r = allPlantedRecords();
  for (const bankId of ["bank-a", "bank-b"] as const) {
    const total = bankView(r, bankId, LAST).reduce((s, row) => s + row.currentBalanceMinor, 0);
    const day = reconcileDay(r, LAST).bankDays.find((b) => b.bankId === bankId);
    assert.ok(day);
    assert.equal(total, day.ledgerTotalMinor);
  }
});

test("V04 an owner moved between banks appears in both views, with the ledger's split", () => {
  const r = allPlantedRecords();
  const a = bankView(r, "bank-a", LAST).find((v) => v.ownerId === "u03");
  const b = bankView(r, "bank-b", LAST).find((v) => v.ownerId === "u03");
  assert.equal(a?.currentBalanceMinor, 210_000);
  assert.equal(b?.currentBalanceMinor, 40_000);
});

test("V05 the view is a record of what the ledger says, not proof the cash is there", () => {
  // bank-b's view adds up to its subledger; the bank's own statement says something else.
  const r = allPlantedRecords();
  const day = reconcileDay(r, LAST).bankDays.find((b) => b.bankId === "bank-b");
  assert.ok(day);
  assert.notEqual(day.differenceMinor, 0);
});
