// Keeps the original message bytes, addressed by their SHA-256.
//
// The key is computed from the bytes on the way in and checked on the way out.
// A store that "helpfully" normalises what it keeps (trims whitespace, reorders
// keys, converts to a JSON column) hands back something with a different hash,
// and get() refuses it rather than returning a near-original.

import { createHash } from "node:crypto";

export const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

export class IntegrityError extends Error {}

export interface StoreOptions {
  /** Negative control: keep a whitespace-collapsed copy instead of the bytes. */
  canonicalise?: boolean;
}

export class OriginalStore {
  private readonly _blobs = new Map<string, string>();
  private readonly _opts: StoreOptions;

  constructor(opts: StoreOptions = {}) {
    this._opts = opts;
  }

  put(raw: string): string {
    const key = sha256(raw);
    if (!this._blobs.has(key)) {
      this._blobs.set(key, this._opts.canonicalise ? raw.replace(/\s+/g, " ").trim() : raw);
    }
    return key;
  }

  get(key: string): string {
    const raw = this._blobs.get(key);
    if (raw === undefined) throw new IntegrityError(`no original for ${key}`);
    if (sha256(raw) !== key) throw new IntegrityError(`original for ${key} does not match its hash`);
    return raw;
  }

  get size(): number {
    return this._blobs.size;
  }
}
