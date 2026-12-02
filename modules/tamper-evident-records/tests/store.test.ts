// The store model against the documented Cloud Storage behaviour it claims to
// model. Each test names the behaviour in the words of the documentation page.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Store, crc32c } from "../src/store.ts";
import { DAY, YEAR } from "../src/types.ts";

function fresh(opts: { lock?: boolean; versioning?: boolean; dataAccessLogs?: boolean } = {}): Store {
  const s = new Store();
  s.createProject("p", opts.dataAccessLogs ?? true);
  s.createKeyVersion("k1");
  s.createBucket({ name: "b", project: "p", retentionSeconds: 1 * YEAR, versioning: opts.versioning ?? false,
    kmsKeyVersion: "k1", lifecycleDeleteAgeSeconds: YEAR + DAY });
  if (opts.lock ?? true) s.lockRetention("admin", "b", 0);
  return s;
}

test("S01 CRC32C matches the published check value", () => {
  // The standard check value for CRC-32C over the ASCII string "123456789".
  assert.equal(crc32c("123456789"), 0xe3069283);
});

test("S02 delete before the retention period fails with retentionPolicyNotMet", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.deleteObject("admin", "b", "x", 10 + DAY), "RETENTION_POLICY_NOT_MET_403");
  assert.equal(s.deleteObject("admin", "b", "x", 10 + YEAR), "OK");
});

test("S03 replace before the retention period fails in a bucket without versioning", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.put("admin", "b", "x", "two", 20).code, "RETENTION_POLICY_NOT_MET_403");
  assert.equal(s.read("b", "x").bytes, "one");
});

test("S04 with versioning, a retained live version can still be made noncurrent", () => {
  const s = fresh({ versioning: true });
  const g1 = s.put("w", "b", "x", "one", 10).generation;
  assert.equal(s.put("admin", "b", "x", "two", 20).code, "OK");
  assert.equal(s.read("b", "x").bytes, "two");
  assert.equal(s.read("b", "x", g1 ?? -1).bytes, "one", "the original generation is still retained");
  assert.equal(s.deleteObject("admin", "b", "x", 30, g1 ?? -1), "RETENTION_POLICY_NOT_MET_403");
});

test("S05 a locked policy cannot be reduced or removed (400) but can be increased", () => {
  const s = fresh();
  assert.equal(s.setRetention("admin", "b", YEAR / 2, 5), "LOCKED_POLICY_400");
  assert.equal(s.setRetention("admin", "b", null, 5), "LOCKED_POLICY_400");
  assert.equal(s.setRetention("admin", "b", 2 * YEAR, 5), "OK");
});

test("S06 an unlocked policy can be removed, and then objects can be deleted", () => {
  const s = fresh({ lock: false });
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.setRetention("admin", "b", null, 20), "OK");
  assert.equal(s.deleteObject("admin", "b", "x", 30), "OK");
});

test("S07 locking a policy places a lien; the project cannot be deleted until it is removed", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.deleteProject("owner", "p", 20), "PROJECT_HAS_LIEN");
  assert.equal(s.removeLien("org-admin", "p", 30), "OK");
  assert.equal(s.deleteProject("owner", "p", 40), "OK");
  assert.equal(s.read("b", "x").code, "NOT_FOUND", "deleting the project deletes retained records");
});

test("S08 a bucket with a locked policy cannot be deleted while any object is retained", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.deleteBucket("admin", "b", 20), "RETENTION_POLICY_NOT_MET_403");
  assert.equal(s.deleteBucket("admin", "b", 10 + YEAR), "OK");
});

test("S09 editable metadata can be changed even when the object cannot", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10, { day: "3" });
  assert.equal(s.setMetadata("admin", "b", "x", "day", "4", 20), "OK");
  assert.equal(s.inventory("b")[0].metadata["day"], "4");
});

test("S10 a temporary hold blocks deletion after retention; releasing it does not reset the clock", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  s.setHold("legal", "b", "x", "temporary", true, 20);
  assert.equal(s.deleteObject("admin", "b", "x", 10 + 2 * YEAR), "OBJECT_ON_HOLD");
  s.setHold("legal", "b", "x", "temporary", false, 10 + 2 * YEAR);
  assert.equal(s.deleteObject("admin", "b", "x", 10 + 2 * YEAR + 1), "OK");
});

test("S11 releasing an event-based hold restarts the retention period", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  s.setHold("ops", "b", "x", "event", true, 20);
  s.setHold("ops", "b", "x", "event", false, 10 + 2 * YEAR);
  assert.equal(s.deleteObject("admin", "b", "x", 10 + 2 * YEAR + DAY), "RETENTION_POLICY_NOT_MET_403");
  assert.equal(s.deleteObject("admin", "b", "x", 10 + 3 * YEAR), "OK");
});

test("S12 a key version that encrypts locked, retained objects cannot be destroyed", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.destroyKeyVersion("key-admin", "k1", 20), "KEY_PROTECTS_LOCKED_OBJECT");
  assert.equal(s.destroyKeyVersion("key-admin", "k1", 10 + YEAR), "OK");
});

test("S13 a key version can be disabled at any time, and reads then fail", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  assert.equal(s.disableKeyVersion("key-admin", "k1", 20), "OK");
  assert.equal(s.read("b", "x").code, "KEY_UNAVAILABLE");
  assert.equal(s.enableKeyVersion("key-admin", "k1", 30), "OK");
  assert.equal(s.read("b", "x").bytes, "one");
});

test("S14 lifecycle deletes nothing before retention or while held, and writes no audit entry", () => {
  const s = fresh();
  s.put("w", "b", "x", "one", 10);
  s.put("w", "b", "y", "two", 10);
  s.setHold("legal", "b", "y", "temporary", true, 20);
  s.setLifecycleDeleteAge("admin", "b", DAY, 20);
  assert.equal(s.lifecycleSweep("b", 30 * DAY), 0, "retention still applies");
  const auditBefore = s.audit.length;
  assert.equal(s.lifecycleSweep("b", 2 * YEAR), 1, "x goes, y is held");
  assert.equal(s.audit.length, auditBefore, "Cloud Audit Logs does not track lifecycle deletions");
  assert.ok(s.notifications.some((n) => n.type === "OBJECT_DELETE" && n.name === "x"), "an OBJECT_DELETE notification is sent");
});

test("S15 without Data Access logs nobody is recorded as having written or deleted an object", () => {
  const s = fresh({ dataAccessLogs: false, lock: false });
  s.put("w", "b", "x", "one", 10);
  s.setRetention("admin", "b", null, 20);
  s.deleteObject("admin", "b", "x", 30);
  assert.equal(s.audit.filter((a) => a.kind === "DATA_WRITE").length, 0);
  assert.ok(s.audit.some((a) => a.kind === "ADMIN_ACTIVITY" && a.method === "buckets.patch"), "the policy change is still logged");
});

test("S16 the retention policy applies retroactively to objects already in the bucket", () => {
  const s = new Store();
  s.createProject("p", true);
  s.createBucket({ name: "b", project: "p" });
  s.put("w", "b", "x", "one", 10);
  s.setRetention("admin", "b", YEAR, 20);
  assert.equal(s.deleteObject("admin", "b", "x", 30), "RETENTION_POLICY_NOT_MET_403");
});
