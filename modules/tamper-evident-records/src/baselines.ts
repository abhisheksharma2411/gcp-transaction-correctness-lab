// Three simpler checks, each a fair version of something teams really run.
// They are negative controls: the report shows what each one misses.
//
//   lock-only      the buckets are locked with a long enough retention period
//   count-only     each stream-day has as many objects as its manifest says
//   checksum-only  every object's bytes match the checksum the store kept
//                  (what Cloud Storage's own integrity checking establishes)

import { crc32c } from "./store.ts";
import { checkConfig } from "./verifier.ts";
import type { Finding, VerifierInput } from "./types.ts";

export function lockOnly(input: VerifierInput): Finding[] {
  return checkConfig(input).filter((f) => f.code === "BUCKET_NOT_LOCKED" || f.code === "RETENTION_TOO_SHORT");
}

export function countOnly(input: VerifierInput): Finding[] {
  const out: Finding[] = [];
  for (const m of input.manifests) {
    const bucket = input.streamBucket[m.stream];
    const prefix = `${m.stream}/d${String(m.day).padStart(3, "0")}/`;
    const n = input.inventory.filter((i) => i.bucket === bucket && i.name.startsWith(prefix)).length;
    if (n !== m.count) {
      out.push({ code: "COUNT_MISMATCH", severity: "CRITICAL", subject: prefix, detail: `${n} objects, manifest says ${m.count}` });
    }
  }
  return out;
}

export function checksumOnly(input: VerifierInput): Finding[] {
  const out: Finding[] = [];
  for (const i of input.inventory) {
    if (crc32c(i.bytes) !== i.crc32c) {
      out.push({ code: "CHECKSUM_MISMATCH", severity: "CRITICAL", subject: i.name, detail: "bytes do not match stored CRC32C" });
    }
  }
  return out;
}
