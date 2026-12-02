// The synthetic records programme every scenario starts from.
//
// Two projects. records-prj holds two records buckets split by retention
// class: rec-6y (order tickets ORD and trade confirmations CNF, six years) and
// rec-3y (communications COM, three years). control-prj holds the manifests
// bucket. All three are locked unless a scenario says otherwise. Five business
// days, 40 records per stream per day: 600 records.

import { Indexer } from "./indexer.ts";
import { Producer, manifestName } from "./producer.ts";
import { Store } from "./store.ts";
import { DAY, YEAR } from "./types.ts";
import type { HoldRegisterEntry, Manifest, VerifierInput } from "./types.ts";

export const DAYS = 5;
export const PER_DAY = 40;
export const STREAMS = [
  { stream: "ORD", bucket: "rec-6y", years: 6 },
  { stream: "CNF", bucket: "rec-6y", years: 6 },
  { stream: "COM", bucket: "rec-3y", years: 3 },
] as const;
export const RECORD_BUCKETS = ["rec-6y", "rec-3y"];
export const MANIFEST_BUCKET = "manifests";
export const KEY = "kr-records-v1";
export const END_OF_WEEK = DAYS * DAY + 3_600;

export interface WorldOptions {
  lock?: boolean;
  versioning?: boolean;
  /** stream -> sequence numbers whose upload is dropped */
  drop?: Record<string, number[]>;
}

export interface World {
  store: Store;
  producers: Producer[];
  indexer: Indexer;
  holds: HoldRegisterEntry[];
  /** Deliver any pending notifications to the index writer. */
  drain(): void;
  verifierInput(now: number): VerifierInput;
}

// A small deterministic generator for synthetic record bodies.
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
    return s / 4_294_967_296;
  };
}

const SYMBOLS = ["SYN-A", "SYN-B", "SYN-C", "SYN-D"];

function body(stream: string, seq: number, rnd: () => number): string {
  const sym = SYMBOLS[Math.floor(rnd() * SYMBOLS.length)];
  const qty = 100 * (1 + Math.floor(rnd() * 20));
  const px = (50 + Math.floor(rnd() * 10_000) / 100).toFixed(2);
  if (stream === "ORD") return `order ${seq} BUY ${qty} ${sym} limit ${px}`;
  if (stream === "CNF") return `confirm ${seq} BOUGHT ${qty} ${sym} at ${px}`;
  return `message ${seq} from desk-${1 + Math.floor(rnd() * 4)} about ${sym}`;
}

export function buildWorld(opt: WorldOptions = {}): World {
  const lock = opt.lock ?? true;
  const store = new Store();
  store.createProject("records-prj", true);
  store.createProject("control-prj", true);
  store.createKeyVersion(KEY);
  store.createBucket({ name: "rec-6y", project: "records-prj", retentionSeconds: 6 * YEAR, versioning: opt.versioning ?? false,
    kmsKeyVersion: KEY, lifecycleDeleteAgeSeconds: 6 * YEAR + DAY });
  store.createBucket({ name: "rec-3y", project: "records-prj", retentionSeconds: 3 * YEAR, versioning: opt.versioning ?? false,
    kmsKeyVersion: KEY, lifecycleDeleteAgeSeconds: 3 * YEAR + DAY });
  store.createBucket({ name: MANIFEST_BUCKET, project: "control-prj", retentionSeconds: 6 * YEAR, notifications: false });
  if (lock) {
    for (const b of [...RECORD_BUCKETS, MANIFEST_BUCKET]) store.lockRetention("compliance-admin", b, 60);
  }

  const producers = STREAMS.map((s) => new Producer(s.stream, s.bucket, MANIFEST_BUCKET, s.years * YEAR));
  const indexer = new Indexer();
  const recordBuckets = new Set(RECORD_BUCKETS);
  const drain = () => indexer.drain(store, recordBuckets, 7, false);

  for (let day = 0; day < DAYS; day++) {
    for (const p of producers) {
      const rnd = lcg(day * 1_000 + p.stream.charCodeAt(0));
      const dropped = new Set(opt.drop?.[p.stream] ?? []);
      for (let i = 0; i < PER_DAY; i++) {
        const t = day * DAY + 9 * 3_600 + i * 600;
        const seq = p.nextSeq;
        p.write(store, day, t, body(p.stream, seq, rnd), dropped.has(seq));
      }
      p.closeDay(store, day);
    }
    // Odd days arrive newest-first: notifications are not ordered.
    indexer.drain(store, recordBuckets, 7, day % 2 === 1);
  }

  const world: World = {
    store, producers, indexer, holds: [], drain,
    verifierInput(now: number): VerifierInput {
      drain();
      const inventory = RECORD_BUCKETS.flatMap((b) => store.inventory(b));
      const manifests: Manifest[] = store.inventory(MANIFEST_BUCKET)
        .filter((i) => i.name.startsWith("manifests/"))
        .map((i) => JSON.parse(i.bytes) as Manifest);
      const config = [...RECORD_BUCKETS, MANIFEST_BUCKET]
        .filter((b) => store.exists(b))
        .map((b) => store.config(b))
        .filter((c): c is NonNullable<typeof c> => c !== null);
      return {
        now, inventory, manifests, index: [...indexer.rows], dispositions: [...indexer.dispositions],
        holds: [...world.holds], config,
        streamBucket: Object.fromEntries(STREAMS.map((s) => [s.stream, s.bucket])),
        requiredRetention: { "rec-6y": 6 * YEAR, "rec-3y": 3 * YEAR, [MANIFEST_BUCKET]: 6 * YEAR },
      };
    },
  };
  return world;
}

export { manifestName };
