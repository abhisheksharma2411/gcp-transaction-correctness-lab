import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, toXml, workedExample } from "../src/corpus.ts";
import { POLICIES } from "../src/policy.ts";
import { IntegrityError, OriginalStore, sha256 } from "../src/store.ts";
import { deliver, processMessage, rehydrate, type Context, type Envelope } from "../src/pipeline.ts";
import { isTextLoss } from "../src/detect.ts";

const ctx = (over: Partial<Context> = {}): Context => ({
  target: "LEGACY",
  policy: POLICIES.LENIENT,
  store: new OriginalStore(),
  envelopes: new Map(),
  version: "v1",
  ...over,
});

test("L01 the original is stored byte for byte, under its own hash, whatever the decision", () => {
  const c = ctx();
  for (const m of generate(7, 40)) {
    const raw = toXml(m);
    const env = processMessage(raw, c);
    assert.equal(env.key, sha256(raw));
    assert.equal(c.store.get(env.key), raw);
  }
});

test("L02 a redelivered message changes nothing", () => {
  const c = ctx();
  const raw = toXml(workedExample());
  const a = processMessage(raw, c);
  const b = processMessage(raw, c);
  assert.equal(a, b);
  assert.equal(c.envelopes.size, 1);
  assert.equal(c.store.size, 1);
});

test("L03 a business reject goes to repair on the first attempt and is never retried", () => {
  const d = deliver(toXml(workedExample()), ctx());
  assert.equal(d.outcome, "REPAIR");
  assert.equal(d.attempts, 1);
  assert.equal(d.envelope?.decision, "REJECT");
});

test("L04 a message that will not parse is retried, then dead-lettered", () => {
  const c = ctx();
  const d = deliver("<Document><FIToFICstmrCdtTrf><GrpHdr>", c, 5);
  assert.equal(d.outcome, "DEAD_LETTER");
  assert.equal(d.attempts, 5);
  assert.equal(c.store.size, 1); // the bytes are still kept for the people who will look at it
});

test("L05 a store that normalises what it keeps is caught on read", () => {
  const store = new OriginalStore({ canonicalise: true });
  const key = store.put(toXml(workedExample()));
  assert.throws(() => store.get(key), IntegrityError);
});

test("L06 a rejected message's mapped form is withheld; its losses are still recorded", () => {
  const env = processMessage(toXml(workedExample()), ctx());
  assert.equal(env.route, "REPAIR");
  assert.equal(env.mapped, null);
  assert.ok(env.rejectedFor.length > 0);
  assert.ok(env.recorded.length >= env.rejectedFor.length);
});

test("L07 every accepted message that lost remittance text gets it back in full from the original", () => {
  const c = ctx();
  let checked = 0;
  for (const m of generate(2911, 500)) {
    const env: Envelope = processMessage(toXml(m), c);
    if (env.decision === "REJECT") continue;
    if (!env.recorded.some((f) => f.path.includes("RmtInf/Ustrd") && isTextLoss(f))) continue;
    assert.deepEqual(rehydrate(c.store, env, "CdtTrfTxInf/RmtInf/Ustrd"), m.remittanceLines, m.id);
    checked++;
  }
  assert.ok(checked > 0, "the corpus must contain accepted messages that lost remittance text");
});

test("L08 a fixed mapping is a new version: the same bytes are judged again, and the original is stored once", () => {
  const store = new OriginalStore();
  const envelopes = new Map<string, Envelope>();
  const v1: Context = { target: "LEGACY", policy: POLICIES.LENIENT, store, envelopes, version: "v1", mapOptions: { defect: "FIRST_REMITTANCE_LINE_ONLY" } };
  const v2: Context = { ...v1, version: "v2", mapOptions: {} };
  const probe = (raw: string, c: Context): Envelope => processMessage(raw, { ...c, store: new OriginalStore(), envelopes: new Map() });
  const raw = generate(2911, 500)
    .map(toXml)
    .find((x) => {
      const broken = probe(x, v1);
      return broken.decision !== "REJECT" && probe(x, v2).recorded.length < broken.recorded.length;
    });
  assert.ok(raw !== undefined, "the corpus must contain an accepted message the mapper defect damages");
  const before = processMessage(raw, v1);
  const after = processMessage(raw, v2);
  assert.notEqual(after, before);
  assert.ok(after.recorded.length < before.recorded.length);
  assert.equal(processMessage(raw, v1), before); // the same version is still a no-op
  assert.equal(store.size, 1);
  assert.equal(envelopes.size, 2);
});
