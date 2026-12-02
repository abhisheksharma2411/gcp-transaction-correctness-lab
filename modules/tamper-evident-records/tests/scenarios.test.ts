// Every scenario against its declared literal expectation.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENARIOS } from "../src/scenarios.ts";
import type { Scenario } from "../src/scenarios.ts";
import { runScenario } from "../src/run.ts";
import type { Run } from "../src/run.ts";

/** Returns the list of differences between a run and its expectation. */
export function differences(s: Scenario, r: Run): string[] {
  const out: string[] = [];
  if (JSON.stringify(r.responses) !== JSON.stringify(s.expect.responses)) {
    out.push(`responses ${JSON.stringify(r.responses)} != ${JSON.stringify(s.expect.responses)}`);
  }
  const codes = new Set([...Object.keys(r.counts), ...Object.keys(s.expect.findings)]) as Set<keyof typeof r.counts>;
  for (const c of codes) {
    if ((r.counts[c] ?? 0) !== (s.expect.findings[c] ?? 0)) out.push(`${c}: ${r.counts[c] ?? 0} != ${s.expect.findings[c] ?? 0}`);
  }
  for (const n of s.expect.mustName) {
    if (!r.findings.some((f) => f.subject === n)) out.push(`no finding names ${n}`);
  }
  for (const k of ["lockOnly", "countOnly", "checksumOnly", "verifier"] as const) {
    if (r.outcomes[k] !== s.expect[k]) out.push(`${k}: ${r.outcomes[k]} != ${s.expect[k]}`);
  }
  return out;
}

for (const s of SCENARIOS) {
  test(`SC ${s.id}: ${s.title}`, () => {
    assert.deepEqual(differences(s, runScenario(s)), []);
  });
}

test("SC-harness: a wrong expectation is reported, not passed", () => {
  const d1 = SCENARIOS.find((s) => s.id === "D1");
  assert.ok(d1);
  const wrong: Scenario = { ...d1, expect: { ...d1.expect, findings: { ALTERED: 1 }, countOnly: "flagged" } };
  const diff = differences(wrong, runScenario(d1));
  assert.deepEqual(diff, ["REPLACED: 1 != 0", "countOnly: silent != flagged"]);
});

test("SC-coverage: every group is exercised and every planted problem names a record", () => {
  const groups = new Set(SCENARIOS.map((s) => s.group));
  assert.deepEqual([...groups].sort(), ["clean", "detected", "disposal", "holds", "refused"]);
  for (const s of SCENARIOS.filter((x) => x.group === "detected")) assert.ok(s.expect.mustName.length > 0, s.id);
});
