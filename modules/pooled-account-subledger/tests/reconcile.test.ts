import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcileDay, reconcileWeek } from "../src/reconcile.ts";
import { meetsExpectation, VARIANTS } from "../src/controls.ts";
import { allPlantedRecords, buildRecords, CLEAN_EVENTS, cleanRecords, plantedRecords, PLANTS } from "../src/scenario.ts";
import type { BreakCause, Records } from "../src/types.ts";

test("R01 clean world reconciles, and the verdict is earned: lines, postings and owners were examined", () => {
  const w = reconcileWeek(cleanRecords());
  assert.equal(w.verdict, "RECONCILED");
  assert.equal(w.breaks.length, 0);
  const last = w.days[w.days.length - 1];
  assert.ok(last.bankDays.every((b) => b.linesExamined > 0 && b.postingsExamined > 0));
  assert.equal(last.ownersExamined, 6);
});

test("R02 a reconciliation that examined nothing is INCONCLUSIVE, not RECONCILED", () => {
  const empty: Records = {
    calendar: ["2026-03-02"],
    opening: [],
    statements: [
      { bankId: "bank-a", day: "2026-03-02", openingMinor: 0, closingMinor: 0, lines: [] },
      { bankId: "bank-b", day: "2026-03-02", openingMinor: 0, closingMinor: 0, lines: [] },
    ],
    postings: [],
    programItems: [],
    programBalances: [],
  };
  const w = reconcileWeek(empty);
  assert.equal(w.breaks.length, 0);
  assert.equal(w.verdict, "INCONCLUSIVE");
});

for (const p of PLANTS) {
  test(`R03 ${p.id} on its own is found and named: ${p.title}`, () => {
    const w = reconcileWeek(plantedRecords([p.id]));
    assert.ok(meetsExpectation(w, p.expect), JSON.stringify(w.breaks));
    // ...and nothing else. Without this line, removing the cash check's duplicate
    // detection left P7 green here: the owner check still named the duplicate,
    // and the stray STALE_IN_TRANSIT it caused went unasserted.
    assert.equal(w.breaks.length, p.expect.type === "break" ? 1 : 0, JSON.stringify(w.breaks.map((b) => b.cause)));
  });
}

test("R04 all nine plants together: exactly the eight expected breaks, and nothing else", () => {
  const w = reconcileWeek(allPlantedRecords());
  const expectedBreaks = PLANTS.filter((p) => p.expect.type === "break");
  assert.equal(w.breaks.length, expectedBreaks.length, JSON.stringify(w.breaks.map((b) => b.cause)));
  for (const p of PLANTS) assert.ok(meetsExpectation(w, p.expect), `${p.id} not met together with the others`);
});

test("R05 every bank-day leaves a zero residual: each difference is fully itemised", () => {
  const w = reconcileWeek(allPlantedRecords());
  for (const d of w.days) for (const b of d.bankDays) assert.equal(b.residualMinor, 0, `${b.bankId} ${d.day}`);
});

test("R06 worked example: bank-a at the close of 2026-03-04", () => {
  const d = reconcileDay(allPlantedRecords(), "2026-03-04");
  const a = d.bankDays.find((b) => b.bankId === "bank-a");
  assert.ok(a);
  assert.equal(a.statedClosingMinor, 512_500);
  assert.equal(a.ledgerTotalMinor, 487_000);
  assert.equal(a.differenceMinor, 25_500);
  const causes = d.breaks.filter((b) => b.banks.includes("bank-a")).map((b) => b.cause).sort();
  assert.deepEqual(causes, ["FEE_NOT_ALLOCATED", "STALE_IN_TRANSIT"]);
  const open = d.timing.filter((t) => t.bankId === "bank-a").map((t) => `${t.ref}:${t.ageDays}`);
  assert.deepEqual(open, ["mv-u03-0303:1"]);
});

test("R07 a dropped statement line becomes UNEXPLAINED_RESIDUAL, never silence", () => {
  const r = buildRecords(CLEAN_EVENTS);
  const s = r.statements.find((x) => x.bankId === "bank-b" && x.day === "2026-03-03");
  assert.ok(s);
  s.lines = []; // the deposit line is lost, the bank's closing figure is not
  const d = reconcileDay(r, "2026-03-03");
  const residual = d.breaks.find((b) => b.cause === "UNEXPLAINED_RESIDUAL");
  assert.ok(residual, JSON.stringify(d.breaks));
  assert.deepEqual(residual.banks, ["bank-b"]);
  assert.equal(residual.amountMinor, 40_000);
});

test("R08 a duplicate posting is seen by both checks and reported once", () => {
  const w = reconcileWeek(plantedRecords(["P7"]));
  const dup = w.breaks.filter((b) => b.cause === "DUPLICATE_POSTING");
  assert.equal(dup.length, 1);
  assert.deepEqual(dup[0].seenBy, ["cash", "owner"]);
});

test("R09 the misattributed pair is invisible to the cash check and visible only to the owner check", () => {
  const w = reconcileWeek(plantedRecords(["P6"]));
  for (const d of w.days) for (const b of d.bankDays) assert.equal(b.differenceMinor, 0, `${b.bankId} ${d.day}`);
  assert.deepEqual(w.breaks.map((b) => b.seenBy.join("+")), ["owner"]);
});

test("R10 an unfunded move nets to zero across banks and is visible per bank", () => {
  const d = reconcileDay(plantedRecords(["P5"]), "2026-03-06");
  const a = d.bankDays.find((b) => b.bankId === "bank-a");
  const b = d.bankDays.find((x) => x.bankId === "bank-b");
  assert.ok(a && b);
  assert.equal(a.differenceMinor, 40_000);
  assert.equal(b.differenceMinor, -40_000);
  assert.equal(a.differenceMinor + b.differenceMinor, 0);
});

test("R11 the timing item is open on the day it was posted and gone the day the cash lands", () => {
  const w = reconcileWeek(plantedRecords(["P3"]));
  const open = w.days.map((d) => d.timing.filter((t) => t.ref === "ach-u01-0303").length);
  assert.deepEqual(open, [0, 1, 0, 0, 0]);
});

test("R12 determinism: two runs produce identical output", () => {
  const a = JSON.stringify(reconcileWeek(allPlantedRecords()));
  const b = JSON.stringify(reconcileWeek(allPlantedRecords()));
  assert.equal(a, b);
});

test("R13 a day outside the calendar is refused rather than guessed", () => {
  assert.throws(() => reconcileDay(cleanRecords(), "2026-03-07"), /not in the business calendar/);
});

// Every cause the reconciler can raise must be raised by at least one fixture.
// A detector that nothing triggers is untested code that reads like coverage.
// The first run of this check found three such causes; R14 now drives each one.

function onDay(r: Records, bankId: "bank-a" | "bank-b", day: string) {
  const s = r.statements.find((x) => x.bankId === bankId && x.day === day);
  assert.ok(s, `${bankId} ${day}`);
  return s;
}

const R14_FIXTURES: Record<"BANK_ONLY_ITEM" | "LEDGER_ONLY_FOR_OWNER" | "OWNER_UNEXPLAINED", () => Records> = {
  // A cheque leaves the pooled account and nobody posted it to an owner.
  BANK_ONLY_ITEM: () => {
    const r = cleanRecords();
    const s = onDay(r, "bank-a", "2026-03-03");
    s.lines.push({ bankId: "bank-a", day: "2026-03-03", ref: "chq-0303", kind: "WITHDRAWAL", amountMinor: -5_000 });
    s.closingMinor -= 5_000;
    return r;
  },
  // Cash arrived and the subledger credited u01, but the app never showed it.
  LEDGER_ONLY_FOR_OWNER: () => {
    const r = cleanRecords();
    const s = onDay(r, "bank-a", "2026-03-03");
    s.lines.push({ bankId: "bank-a", day: "2026-03-03", ref: "dep-u01-x", kind: "DEPOSIT", amountMinor: 10_000 });
    s.closingMinor += 10_000;
    r.postings.push({ postingId: "x-1", beneficiaryId: "u01", bankId: "bank-a", day: "2026-03-03", kind: "DEPOSIT", ref: "dep-u01-x", amountMinor: 10_000 });
    return r;
  },
  // The app shows u01 ten more than the subledger, with no item to explain it.
  OWNER_UNEXPLAINED: () => {
    const r = cleanRecords();
    const b = r.programBalances.find((x) => x.beneficiaryId === "u01" && x.day === "2026-03-03");
    assert.ok(b);
    b.balanceMinor += 1_000;
    return r;
  },
};

for (const [cause, make] of Object.entries(R14_FIXTURES)) {
  test(`R14 ${cause} fires, alone, with a zero residual`, () => {
    const d = reconcileDay(make(), "2026-03-03");
    assert.deepEqual(d.breaks.map((b) => b.cause), [cause]);
    for (const b of d.bankDays) assert.equal(b.residualMinor, 0, b.bankId);
  });
}

test("R15 every BreakCause is raised by at least one fixture in this suite", () => {
  // Typed as a full Record so that adding a cause to types.ts without a fixture
  // fails the typecheck, not just this test.
  const seen: Record<BreakCause, boolean> = {
    FEE_NOT_ALLOCATED: false, INTEREST_NOT_ALLOCATED: false, UNALLOCATED_CASH: false, BANK_ONLY_ITEM: false,
    STALE_IN_TRANSIT: false, CROSS_BANK_MOVE_UNFUNDED: false, DUPLICATE_POSTING: false, MISATTRIBUTED: false,
    PROGRAM_ONLY_ITEM: false, LEDGER_ONLY_FOR_OWNER: false, UNEXPLAINED_RESIDUAL: false, OWNER_UNEXPLAINED: false,
    UNEXPLAINED_DIFFERENCE: false,
  };
  const mark = (bs: { cause: BreakCause }[]) => bs.forEach((b) => (seen[b.cause] = true));
  mark(reconcileWeek(allPlantedRecords()).breaks);
  mark(reconcileWeek(allPlantedRecords(), VARIANTS.SUM_ONLY_PER_BANK.options).breaks);
  for (const make of Object.values(R14_FIXTURES)) mark(reconcileDay(make(), "2026-03-03").breaks);
  const r = buildRecords(CLEAN_EVENTS);
  onDay(r, "bank-b", "2026-03-03").lines = [];
  mark(reconcileDay(r, "2026-03-03").breaks);
  const never = Object.entries(seen).filter(([, v]) => !v).map(([k]) => k);
  assert.deepEqual(never, []);
});
