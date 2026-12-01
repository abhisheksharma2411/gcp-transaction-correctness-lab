// Each control removes one mechanism. Its expected damage is declared here as
// data, before it is run. A control that damages more, or less, than declared
// fails the build.

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanAlarms, runMatrix, VARIANTS, type VariantName } from "../src/controls.ts";
import { PLANTS } from "../src/scenario.ts";

interface Declared {
  notNamed: string[]; // plants the variant fails to name correctly
  silent: string[]; // plants where the variant raises nothing at all
}

const ALL = PLANTS.map((p) => p.id);
const REAL = ALL.filter((id) => id !== "P3"); // P3 is timing: silence is the right answer

const DECLARED: Record<VariantName, Declared> = {
  FULL: { notNamed: [], silent: ["P3"] },
  IDENTITY: { notNamed: [], silent: ["P3"] },
  SUM_ONLY_PER_BANK: { notNamed: ALL, silent: ["P6", "P9"] },
  SUM_ONLY_PROGRAM: { notNamed: ALL, silent: ["P5", "P6", "P9"] },
  NO_OWNER_CHECK: { notNamed: ["P6", "P9"], silent: ["P3", "P6", "P9"] },
  BOOK_TRANSFERS: { notNamed: ["P5"], silent: ["P3"] },
  NO_AGEING: { notNamed: ["P4", "P5"], silent: ["P3", "P4", "P5"] },
};

const matrix = runMatrix();
const cells = (v: VariantName) => matrix.filter((c) => c.variant === v);

for (const v of Object.keys(VARIANTS) as VariantName[]) {
  test(`C-${v}: fails to name exactly ${JSON.stringify(DECLARED[v].notNamed)}`, () => {
    const notNamed = cells(v).filter((c) => !c.named).map((c) => c.plant);
    assert.deepEqual(notNamed, DECLARED[v].notNamed);
  });
  test(`C-${v}: stays silent on exactly ${JSON.stringify(DECLARED[v].silent)}`, () => {
    const silent = cells(v).filter((c) => !c.alarm).map((c) => c.plant);
    assert.deepEqual(silent, DECLARED[v].silent);
  });
  test(`C-${v}: raises nothing on the clean world`, () => {
    assert.equal(cleanAlarms(v), 0);
  });
}

test("C-guard: the identity variant reproduces the full reconciler cell for cell", () => {
  const full = cells("FULL").map((c) => [c.plant, c.alarm, c.named, c.breaksRaised]);
  const same = cells("IDENTITY").map((c) => [c.plant, c.alarm, c.named, c.breaksRaised]);
  assert.deepEqual(same, full);
});

test("C-guard: every single-mechanism control still names most plants (none is a blunt instrument)", () => {
  for (const v of ["NO_OWNER_CHECK", "BOOK_TRANSFERS", "NO_AGEING"] as VariantName[]) {
    const named = cells(v).filter((c) => c.named).length;
    assert.ok(named >= ALL.length - 2, `${v} named only ${named}`);
  }
});

test("C-guard: every real break is missed by at least one control (each mechanism is load-bearing for something)", () => {
  const singles: VariantName[] = ["NO_OWNER_CHECK", "BOOK_TRANSFERS", "NO_AGEING"];
  const missedBySingles = new Set(singles.flatMap((v) => DECLARED[v].notNamed));
  // Fee, interest, duplicate and unallocated cash are named by every single-mechanism control.
  // They depend on line matching, which only the sum-only baselines remove.
  assert.deepEqual([...missedBySingles].sort(), ["P4", "P5", "P6", "P9"]);
  for (const id of REAL) assert.ok(DECLARED.SUM_ONLY_PER_BANK.notNamed.includes(id));
});

test("C-headline: a sum-only check misses the offsetting pair that the full check names", () => {
  const sumOnly = matrix.find((c) => c.variant === "SUM_ONLY_PER_BANK" && c.plant === "P6");
  const full = matrix.find((c) => c.variant === "FULL" && c.plant === "P6");
  assert.ok(sumOnly && full);
  assert.equal(sumOnly.alarm, false);
  assert.equal(full.named, true);
});

test("C-headline: a sum-only check raises a false alarm on money that is merely in transit", () => {
  const sumOnly = matrix.find((c) => c.variant === "SUM_ONLY_PER_BANK" && c.plant === "P3");
  assert.ok(sumOnly);
  assert.equal(sumOnly.alarm, true);
});
