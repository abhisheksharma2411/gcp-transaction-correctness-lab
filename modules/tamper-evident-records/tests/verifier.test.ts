// The verifier's mechanisms, one at a time, on the clean world with a single
// change applied directly to its inputs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { digest, verify } from "../src/verifier.ts";
import { buildWorld, END_OF_WEEK } from "../src/world.ts";
import type { VerifierInput } from "../src/types.ts";
import { Indexer } from "../src/indexer.ts";

function clean(): VerifierInput {
  return buildWorld().verifierInput(END_OF_WEEK);
}

test("V01 SHA-256 matches the published test vector", () => {
  assert.equal(digest("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("V02 the clean week produces no findings", () => {
  assert.deepEqual(verify(clean()), []);
});

test("V03 chain: a changed record is caught by the next record's prev hash, without the index", () => {
  const input = clean();
  const i = input.inventory.find((x) => x.name === "CNF/d003/000130");
  assert.ok(i);
  i.bytes = i.bytes.replace("BOUGHT", "SOLD");
  const f = verify(input, { skipIndex: true });
  assert.deepEqual(f.map((x) => `${x.code} ${x.subject}`), ["ALTERED CNF/d003/000130"]);
  assert.match(f[0].detail, /record 131/);
});

test("V04 chain: the last record of the week is caught by the manifest head hash", () => {
  const input = clean();
  const i = input.inventory.find((x) => x.name === "COM/d004/000200");
  assert.ok(i);
  i.bytes = i.bytes.replace("message 200", "message 200!");
  const f = verify(input, { skipIndex: true });
  assert.deepEqual(f.map((x) => `${x.code} ${x.subject}`), ["ALTERED COM/d004/000200"]);
  assert.match(f[0].detail, /manifest d4/);
});

test("V05 a manifest that does not start where the last one ended is a gap", () => {
  const input = clean();
  input.manifests = input.manifests.filter((m) => !(m.stream === "ORD" && m.day === 2));
  const codes = verify(input).map((x) => x.code);
  assert.ok(codes.includes("MANIFEST_GAP"));
  // Records of the unlisted day are now numbered by no manifest.
  assert.equal(codes.filter((c) => c === "INJECTED").length, 40);
});

test("V06 absence after retention with a logged disposal is not a finding; without one it is a warning", () => {
  const input = clean();
  input.inventory = input.inventory.filter((x) => x.name !== "COM/d000/000004");
  const late = { ...input, now: 4 * 31_557_600 };
  assert.deepEqual(verify(late).map((x) => x.code), ["DISPOSED_UNLOGGED"]);
  late.dispositions = [...late.dispositions, { bucket: "rec-3y", name: "COM/d000/000004", generation: 1, t: 3 * 31_557_600 + 86_400 }];
  assert.deepEqual(verify(late), []);
});

test("V07 a disposal logged before the record's retention ended is early", () => {
  const input = clean();
  input.inventory = input.inventory.filter((x) => x.name !== "ORD/d000/000004");
  input.dispositions = [...input.dispositions, { bucket: "rec-6y", name: "ORD/d000/000004", generation: 1, t: 5 * 86_400 }];
  assert.deepEqual(verify(input).map((x) => x.code), ["DISPOSED_EARLY"]);
});

test("V08 the hold register is checked against the hold actually set", () => {
  const input = clean();
  input.holds = [{ name: "ORD/d001/000041", matter: "M-1", since: 0 }];
  assert.deepEqual(verify(input).map((x) => x.code), ["HOLD_NOT_APPLIED"]);
  const i = input.inventory.find((x) => x.name === "ORD/d001/000041");
  assert.ok(i);
  i.temporaryHold = true;
  assert.deepEqual(verify(input), []);
});

test("V09 bytes that do not carry the sequence number in their name are altered", () => {
  const input = clean();
  const i = input.inventory.find((x) => x.name === "ORD/d001/000060");
  assert.ok(i);
  i.bytes = "not json";
  assert.deepEqual(verify(input, { skipIndex: true }).map((x) => `${x.code} ${x.subject}`), ["ALTERED ORD/d001/000060"]);
});

test("V10 configuration: unlocked, short, unprotected and unlogged buckets are each reported once", () => {
  const input = clean();
  input.config = input.config.map((c) => c.bucket === "rec-6y"
    ? { ...c, locked: false, retentionSeconds: 1, projectLien: false, dataAccessLogs: false }
    : c.bucket === "rec-3y" ? { ...c, projectLien: false } : c);
  assert.deepEqual(verify(input).map((x) => `${x.code} ${x.subject}`).sort(), [
    "BUCKET_NOT_LOCKED rec-6y", "DATA_ACCESS_LOGS_OFF records-prj", "NO_PROJECT_LIEN records-prj", "RETENTION_TOO_SHORT rec-6y",
  ]);
});

test("V11 the index is the same whether notifications arrive in order, reversed, or duplicated", () => {
  const w = buildWorld();
  const a = new Indexer();
  const b = new Indexer();
  a.drain(w.store, new Set(["rec-6y", "rec-3y"]), 0, false);
  b.drain(w.store, new Set(["rec-6y", "rec-3y"]), 2, true);
  const key = (r: { name: string; generation: number; sha256: string }) => `${r.name}|${r.generation}|${r.sha256}`;
  assert.deepEqual(a.rows.map(key).sort(), b.rows.map(key).sort());
  assert.equal(a.rows.length, 600);
});
