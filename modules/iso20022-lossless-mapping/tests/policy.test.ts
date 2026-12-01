import { test } from "node:test";
import assert from "node:assert/strict";
import { POLICIES, decide, decideByCode, severityOf } from "../src/policy.ts";
import type { Finding, Kind } from "../src/detect.ts";

const T = "CdtTrfTxInf";
const f = (path: string, kind: Kind): Finding => ({ path, value: "x", kind, field: null });

test("P01 an element no rule names is rejected when lost: fail closed", () => {
  for (const p of [POLICIES.STRICT, POLICIES.LENIENT]) {
    assert.equal(severityOf(p, `${T}/NewElementInNextVersion`), "REJECT");
    assert.equal(decide([f(`${T}/NewElementInNextVersion`, "DROPPED")], p).decision, "REJECT");
  }
});

test("P02 a must-carry element that is truncated forces a reject", () => {
  const r = decide([f(`${T}/PmtId/EndToEndId`, "TRUNCATED")], POLICIES.LENIENT);
  assert.equal(r.decision, "REJECT");
  assert.deepEqual(r.rejectedFor.map((x) => x.path), [`${T}/PmtId/EndToEndId`]);
});

test("P03 a record-class loss is accepted and recorded", () => {
  const loss = f(`${T}/RmtInf/Ustrd[2]`, "DROPPED");
  const r = decide([loss, f(`${T}/PmtId/UETR`, "PRESERVED")], POLICIES.STRICT);
  assert.equal(r.decision, "ACCEPT_WITH_RECORD");
  assert.deepEqual(r.recorded, [loss]);
});

test("P04 structure loss alone never rejects, even on a must-carry name", () => {
  const r = decide([f(`${T}/Dbtr/PstlAdr/Ctry`, "FOLDED"), f(`${T}/Dbtr/Nm`, "FOLDED")], POLICIES.STRICT);
  assert.equal(r.decision, "ACCEPT_WITH_RECORD");
});

test("P05 a transliterated name: STRICT rejects, LENIENT records", () => {
  const loss = [f(`${T}/Cdtr/Nm`, "ALTERED")];
  assert.equal(decide(loss, POLICIES.STRICT).decision, "REJECT");
  assert.equal(decide(loss, POLICIES.LENIENT).decision, "ACCEPT_WITH_RECORD");
  // a truncated name is not a transliteration, in either policy
  assert.equal(decide([f(`${T}/Cdtr/Nm`, "TRUNCATED")], POLICIES.LENIENT).decision, "REJECT");
});

test("P06 ultimate parties: STRICT rejects their loss, LENIENT records it", () => {
  const loss = [f(`${T}/UltmtCdtr/Nm`, "DROPPED")];
  assert.equal(decide(loss, POLICIES.STRICT).decision, "REJECT");
  assert.equal(decide(loss, POLICIES.LENIENT).decision, "ACCEPT_WITH_RECORD");
});

test("P07 the code-only baseline follows the translator's message code", () => {
  assert.equal(decideByCode("TROK"), "ACCEPT");
  assert.equal(decideByCode("TRAK"), "ACCEPT");
  assert.equal(decideByCode("TRNR"), "REJECT");
  assert.equal(decideByCode("TRFR"), "REJECT");
  assert.equal(decideByCode(null), "ACCEPT");
});

test("P08 a message with no loss at all is accepted with nothing recorded", () => {
  const r = decide([f(`${T}/PmtId/UETR`, "PRESERVED")], POLICIES.STRICT);
  assert.equal(r.decision, "ACCEPT");
  assert.deepEqual(r.recorded, []);
});
