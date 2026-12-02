// The completeness and integrity check. It reads only what a real verifier
// could read: the live inventory of each records bucket, the producers'
// manifests (from a separate locked bucket), the index and disposition rows
// written from storage notifications, the legal-hold register, and each
// bucket's configuration. It never reads the producer's own copy of what it
// meant to write, and it never sees deleted versions.
//
// It answers three questions per stream:
//   1. Is every numbered record here, or accounted for by a logged disposal?
//   2. Is every record here the one that was first written?
//   3. Is anything here that was never numbered?

import { createHash } from "node:crypto";
import type {
  Finding, FindingCode, IndexRow, InventoryItem, Manifest, Severity, VerifierInput, VerifierOptions,
} from "./types.ts";

const SEVERITY: Record<FindingCode, Severity> = {
  MISSING: "CRITICAL",
  ALTERED: "CRITICAL",
  REPLACED: "CRITICAL",
  INJECTED: "CRITICAL",
  DISPOSED_EARLY: "CRITICAL",
  DISPOSED_UNDER_HOLD: "CRITICAL",
  HOLD_NOT_APPLIED: "CRITICAL",
  MANIFEST_GAP: "CRITICAL",
  BUCKET_NOT_LOCKED: "CRITICAL",
  RETENTION_TOO_SHORT: "CRITICAL",
  DISPOSED_UNLOGGED: "WARNING",
  NO_PROJECT_LIEN: "WARNING",
  DATA_ACCESS_LOGS_OFF: "WARNING",
  NOTIFICATIONS_OFF: "WARNING",
  METADATA_DRIFT: "INFO",
  COUNT_MISMATCH: "CRITICAL",
  CHECKSUM_MISMATCH: "CRITICAL",
};

function finding(code: FindingCode, subject: string, detail: string): Finding {
  return { code, severity: SEVERITY[code], subject, detail };
}

export function digest(bytes: string): string {
  return createHash("sha256").update(bytes, "utf8").digest("hex");
}

interface Parsed {
  item: InventoryItem;
  seq: number | null;
  prev: string | null;
  hash: string;
}

function parse(item: InventoryItem): Parsed {
  let seq: number | null = null;
  let prev: string | null = null;
  try {
    const o = JSON.parse(item.bytes) as { seq?: unknown; prev?: unknown };
    if (typeof o.seq === "number") seq = o.seq;
    if (typeof o.prev === "string") prev = o.prev;
  } catch {
    // unparseable bytes: seq stays null and the record is reported as altered
  }
  return { item, seq, prev, hash: digest(item.bytes) };
}

// The verifier's own naming rule. It does not import the producer's.
function nameFor(stream: string, day: number, seq: number): string {
  return `${stream}/d${String(day).padStart(3, "0")}/${String(seq).padStart(6, "0")}`;
}

function seqFromName(name: string): number | null {
  const m = /\/(\d{6})$/.exec(name);
  return m ? Number(m[1]) : null;
}

function sameMetadata(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

export function verify(input: VerifierInput, opt: VerifierOptions = {}): Finding[] {
  const out: Finding[] = [];
  out.push(...checkConfig(input));

  const firstIndex = new Map<string, IndexRow>();
  for (const r of input.index) {
    const k = `${r.bucket}|${r.name}`;
    const prev = firstIndex.get(k);
    if (!prev || r.generation < prev.generation) firstIndex.set(k, r);
  }
  const disposed = new Map<string, number>();
  for (const d of input.dispositions) {
    const k = `${d.bucket}|${d.name}`;
    const prev = disposed.get(k);
    if (prev === undefined || d.t < prev) disposed.set(k, d.t);
  }
  const held = new Map(input.holds.map((h) => [h.name, h] as const));

  for (const stream of Object.keys(input.streamBucket).sort()) {
    const bucket = input.streamBucket[stream];
    const manifests = input.manifests.filter((m) => m.stream === stream).sort((a, b) => a.day - b.day);
    const items = input.inventory.filter((i) => i.bucket === bucket && i.name.startsWith(`${stream}/`));
    out.push(...checkStream(input, opt, stream, bucket, manifests, items, firstIndex, disposed, held));
  }

  // Legal holds: every name on the register that is still here must be held.
  if (!opt.skipHoldRegister) {
    const live = new Map(input.inventory.map((i) => [i.name, i] as const));
    for (const h of input.holds) {
      const i = live.get(h.name);
      if (i && !i.temporaryHold) out.push(finding("HOLD_NOT_APPLIED", h.name, `on the register for ${h.matter} but no temporary hold is set`));
    }
  }
  return out;
}

function checkStream(
  input: VerifierInput, opt: VerifierOptions, stream: string, bucket: string, manifests: Manifest[],
  items: InventoryItem[], firstIndex: Map<string, IndexRow>, disposed: Map<string, number>,
  held: Map<string, { since: number; matter: string }>,
): Finding[] {
  const out: Finding[] = [];
  // Expected sequence numbers, and the day each belongs to.
  const expected = new Map<number, Manifest>();
  let nextFirst = 1;
  for (const m of manifests) {
    if (m.firstSeq !== nextFirst) {
      out.push(finding("MANIFEST_GAP", `${stream}/d${m.day}`, `manifest starts at ${m.firstSeq}, expected ${nextFirst}`));
    }
    for (let s = m.firstSeq; s <= m.lastSeq; s++) expected.set(s, m);
    nextFirst = m.lastSeq + 1;
  }

  const bySeq = new Map<number, Parsed>();
  for (const it of items) {
    const p = parse(it);
    const nameSeq = seqFromName(it.name);
    if (p.seq === null || nameSeq === null || p.seq !== nameSeq) {
      out.push(finding("ALTERED", it.name, "record bytes do not carry the sequence number in its name"));
      continue;
    }
    if (!opt.skipManifestRange && !expected.has(p.seq)) {
      out.push(finding("INJECTED", it.name, `sequence ${p.seq} is in no manifest for ${stream}`));
      continue;
    }
    bySeq.set(p.seq, p);
  }

  // 2. Is every record here the one that was first written?
  for (const [seq, p] of bySeq) {
    const name = p.item.name;
    if (!opt.skipChain) {
      const next = bySeq.get(seq + 1);
      const m = expected.get(seq);
      let committed: string | null = null;
      let by = "";
      if (next && next.prev !== null) { committed = next.prev; by = `record ${seq + 1}`; }
      else if (m && m.lastSeq === seq) { committed = m.headHash; by = `manifest d${m.day}`; }
      if (committed !== null && committed !== p.hash) {
        out.push(finding("ALTERED", name, `hash does not match the one committed by ${by}`));
      }
    }
    if (!opt.skipIndex) {
      const first = firstIndex.get(`${bucket}|${name}`);
      if (first && first.generation !== p.item.generation) {
        out.push(finding("REPLACED", name, `live generation ${p.item.generation} is not the first written, ${first.generation}`));
      } else if (first && !sameMetadata(first.metadata, p.item.metadata)) {
        out.push(finding("METADATA_DRIFT", name, "editable metadata differs from what was indexed at write time"));
      }
    }
  }

  // 1. Is every numbered record here, or accounted for?
  for (const [seq, m] of expected) {
    if (bySeq.has(seq)) continue;
    const name = nameFor(stream, m.day, seq);
    // A record that is here but failed parsing was already reported as altered.
    if (items.some((i) => i.name === name)) continue;
    const goneAt = disposed.get(`${bucket}|${name}`);
    const hold = held.get(name);
    if (opt.trustAbsence) continue;
    if (goneAt !== undefined) {
      if (hold && goneAt >= hold.since) out.push(finding("DISPOSED_UNDER_HOLD", name, `deleted while on legal hold for ${hold.matter}`));
      else if (goneAt < m.retainUntil) out.push(finding("DISPOSED_EARLY", name, `deleted ${Math.round((m.retainUntil - goneAt) / 86400)} days before its retention ended`));
      continue;
    }
    if (input.now >= m.retainUntil && !hold) {
      out.push(finding("DISPOSED_UNLOGGED", name, "absent after its retention ended, but no disposal was logged"));
    } else {
      out.push(finding("MISSING", name, "numbered by the producer, not in the bucket, no disposal logged"));
    }
  }
  return out;
}

export function checkConfig(input: VerifierInput): Finding[] {
  const out: Finding[] = [];
  const recordBuckets = new Set(Object.values(input.streamBucket));
  for (const c of input.config) {
    const need = input.requiredRetention[c.bucket];
    if (need === undefined) continue;
    if (!c.locked) out.push(finding("BUCKET_NOT_LOCKED", c.bucket, "retention policy is not locked"));
    if (c.retentionSeconds === null || c.retentionSeconds < need) {
      out.push(finding("RETENTION_TOO_SHORT", c.bucket, `retention ${c.retentionSeconds ?? "none"} s, records need ${need} s`));
    }
    if (!c.projectLien) out.push(finding("NO_PROJECT_LIEN", c.project, "project can be deleted with its buckets"));
    if (!c.dataAccessLogs) out.push(finding("DATA_ACCESS_LOGS_OFF", c.project, "no record of who wrote or deleted objects"));
    // Only records buckets feed the index; the manifests bucket needs no notifications.
    if (recordBuckets.has(c.bucket) && !c.notifications) out.push(finding("NOTIFICATIONS_OFF", c.bucket, "no index or disposition rows will be written"));
  }
  // Two buckets in one project must not report the project twice.
  const seen = new Set<string>();
  return out.filter((f) => {
    const k = `${f.code}|${f.subject}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
