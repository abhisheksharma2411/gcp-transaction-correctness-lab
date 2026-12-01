// The property suite against the correct implementation and five planted bugs.
// Which properties catch which bug is declared here before the run. A bug caught
// by more, or fewer, properties than declared fails the build.
//
// Fixed seed throughout: SEED = 20240229.

import { test } from "node:test";
import assert from "node:assert/strict";
import { IMPLS, IMPL_NAMES, type ImplName } from "../src/impls.ts";
import { countLeapDays, edgeReachesCutoff, PROPERTIES, runProperty, type PropertyId } from "../src/properties.ts";

const SEED = 20240229;
const N = 1000;

const DECLARED_EDGE: Record<ImplName, PropertyId[]> = {
  correct: [],
  "B1-add-one-to-year": ["P1"],
  "B2-date-rollover": ["P1", "P2"],
  "B3-wall-clock-batch": ["P4"],
  "B4-fixed-offset-cutoff": ["P3", "P5a"],
  "B5-stale-holiday-table": ["P5a", "P5b"],
};

function caughtBy(name: ImplName, mode: "uniform" | "edge", seed: number, n: number): PropertyId[] {
  return PROPERTIES.filter((p) => runProperty(p, IMPLS[name], seed, n, mode).failures > 0).map((p) => p.id);
}

for (const name of IMPL_NAMES) {
  test(`Q-${name}: edge generator, ${N} cases, caught by exactly ${JSON.stringify(DECLARED_EDGE[name])}`, () => {
    assert.deepEqual(caughtBy(name, "edge", SEED, N), DECLARED_EDGE[name]);
  });
}

test("Q-correct: passes every property, both generators, 5,000 cases each", () => {
  for (const mode of ["uniform", "edge"] as const) {
    for (const p of PROPERTIES) {
      const r = runProperty(p, IMPLS.correct, SEED + 1, 5000, mode);
      assert.equal(r.failures, 0, `${p.id} ${mode}: ${r.counterexample}`);
    }
  }
});

function seedsFinding(name: ImplName, pid: PropertyId, mode: "uniform" | "edge", n: number): number {
  const p = PROPERTIES.find((x) => x.id === pid);
  if (!p) throw new Error(pid);
  let found = 0;
  for (let s = 1; s <= 200; s++) if (runProperty(p, IMPLS[name], s, n, mode, true).firstFailure !== null) found++;
  return found;
}

test("Q-uniform: of 200 seeds at 1,000 cases, uniform generation finds the leap-day bug in 84, edge in 200", () => {
  assert.equal(seedsFinding("B1-add-one-to-year", "P1", "uniform", N), 84);
  assert.equal(seedsFinding("B1-add-one-to-year", "P1", "edge", N), 200);
});

test("Q-uniform: of 200 seeds at 1,000 cases, uniform generation finds the daylight-saving batch bug in 89, edge in 200", () => {
  assert.equal(seedsFinding("B3-wall-clock-batch", "P4", "uniform", N), 89);
  assert.equal(seedsFinding("B3-wall-clock-batch", "P4", "edge", N), 200);
});

test("Q-counterexample: the first B1 failure names a 29 February", () => {
  const r = runProperty(PROPERTIES[0], IMPLS["B1-add-one-to-year"], SEED, N, "edge");
  assert.match(r.counterexample ?? "", /-02-29 \+ \d+y = \d+-2-29 \(not a date\)/);
});

test("Q-harness: the edge generator produces 29 February often and the uniform one rarely", () => {
  assert.ok(countLeapDays(SEED, 10000, "edge") > 300);
  assert.ok(countLeapDays(SEED, 10000, "uniform") < 30);
});

test("Q-harness: the edge generator reaches the cut-off minute", () => {
  assert.ok(edgeReachesCutoff(SEED, 2000) > 400);
});

test("Q-harness: a property that always fails is reported as failing every case", () => {
  const always = { ...PROPERTIES[0], run: () => "always" };
  const r = runProperty(always, IMPLS.correct, SEED, 50, "edge");
  assert.equal(r.failures, 50);
  assert.equal(r.firstFailure, 1);
});

test("Q-harness: same seed, same counterexample (determinism)", () => {
  const a = runProperty(PROPERTIES[3], IMPLS["B3-wall-clock-batch"], SEED, N, "edge");
  const b = runProperty(PROPERTIES[3], IMPLS["B3-wall-clock-batch"], SEED, N, "edge");
  assert.deepEqual(a, b);
});
