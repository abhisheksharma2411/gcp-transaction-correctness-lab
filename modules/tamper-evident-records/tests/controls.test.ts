// Negative controls through options: switch one verifier mechanism off and
// the named scenarios must change outcome, while the clean week stays clean.
// scripts/source-mutations.py does the same by editing the real source.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENARIOS } from "../src/scenarios.ts";
import { runScenario } from "../src/run.ts";
import type { VerifierOptions } from "../src/types.ts";

function outcome(id: string, opt: VerifierOptions): string {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return runScenario(s, opt).outcomes.verifier;
}

function counts(id: string, opt: VerifierOptions): Record<string, number> {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return runScenario(s, opt).counts as Record<string, number>;
}

test("C-CHAIN: without the chain, D1 is still named, by the index alone", () => {
  assert.deepEqual(counts("D1", { skipChain: true }), { REPLACED: 1 });
});

test("C-INDEX: without the index, D1 is still named by the chain, and D2 goes silent", () => {
  assert.deepEqual(counts("D1", { skipIndex: true }), { ALTERED: 1 });
  assert.equal(outcome("D2", { skipIndex: true }), "silent");
});

test("C-BOTH: without chain and index, a versioned overwrite is invisible", () => {
  assert.equal(outcome("D1", { skipChain: true, skipIndex: true }), "silent");
  assert.equal(outcome("D6", { skipChain: true, skipIndex: true }), "flagged");
});

test("C-RANGE: without the manifest range, an injected record is silent", () => {
  assert.equal(outcome("D5", { skipManifestRange: true }), "silent");
});

test("C-ABSENCE: trusting absence silences every loss", () => {
  for (const id of ["D4", "D7", "H2"]) assert.equal(outcome(id, { trustAbsence: true }), "silent", id);
  assert.equal(outcome("D3", { trustAbsence: true }), "flagged");
  assert.deepEqual(counts("E2", { trustAbsence: true }), { NOTIFICATIONS_OFF: 1 });
});

test("C-HOLDS: without the hold register, an unapplied hold is silent", () => {
  assert.equal(outcome("H3", { skipHoldRegister: true }), "silent");
});

test("C-guard: no control makes the clean week or a refused tamper noisy", () => {
  const opts: VerifierOptions[] = [{ skipChain: true }, { skipIndex: true }, { skipManifestRange: true },
    { trustAbsence: true }, { skipHoldRegister: true }];
  for (const o of opts) for (const id of ["C0", "R1", "R2", "R7", "E1"]) {
    assert.equal(outcome(id, o), "silent", `${id} ${JSON.stringify(o)}`);
  }
});

test("C-baselines: the three simpler checks name no planted record in any scenario", () => {
  for (const s of SCENARIOS) {
    const r = runScenario(s);
    for (const k of ["lockOnly", "countOnly", "checksumOnly"] as const) assert.notEqual(r.outcomes[k], "named", `${s.id} ${k}`);
  }
});
