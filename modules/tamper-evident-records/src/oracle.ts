// The oracle: what actually happened to every record, from ground truth the
// verifier cannot see.
//
// It compares the producer's own copy of what it meant to write with every
// version the store ever held, deleted ones included, using plain string
// equality and timestamps. It computes no hash, parses no record, and reads
// no manifest, index or notification, so a defect in the verifier's hashing,
// parsing or bookkeeping cannot make the two agree by accident.

import type { World } from "./world.ts";
import { RECORD_BUCKETS } from "./world.ts";

export type Truth =
  | "INTACT"
  | "METADATA_CHANGED"
  | "CHANGED"
  | "HIDDEN"
  | "NEVER_STORED"
  | "DELETED_EARLY"
  | "DELETED_UNDER_HOLD"
  | "DELETED_ON_TIME"
  | "EXTRA"
  | "HOLD_MISSING";

export interface TruthRow {
  name: string;
  truth: Truth;
}

export function truth(w: World): TruthRow[] {
  const out: TruthRow[] = [];
  const intendedNames = new Set<string>();
  const holdSince = new Map(w.holds.map((h) => [h.name, h.since] as const));
  for (const p of w.producers) {
    for (const i of p.intended) {
      intendedNames.add(i.name);
      const versions = w.store.allVersions(i.bucket).filter((v) => v.name === i.name);
      const original = versions.find((v) => v.bytes === i.bytes);
      const live = versions.find((v) => v.live && v.deletedAt === null) ?? null;
      if (!original) {
        out.push({ name: i.name, truth: "NEVER_STORED" });
        continue;
      }
      if (live) {
        if (live.bytes !== i.bytes) out.push({ name: i.name, truth: "CHANGED" });
        else if (live.metadata["day"] !== String(i.day) || live.metadata["stream"] !== p.stream) out.push({ name: i.name, truth: "METADATA_CHANGED" });
        else if (holdSince.has(i.name) && !live.temporaryHold) out.push({ name: i.name, truth: "HOLD_MISSING" });
        else out.push({ name: i.name, truth: "INTACT" });
        continue;
      }
      if (original.deletedAt === null) {
        out.push({ name: i.name, truth: "HIDDEN" }); // noncurrent, no live version
        continue;
      }
      const since = holdSince.get(i.name);
      if (original.deletedAt < i.retainUntil) out.push({ name: i.name, truth: "DELETED_EARLY" });
      else if (since !== undefined && original.deletedAt >= since) out.push({ name: i.name, truth: "DELETED_UNDER_HOLD" });
      else out.push({ name: i.name, truth: "DELETED_ON_TIME" });
    }
  }
  for (const b of RECORD_BUCKETS) {
    for (const v of w.store.allVersions(b)) {
      if (v.live && v.deletedAt === null && !intendedNames.has(v.name)) out.push({ name: v.name, truth: "EXTRA" });
    }
  }
  return out;
}
