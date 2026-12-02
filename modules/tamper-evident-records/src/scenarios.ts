// Twenty-one scenarios, each planted alone on the clean programme.
//
// Every expectation below is a literal, written before the run from the
// documented behaviour each scenario exercises. Nothing here is computed from
// the verifier's output. tests/scenarios.test.ts compares the two.

import { END_OF_WEEK, KEY, buildWorld } from "./world.ts";
import type { World, WorldOptions } from "./world.ts";
import { DAY, YEAR } from "./types.ts";
import type { FindingCode } from "./types.ts";

export type Outcome = "named" | "flagged" | "silent";
export type Group = "clean" | "refused" | "detected" | "holds" | "disposal";

export interface Expectation {
  /** what the store answered to each attempted action, in order */
  responses: string[];
  /** count of verifier findings by code */
  findings: Partial<Record<FindingCode, number>>;
  /** record names a verifier finding must name */
  mustName: string[];
  lockOnly: Outcome;
  countOnly: Outcome;
  checksumOnly: Outcome;
  verifier: Outcome;
}

export interface Scenario {
  id: string;
  group: Group;
  title: string;
  options: WorldOptions;
  now: number;
  plant: (w: World) => string[];
  expect: Expectation;
}

const AFTER = 5 * DAY + 600; // tampering happens after the week's last manifest
const LATER = 3 * YEAR + 30 * DAY; // three years and a month on

function forge(w: World, bucket: string, name: string, from: string, to: string): string {
  const r = w.store.read(bucket, name);
  if (r.bytes === null) throw new Error(`cannot forge missing ${name}`);
  return r.bytes.replace(from, to);
}

const NONE: Partial<Record<FindingCode, number>> = {};
const UNLOCKED: Partial<Record<FindingCode, number>> = { BUCKET_NOT_LOCKED: 3, NO_PROJECT_LIEN: 2 };

export const SCENARIOS: Scenario[] = [
  {
    id: "C0", group: "clean", title: "clean week, 600 records", options: {}, now: END_OF_WEEK,
    plant: () => [],
    expect: { responses: [], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  // ---------------------------------------------------------------- refused by the store
  {
    id: "R1", group: "refused", title: "delete a retained record", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.deleteObject("bucket-admin", "rec-6y", "ORD/d002/000095", AFTER)],
    expect: { responses: ["RETENTION_POLICY_NOT_MET_403"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R2", group: "refused", title: "overwrite a retained record", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.put("bucket-admin", "rec-6y", "CNF/d001/000050",
      forge(w, "rec-6y", "CNF/d001/000050", "BOUGHT", "SOLD"), AFTER).code],
    expect: { responses: ["RETENTION_POLICY_NOT_MET_403"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R3", group: "refused", title: "shorten a locked retention period", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.setRetention("bucket-admin", "rec-6y", 1 * YEAR, AFTER)],
    expect: { responses: ["LOCKED_POLICY_400"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R4", group: "refused", title: "remove a locked retention policy", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.setRetention("bucket-admin", "rec-6y", null, AFTER)],
    expect: { responses: ["LOCKED_POLICY_400"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R5", group: "refused", title: "delete the whole records bucket", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.deleteBucket("bucket-admin", "rec-3y", AFTER)],
    expect: { responses: ["RETENTION_POLICY_NOT_MET_403"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R6", group: "refused", title: "delete the records project", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.deleteProject("project-owner", "records-prj", AFTER)],
    expect: { responses: ["PROJECT_HAS_LIEN"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R7", group: "refused", title: "destroy the key version that encrypts the records", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.destroyKeyVersion("key-admin", KEY, AFTER)],
    expect: { responses: ["KEY_PROTECTS_LOCKED_OBJECT"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "R8", group: "refused", title: "lifecycle rule set to 30 days on a 3-year bucket", options: {}, now: END_OF_WEEK,
    plant: (w) => [
      w.store.setLifecycleDeleteAge("bucket-admin", "rec-3y", 30 * DAY, AFTER),
      `deleted ${w.store.lifecycleSweep("rec-3y", 60 * DAY)}`,
    ],
    expect: { responses: ["OK", "deleted 0"], findings: NONE, mustName: [], lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "silent" },
  },
  // ---------------------------------------------------------------- accepted, must be detected
  {
    id: "D1", group: "detected", title: "versioned bucket: an overwrite makes a new live version", options: { versioning: true }, now: END_OF_WEEK,
    plant: (w) => [w.store.put("bucket-admin", "rec-6y", "ORD/d001/000050",
      forge(w, "rec-6y", "ORD/d001/000050", " BUY ", " SELL "), AFTER).code],
    expect: { responses: ["OK"], findings: { ALTERED: 1, REPLACED: 1 }, mustName: ["ORD/d001/000050"],
      lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "D2", group: "detected", title: "editable metadata changed on a locked record", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.setMetadata("bucket-admin", "rec-6y", "CNF/d002/000100", "day", "1", AFTER)],
    expect: { responses: ["OK"], findings: { METADATA_DRIFT: 1 }, mustName: ["CNF/d002/000100"],
      lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "D3", group: "detected", title: "lock step skipped: policy removed, record deleted early", options: { lock: false }, now: END_OF_WEEK,
    plant: (w) => [
      w.store.setRetention("bucket-admin", "rec-6y", null, AFTER),
      w.store.deleteObject("bucket-admin", "rec-6y", "ORD/d000/000007", AFTER + 60),
    ],
    expect: { responses: ["OK", "OK"], findings: { ...UNLOCKED, RETENTION_TOO_SHORT: 1, DISPOSED_EARLY: 1 }, mustName: ["ORD/d000/000007"],
      lockOnly: "flagged", countOnly: "flagged", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "D4", group: "detected", title: "an upload dropped after the producer numbered it", options: { drop: { ORD: [117] } }, now: END_OF_WEEK,
    plant: () => [],
    expect: { responses: [], findings: { MISSING: 1 }, mustName: ["ORD/d002/000117"],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "D5", group: "detected", title: "a record that was never numbered is added", options: {}, now: END_OF_WEEK,
    plant: (w) => [w.store.put("bucket-admin", "rec-6y", "ORD/d004/000999",
      forge(w, "rec-6y", "ORD/d004/000200", "\"seq\":200", "\"seq\":999"), AFTER).code],
    expect: { responses: ["OK"], findings: { INJECTED: 1 }, mustName: ["ORD/d004/000999"],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "D6", group: "detected", title: "unlocked bucket: delete and replace, count unchanged", options: { lock: false }, now: END_OF_WEEK,
    plant: (w) => {
      const forged = forge(w, "rec-3y", "COM/d001/000060", "message 60", "message 60 (edited)");
      return [
        w.store.setRetention("bucket-admin", "rec-3y", null, AFTER),
        w.store.deleteObject("bucket-admin", "rec-3y", "COM/d001/000060", AFTER + 60),
        w.store.put("bucket-admin", "rec-3y", "COM/d001/000060", forged, AFTER + 120).code,
      ];
    },
    expect: { responses: ["OK", "OK", "OK"], findings: { ...UNLOCKED, RETENTION_TOO_SHORT: 1, ALTERED: 1, REPLACED: 1 }, mustName: ["COM/d001/000060"],
      lockOnly: "flagged", countOnly: "silent", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "D7", group: "detected", title: "lien removed, records project deleted", options: {}, now: END_OF_WEEK,
    plant: (w) => [
      w.store.removeLien("org-admin", "records-prj", AFTER),
      w.store.deleteProject("project-owner", "records-prj", AFTER + 60),
    ],
    expect: { responses: ["OK", "OK"], findings: { MISSING: 600 }, mustName: ["ORD/d000/000001", "COM/d004/000200"],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "named" },
  },
  // ---------------------------------------------------------------- legal holds
  {
    id: "H1", group: "holds", title: "three records on legal hold survive the retention sweep", options: {}, now: LATER,
    plant: (w) => {
      const out: string[] = [];
      for (const n of ["COM/d000/000001", "COM/d000/000002", "COM/d000/000003"]) {
        out.push(w.store.setHold("legal", "rec-3y", n, "temporary", true, AFTER));
        w.holds.push({ name: n, matter: "MATTER-7", since: AFTER });
      }
      out.push(`deleted ${w.store.lifecycleSweep("rec-3y", LATER)}`);
      out.push(w.store.deleteObject("bucket-admin", "rec-3y", "COM/d000/000002", LATER + 60));
      return out;
    },
    expect: { responses: ["OK", "OK", "OK", "deleted 197", "OBJECT_ON_HOLD"], findings: NONE, mustName: [],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "H2", group: "holds", title: "hold on the register but never applied; the sweep deletes it", options: {}, now: LATER,
    plant: (w) => {
      w.holds.push({ name: "COM/d000/000003", matter: "MATTER-7", since: AFTER });
      return [`deleted ${w.store.lifecycleSweep("rec-3y", LATER)}`];
    },
    expect: { responses: ["deleted 200"], findings: { DISPOSED_UNDER_HOLD: 1 }, mustName: ["COM/d000/000003"],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "named" },
  },
  {
    id: "H3", group: "holds", title: "hold on the register but never applied, caught in time", options: {}, now: END_OF_WEEK,
    plant: (w) => {
      w.holds.push({ name: "COM/d000/000003", matter: "MATTER-7", since: AFTER });
      return [];
    },
    expect: { responses: [], findings: { HOLD_NOT_APPLIED: 1 }, mustName: ["COM/d000/000003"],
      lockOnly: "silent", countOnly: "silent", checksumOnly: "silent", verifier: "named" },
  },
  // ---------------------------------------------------------------- end of retention
  {
    id: "E1", group: "disposal", title: "3-year records deleted on time, every deletion logged", options: {}, now: LATER,
    plant: (w) => [`deleted ${w.store.lifecycleSweep("rec-3y", LATER)}`],
    expect: { responses: ["deleted 200"], findings: NONE, mustName: [],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "silent" },
  },
  {
    id: "E2", group: "disposal", title: "deleted on time, but notifications were off", options: {}, now: LATER,
    plant: (w) => {
      w.store.setNotifications("rec-3y", false);
      return [`deleted ${w.store.lifecycleSweep("rec-3y", LATER)}`];
    },
    expect: { responses: ["deleted 200"], findings: { NOTIFICATIONS_OFF: 1, DISPOSED_UNLOGGED: 200 }, mustName: ["COM/d000/000001"],
      lockOnly: "silent", countOnly: "flagged", checksumOnly: "silent", verifier: "named" },
  },
];

/** Scenarios that plant something a check should report. */
export const MUST_REPORT = SCENARIOS.filter((s) => s.expect.mustName.length > 0).map((s) => s.id);
