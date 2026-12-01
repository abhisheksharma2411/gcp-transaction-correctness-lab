// The corpus-level claims the article makes, asserted against the same code
// that writes results/.

import { test } from "node:test";
import assert from "node:assert/strict";
import { detectorLostValues, runScenario, summarise, type ScenarioName } from "../src/experiment.ts";
import { isTextLoss } from "../src/detect.ts";

const NAMES: ScenarioName[] = ["LEGACY", "CORE", "LEGACY_DEFECT"];
const runs = Object.fromEntries(NAMES.map((n) => [n, runScenario(n)])) as Record<ScenarioName, ReturnType<typeof runScenario>>;
const sums = Object.fromEntries(NAMES.map((n) => [n, summarise(n, runs[n])])) as Record<ScenarioName, ReturnType<typeof summarise>>;
const det = (n: ScenarioName, d: string) => {
  const x = sums[n].detectors.find((y) => y.detector === d);
  if (!x) throw new Error(d);
  return x;
};

test("E01 the independent oracle agrees with the detector on every message, in every scenario", () => {
  for (const n of NAMES) {
    for (const r of runs[n]) assert.deepEqual(detectorLostValues(r.findings), r.oracleLost, `${n} ${r.spec.id}`);
  }
});

test("E02 the round-trip detector names every text loss and raises no false alarm", () => {
  for (const n of NAMES) {
    const d = det(n, "ROUND_TRIP");
    assert.equal(d.lossesNamed, sums[n].textLossInstances, n);
    assert.equal(d.messagesWithLossFlagged, sums[n].messagesWithTextLoss, n);
    assert.equal(d.falseAlarms, 0, n);
    assert.ok(sums[n].textLossInstances > 0, n);
  }
});

test("E03 neither policy accepts a message with an unrecorded text loss", () => {
  for (const n of NAMES) {
    for (const p of sums[n].policies.filter((x) => x.policy !== "CODE_ONLY")) {
      assert.equal(p.silentLossInstances, 0, `${n} ${p.policy}`);
    }
  }
});

test("E04 target schema validity flags nothing: the mapper always produces a valid target", () => {
  for (const n of NAMES) {
    const d = det(n, "SCHEMA_VALID");
    assert.equal(d.messagesWithLossFlagged, 0, n);
    assert.equal(d.lossesNamed, 0, n);
  }
});

test("E05 the translator's self-report names no field, and misses the defective mapper's losses", () => {
  assert.equal(det("LEGACY", "SELF_REPORT").lossesNamed, 0);
  assert.equal(det("LEGACY", "SELF_REPORT").messagesWithLossFlagged, sums.LEGACY.messagesWithTextLoss);
  const missed = runs.LEGACY_DEFECT.filter((r) => r.mapped.selfReport === "TROK" && r.findings.some(isTextLoss));
  assert.ok(missed.length > 0);
  assert.ok(det("LEGACY_DEFECT", "SELF_REPORT").messagesWithLossFlagged < sums.LEGACY_DEFECT.messagesWithTextLoss);
});

test("E06 the '+' marker sees cuts but not drops, and cannot exist in the internal table", () => {
  const d = det("LEGACY", "PLUS_MARKER");
  assert.ok(d.lossesNamed < sums.LEGACY.textLossInstances);
  assert.ok(d.falseAlarms > 0, "a value that really ends in '+' looks like a cut");
  assert.equal(det("CORE", "PLUS_MARKER").messagesWithLossFlagged, 0);
});

test("E07 acting on the message code alone accepts messages that lost text with no record of what", () => {
  for (const n of ["LEGACY", "CORE"] as const) {
    const code = sums[n].policies.find((p) => p.policy === "CODE_ONLY");
    assert.ok(code && code.silentLossInstances > 0, n);
  }
});

test("E08 messages with no planted feature lose no text in either target", () => {
  for (const n of ["LEGACY", "CORE"] as const) {
    const clean = runs[n].filter((r) => r.spec.planted.length === 0);
    assert.ok(clean.length > 50, n);
    for (const r of clean) assert.deepEqual(r.findings.filter(isTextLoss), [], `${n} ${r.spec.id}`);
  }
});

test("E09 every planted loss feature produces a text loss in every LEGACY message that carries it", () => {
  for (const f of ["LONG_E2E", "LONG_INSTR", "LONG_NAME", "NON_LATIN", "ULTIMATE_DEBTOR", "ULTIMATE_CREDITOR", "LEI", "LONG_REMITTANCE"] as const) {
    const carrying = runs.LEGACY.filter((r) => r.spec.planted.includes(f));
    assert.ok(carrying.length > 0, f);
    for (const r of carrying) assert.ok(r.findings.some(isTextLoss), `${f} ${r.spec.id}`);
  }
});
