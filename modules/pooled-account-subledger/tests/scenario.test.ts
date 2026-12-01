// The synthetic world is checked before the reconciler is trusted with it.
// These tests use the independent oracle only; nothing here imports reconcile.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRecords, plantedRecords, PLANTS, CALENDAR, buildRecords, CLEAN_EVENTS } from "../src/scenario.ts";
import { statementsConsistent, cashMinusLedger, programMinusLedger, plantMatchesDeclaration } from "../src/oracle.ts";

test("S01 clean world: every statement's lines reach its own closing", () => {
  const f = statementsConsistent(cleanRecords());
  assert.deepEqual(f.problems, []);
});

test("S02 clean world: cash equals the subledger total at each bank, every day", () => {
  const r = cleanRecords();
  for (const day of CALENDAR) {
    const d = cashMinusLedger(r, day);
    assert.equal(d["bank-a"], 0n, `bank-a ${day}`);
    assert.equal(d["bank-b"], 0n, `bank-b ${day}`);
  }
});

test("S03 clean world: the programme manager agrees with the subledger for every owner, every day", () => {
  const r = cleanRecords();
  for (const day of CALENDAR) for (const [who, v] of programMinusLedger(r, day)) assert.equal(v, 0n, `${who} ${day}`);
});

test("S04 all-plants world: statements are still internally consistent (no plant edits a bank's own arithmetic)", () => {
  assert.deepEqual(statementsConsistent(plantedRecords(PLANTS.map((p) => p.id))).problems, []);
});

for (const p of PLANTS) {
  test(`S05 ${p.id} changes the records by exactly what it declares (${p.title})`, () => {
    const f = plantMatchesDeclaration(cleanRecords(), plantedRecords([p.id]), p.cashMinusLedger, p.programMinusLedger);
    assert.deepEqual(f.problems, []);
  });
}

test("S06 oracle guard: a mis-declared plant is caught", () => {
  const p = PLANTS.find((x) => x.id === "P1");
  assert.ok(p);
  const wrong = { "bank-a": -2_400, "bank-b": 0 };
  const f = plantMatchesDeclaration(cleanRecords(), plantedRecords(["P1"]), wrong, p.programMinusLedger);
  assert.equal(f.ok, false);
});

test("S07 oracle guard: a statement whose lines miss its closing is caught", () => {
  const r = buildRecords(CLEAN_EVENTS);
  const s = r.statements.find((x) => x.bankId === "bank-a" && x.day === "2026-03-02");
  assert.ok(s);
  s.lines = [];
  assert.equal(statementsConsistent(r).ok, false);
});

test("S08 every plant has a distinct ref and a distinct expected cause", () => {
  const refs = PLANTS.map((p) => p.expect.ref);
  assert.equal(new Set(refs).size, PLANTS.length);
  const causes = PLANTS.filter((p) => p.expect.type === "break").map((p) => (p.expect.type === "break" ? p.expect.cause : ""));
  assert.equal(new Set(causes).size, causes.length);
});
