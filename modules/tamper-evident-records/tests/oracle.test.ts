// The verifier against the oracle, which shares no hashing, parsing or
// bookkeeping with it (see src/oracle.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENARIOS } from "../src/scenarios.ts";
import { runScenario } from "../src/run.ts";
import type { Run } from "../src/run.ts";
import type { Truth } from "../src/oracle.ts";
import type { FindingCode } from "../src/types.ts";

// What the verifier must say about a record, given what really happened to it.
const ACCEPT: Record<Truth, FindingCode[] | null> = {
  INTACT: [],
  METADATA_CHANGED: ["METADATA_DRIFT"],
  CHANGED: ["ALTERED", "REPLACED"],
  HIDDEN: ["MISSING"],
  NEVER_STORED: ["MISSING"],
  DELETED_EARLY: ["MISSING", "DISPOSED_EARLY"],
  DELETED_UNDER_HOLD: ["DISPOSED_UNDER_HOLD"],
  DELETED_ON_TIME: null, // silent if the disposal was logged, a warning if not
  EXTRA: ["INJECTED"],
  HOLD_MISSING: ["HOLD_NOT_APPLIED"],
};

export function disagreements(r: Run): string[] {
  const out: string[] = [];
  const bySubject = new Map<string, FindingCode[]>();
  for (const f of r.findings) bySubject.set(f.subject, [...(bySubject.get(f.subject) ?? []), f.code]);
  for (const t of r.truth) {
    const got = bySubject.get(t.name) ?? [];
    const allowed = ACCEPT[t.truth];
    if (allowed === null) {
      if (got.some((c) => c !== "DISPOSED_UNLOGGED")) out.push(`${t.name} ${t.truth}: got ${got.join(",")}`);
      continue;
    }
    if (allowed.length === 0) {
      if (got.length > 0) out.push(`${t.name} INTACT: false finding ${got.join(",")}`);
      continue;
    }
    if (!got.some((c) => allowed.includes(c))) out.push(`${t.name} ${t.truth}: got ${got.join(",") || "nothing"}`);
    if (got.some((c) => !allowed.includes(c))) out.push(`${t.name} ${t.truth}: unexpected ${got.join(",")}`);
  }
  return out;
}

test("O01 the verifier agrees with the oracle about every record in every scenario", () => {
  const all: string[] = [];
  for (const s of SCENARIOS) for (const d of disagreements(runScenario(s))) all.push(`${s.id} ${d}`);
  assert.deepEqual(all, []);
});

test("O02 the oracle sees every planted problem it should", () => {
  const seen: Record<string, string[]> = {};
  for (const id of ["D1", "D2", "D3", "D4", "D5", "D6", "H2", "H3"]) {
    const s = SCENARIOS.find((x) => x.id === id);
    assert.ok(s);
    seen[id] = [...new Set(runScenario(s).truth.filter((t) => t.truth !== "INTACT" && t.truth !== "DELETED_ON_TIME").map((t) => t.truth))];
  }
  assert.deepEqual(seen, {
    D1: ["CHANGED"], D2: ["METADATA_CHANGED"], D3: ["DELETED_EARLY"], D4: ["NEVER_STORED"],
    D5: ["EXTRA"], D6: ["CHANGED"], H2: ["DELETED_UNDER_HOLD"], H3: ["HOLD_MISSING"],
  });
});

test("O03 the oracle catches a verifier that trusts every absence", () => {
  const d4 = SCENARIOS.find((x) => x.id === "D4");
  assert.ok(d4);
  assert.deepEqual(disagreements(runScenario(d4, { trustAbsence: true })), ["ORD/d002/000117 NEVER_STORED: got nothing"]);
});
