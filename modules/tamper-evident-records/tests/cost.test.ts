// The cost model against hand-computed values. The literals below were worked
// out on paper from 20 GiB a day, 365.25 days a year and the list prices in
// src/cost.ts; they do not call the functions they check.

import { test } from "node:test";
import assert from "node:assert/strict";
import { STRATEGIES, costTable, heldGiB } from "../src/cost.ts";

test("K01 six years of 20 GiB a day is 43,830 GiB", () => {
  const s = STRATEGIES.find((x) => x.id === "S2");
  assert.ok(s);
  assert.equal(heldGiB(20, s, 6), 43_830);
  assert.equal(heldGiB(20, s, 8), 43_830, "after six years, deletion keeps pace with arrival");
});

test("K02 steady-state monthly storage: Standard $876.60, Archive $52.60, split Archive $39.45", () => {
  const rows = costTable(20);
  const y6 = Object.fromEntries(rows.map((r) => [r.strategy, r.byYear[5].monthlyUsd]));
  assert.deepEqual(y6, { S1: 876.6, S2: 52.6, S3: 39.45 });
});

test("K03 the split holds half the volume for three years: 32,872.5 GiB at year six", () => {
  const s = STRATEGIES.find((x) => x.id === "S3");
  assert.ok(s);
  assert.equal(heldGiB(20, s, 6), 32_872.5);
});
