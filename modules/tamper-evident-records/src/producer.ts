// The ingestion side: a producer per record stream gives every record a
// gap-free sequence number, chains it to the previous record by hash, writes
// it to the stream's locked bucket, and at the end of each day writes a
// manifest (first and last sequence, count, hash of the last record) to a
// separate locked bucket in a separate project.
//
// The producer keeps its own copy of what it meant to write. Only the oracle
// reads that copy; the verifier never does.

import { createHash } from "node:crypto";
import type { Store } from "./store.ts";
import { DAY } from "./types.ts";

export const GENESIS = "GENESIS";

function sha256hex(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

export function recordName(stream: string, day: number, seq: number): string {
  return `${stream}/d${String(day).padStart(3, "0")}/${String(seq).padStart(6, "0")}`;
}

export function manifestName(stream: string, day: number): string {
  return `manifests/${stream}/d${String(day).padStart(3, "0")}.json`;
}

export interface Intended {
  bucket: string;
  name: string;
  bytes: string;
  day: number;
  retainUntil: number;
  /** false when the upload was dropped after the producer counted it */
  sent: boolean;
}

export class Producer {
  stream: string;
  bucket: string;
  manifestBucket: string;
  retentionSeconds: number;
  nextSeq: number;
  head: string;
  intended: Intended[];
  private _dayFirst: number;
  private _dayCount: number;

  constructor(stream: string, bucket: string, manifestBucket: string, retentionSeconds: number) {
    this.stream = stream;
    this.bucket = bucket;
    this.manifestBucket = manifestBucket;
    this.retentionSeconds = retentionSeconds;
    this.nextSeq = 1;
    this.head = GENESIS;
    this.intended = [];
    this._dayFirst = 1;
    this._dayCount = 0;
  }

  /** Writes one record. `drop` simulates an upload that failed after the
   *  producer had assigned its sequence number and advanced the chain: the
   *  failure the store itself can never see. */
  write(store: Store, day: number, t: number, body: string, drop = false): string {
    const seq = this.nextSeq;
    this.nextSeq += 1;
    if (this._dayCount === 0) this._dayFirst = seq;
    this._dayCount += 1;
    // Fixed field order, so the bytes are the record.
    const bytes = `{"stream":"${this.stream}","seq":${seq},"day":${day},"t":${t},"prev":"${this.head}","body":${JSON.stringify(body)}}`;
    const name = recordName(this.stream, day, seq);
    const retainUntil = t + this.retentionSeconds;
    this.intended.push({ bucket: this.bucket, name, bytes, day, retainUntil, sent: !drop });
    if (!drop) {
      const r = store.put(`producer:${this.stream}`, this.bucket, name, bytes, t, { stream: this.stream, day: String(day) });
      if (r.code !== "OK") throw new Error(`producer write refused: ${r.code} ${name}`);
    }
    this.head = sha256hex(bytes);
    return name;
  }

  /** Closes the day: writes the manifest for every record numbered today. */
  closeDay(store: Store, day: number): void {
    const t = (day + 1) * DAY - 60;
    const lastSeq = this.nextSeq - 1;
    const m = {
      stream: this.stream, day, firstSeq: this._dayFirst, lastSeq, count: this._dayCount,
      headHash: this.head,
      // No record of this day may be gone before this time: the day began at
      // day * DAY, so even its first record is retained at least until then.
      retainUntil: day * DAY + this.retentionSeconds,
    };
    const r = store.put(`producer:${this.stream}`, this.manifestBucket, manifestName(this.stream, day), JSON.stringify(m), t);
    if (r.code !== "OK") throw new Error(`manifest write refused: ${r.code}`);
    this._dayCount = 0;
  }
}
