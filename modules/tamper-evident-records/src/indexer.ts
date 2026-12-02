// The index writer: in the design, a Pub/Sub subscription on each records
// bucket's notifications feeds a small service that writes BigQuery rows.
//
// Cloud Storage notifications are at-least-once and unordered ("you could
// receive multiple messages, with multiple IDs, that represent the same Cloud
// Storage event"; "Notifications are not guaranteed to be published in the
// order Pub/Sub receives them"). The writer is idempotent on
// (bucket, name, generation, type) and keeps the FIRST generation it saw for a
// name as that record's identity, whatever order the messages arrive in.

import { createHash } from "node:crypto";
import type { Store } from "./store.ts";
import type { DispositionRow, IndexRow, Notification } from "./types.ts";

export class Indexer {
  rows: IndexRow[];
  dispositions: DispositionRow[];
  private _seen: Set<string>;
  private _cursor: number;

  constructor() {
    this.rows = [];
    this.dispositions = [];
    this._seen = new Set();
    this._cursor = 0;
  }

  /** Consume every notification not yet seen. `duplicateEvery` re-delivers
   *  every n-th message, and `reverse` delivers the batch newest-first, to
   *  exercise at-least-once and unordered delivery. */
  drain(store: Store, buckets: Set<string>, duplicateEvery = 0, reverse = false): void {
    const batch: Notification[] = store.notifications.slice(this._cursor);
    this._cursor = store.notifications.length;
    const delivered: Notification[] = [];
    for (const n of batch) {
      delivered.push(n);
      if (duplicateEvery > 0 && n.seq % duplicateEvery === 0) delivered.push(n);
    }
    if (reverse) delivered.reverse();
    for (const n of delivered) this._apply(store, buckets, n);
  }

  private _apply(store: Store, buckets: Set<string>, n: Notification): void {
    if (!buckets.has(n.bucket)) return;
    const key = `${n.bucket}|${n.name}|${n.generation}|${n.type}`;
    if (this._seen.has(key)) return;
    this._seen.add(key);
    if (n.type === "OBJECT_FINALIZE") {
      const r = store.read(n.bucket, n.name, n.generation);
      if (r.bytes === null) return; // already gone; the delete row will say so
      const v = store.allVersions(n.bucket).find((x) => x.generation === n.generation);
      this.rows.push({
        bucket: n.bucket, name: n.name, generation: n.generation,
        sha256: createHash("sha256").update(r.bytes, "utf8").digest("hex"),
        metadata: v ? { ...v.metadata } : {}, t: n.t,
      });
    } else if (n.type === "OBJECT_DELETE") {
      this.dispositions.push({ bucket: n.bucket, name: n.name, generation: n.generation, t: n.t });
    }
  }

  /** The row for the first generation ever written under a name. */
  firstRows(): Map<string, IndexRow> {
    const out = new Map<string, IndexRow>();
    for (const r of this.rows) {
      const k = `${r.bucket}|${r.name}`;
      const prev = out.get(k);
      if (!prev || r.generation < prev.generation) out.set(k, r);
    }
    return out;
  }
}
