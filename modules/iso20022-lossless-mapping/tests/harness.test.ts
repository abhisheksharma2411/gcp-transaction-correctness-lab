// Tests of the test harness itself: the oracle must be able to fail, and must
// stay independent of the code it judges.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generate, workedExample } from "../src/corpus.ts";
import { lostValues } from "../src/oracle.ts";

test("H01 the oracle has teeth: a target that keeps everything loses nothing, one that drops a value loses it", () => {
  const m = workedExample();
  const everything = JSON.stringify({ a: [m.endToEndId, m.creditor.name, m.ultimateCreditor, ...m.remittanceLines].join(" "), b: "x" });
  assert.ok(!lostValues(m, "CORE", everything).includes(m.endToEndId));
  const without = JSON.stringify({ a: m.creditor.name });
  assert.ok(lostValues(m, "CORE", without).includes(m.endToEndId));
  assert.ok(lostValues(m, "CORE", without).includes(m.remittanceLines[1]));
});

test("H02 the oracle counts copies: one surviving copy of a value written twice is one lost", () => {
  const m = workedExample();
  m.creditor.address = { lines: ["4 Fictional Quay", "69002 Sampletown FR"] }; // Sampletown is also the debtor's town
  const text = JSON.stringify({ a: "Sampletown" });
  assert.equal(lostValues(m, "CORE", text).filter((v) => v === "Sampletown").length, 1);
});

test("H03 the oracle reads no XML, no contract and no mapper", () => {
  const src = readFileSync(new URL("../src/oracle.ts", import.meta.url), "utf8");
  const imports = [...src.matchAll(/from "([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(imports, ["./corpus.ts"]);
});

test("H04 the corpus is the same on every run and changes with the seed", () => {
  assert.deepEqual(generate(2911, 50), generate(2911, 50));
  assert.notDeepEqual(generate(2911, 50), generate(2912, 50));
});

test("H05 the corpus is synthetic: every party name says so, every agent uses the unassigned country code XX", () => {
  for (const m of [...generate(2911, 500), workedExample()]) {
    for (const n of [m.debtor.name, m.creditor.name, m.ultimateDebtor, m.ultimateCreditor]) {
      if (n !== undefined) assert.match(n, /^Synthetic /);
    }
    for (const b of [m.debtorAgent, m.creditorAgent]) assert.match(b, /^SYN[A-Z]XX\d\d$/);
  }
});
