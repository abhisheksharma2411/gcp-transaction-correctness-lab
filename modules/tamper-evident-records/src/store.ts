// A small model of the Cloud Storage behaviour this article depends on:
// bucket retention policies (Bucket Lock), per-object retention (Object
// Retention Lock), event-based and temporary holds, Object Versioning,
// lifecycle deletion, project liens, CMEK key versions, Pub/Sub notifications
// and Cloud Audit Logs. Every rule cites the documented behaviour it models;
// docs/MODEL.md lists where the model departs from the real service.

import type {
  AuditEntry, BucketConfig, InventoryItem, Notification, NotificationType,
  ObjectVersion, StoreCode,
} from "./types.ts";

// CRC32C (Castagnoli), the checksum Cloud Storage keeps for every object.
// Used only by the store and the checksum-only baseline, never by the verifier.
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

export function crc32c(s: string): number {
  const bytes = new TextEncoder().encode(s);
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

interface Bucket {
  name: string;
  project: string;
  retentionSeconds: number | null;
  locked: boolean;
  versioning: boolean;
  objectRetentionEnabled: boolean;
  kmsKeyVersion: string | null;
  notifications: boolean;
  lifecycleDeleteAgeSeconds: number | null;
  deleted: boolean;
  objects: ObjectVersion[];
}

interface Project {
  name: string;
  lien: boolean;
  dataAccessLogs: boolean;
  deleted: boolean;
}

export interface BucketSpec {
  name: string;
  project: string;
  retentionSeconds?: number | null;
  versioning?: boolean;
  objectRetentionEnabled?: boolean;
  kmsKeyVersion?: string | null;
  notifications?: boolean;
  lifecycleDeleteAgeSeconds?: number | null;
}

export interface PutResult {
  code: StoreCode;
  generation: number | null;
}

export class Store {
  projects: Map<string, Project>;
  buckets: Map<string, Bucket>;
  keys: Map<string, "ENABLED" | "DISABLED" | "DESTROYED">;
  audit: AuditEntry[];
  notifications: Notification[];
  private _generation: number;
  private _notificationSeq: number;
  /** Mutation hook for the source-level negative controls. */
  ignoreLockOnShorten: boolean;

  constructor() {
    this.projects = new Map();
    this.buckets = new Map();
    this.keys = new Map();
    this.audit = [];
    this.notifications = [];
    this._generation = 1_000; // short, so no generation looks like a card number
    this._notificationSeq = 0;
    this.ignoreLockOnShorten = false;
  }

  createProject(name: string, dataAccessLogs: boolean): void {
    this.projects.set(name, { name, lien: false, dataAccessLogs, deleted: false });
  }

  createKeyVersion(id: string): void {
    this.keys.set(id, "ENABLED");
  }

  createBucket(spec: BucketSpec): void {
    this.buckets.set(spec.name, {
      name: spec.name,
      project: spec.project,
      retentionSeconds: spec.retentionSeconds ?? null,
      locked: false,
      versioning: spec.versioning ?? false,
      objectRetentionEnabled: spec.objectRetentionEnabled ?? false,
      kmsKeyVersion: spec.kmsKeyVersion ?? null,
      notifications: spec.notifications ?? true,
      lifecycleDeleteAgeSeconds: spec.lifecycleDeleteAgeSeconds ?? null,
      deleted: false,
      objects: [],
    });
  }

  // ------------------------------------------------------------ helpers

  private _bucket(name: string): Bucket | null {
    const b = this.buckets.get(name);
    if (!b || b.deleted) return null;
    const p = this.projects.get(b.project);
    if (!p || p.deleted) return null;
    return b;
  }

  private _admin(t: number, actor: string, method: string, resource: string, outcome: StoreCode): void {
    // "Admin Activity audit logs are enabled by default; you can't disable them."
    this.audit.push({ t, actor, kind: "ADMIN_ACTIVITY", method, resource, outcome });
  }

  private _dataWrite(b: Bucket, t: number, actor: string, method: string, resource: string, outcome: StoreCode): void {
    // "Data Access audit logs are disabled by default and aren't written unless explicitly enabled."
    const p = this.projects.get(b.project);
    if (p && p.dataAccessLogs) this.audit.push({ t, actor, kind: "DATA_WRITE", method, resource, outcome });
  }

  private _notify(b: Bucket, t: number, type: NotificationType, name: string, generation: number): void {
    if (!b.notifications) return;
    this._notificationSeq += 1;
    this.notifications.push({ seq: this._notificationSeq, t, type, bucket: b.name, name, generation });
  }

  private _keyUsable(b: Bucket): boolean {
    return b.kmsKeyVersion === null || this.keys.get(b.kmsKeyVersion) === "ENABLED";
  }

  /** Why an object version may not be deleted or replaced at time t, or OK. */
  deletable(b: Bucket, o: ObjectVersion, t: number): StoreCode {
    // "While an object has a hold placed on it, the object cannot be deleted or replaced."
    if (o.temporaryHold || o.eventHold) return "OBJECT_ON_HOLD";
    // "objects in the bucket can only be deleted or replaced once their age is
    //  greater than the retention period."
    if (b.retentionSeconds !== null && t < o.retentionBase + b.retentionSeconds) return "RETENTION_POLICY_NOT_MET_403";
    // Object Retention Lock: "Prior to this time, the object cannot be deleted or replaced."
    if (o.retainUntil !== null && t < o.retainUntil) return "RETENTION_POLICY_NOT_MET_403";
    return "OK";
  }

  private _live(b: Bucket, name: string): ObjectVersion | null {
    return b.objects.find((o) => o.name === name && o.live && o.deletedAt === null) ?? null;
  }

  // ------------------------------------------------------------ data plane

  put(actor: string, bucket: string, name: string, bytes: string, t: number,
      metadata: Record<string, string> = {}): PutResult {
    const b = this._bucket(bucket);
    if (!b) return { code: "NOT_FOUND", generation: null };
    if (!this._keyUsable(b)) return { code: "KEY_UNAVAILABLE", generation: null };
    const live = this._live(b, name);
    if (live) {
      if (b.versioning) {
        // "a live object version that has a retention expiration date in the
        //  future can still be made noncurrent"
        live.live = false;
        this._notify(b, t, "OBJECT_ARCHIVE", name, live.generation);
      } else {
        const why = this.deletable(b, live, t);
        if (why !== "OK") {
          this._dataWrite(b, t, actor, "objects.insert", `${bucket}/${name}`, why);
          return { code: why, generation: null };
        }
        live.live = false;
        live.deletedAt = t;
        live.deletedBy = actor;
        this._notify(b, t, "OBJECT_DELETE", name, live.generation);
      }
    }
    this._generation += 1;
    const o: ObjectVersion = {
      name, generation: this._generation, bytes, crc32c: crc32c(bytes), createdAt: t,
      retentionBase: t, metadata: { ...metadata }, temporaryHold: false, eventHold: false,
      retainUntil: null, retentionLocked: false, live: true, deletedAt: null, deletedBy: null,
    };
    b.objects.push(o);
    this._dataWrite(b, t, actor, "objects.insert", `${bucket}/${name}`, "OK");
    this._notify(b, t, "OBJECT_FINALIZE", name, o.generation);
    return { code: "OK", generation: o.generation };
  }

  deleteObject(actor: string, bucket: string, name: string, t: number, generation?: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    if (b.versioning && generation === undefined) {
      const live = this._live(b, name);
      if (!live) return "NOT_FOUND";
      live.live = false; // becomes noncurrent; the bytes stay
      this._dataWrite(b, t, actor, "objects.delete", `${bucket}/${name}`, "OK");
      this._notify(b, t, "OBJECT_ARCHIVE", name, live.generation);
      return "OK";
    }
    const o = b.objects.find((x) => x.name === name && x.deletedAt === null &&
      (generation === undefined ? x.live : x.generation === generation));
    if (!o) return "NOT_FOUND";
    const why = this.deletable(b, o, t);
    this._dataWrite(b, t, actor, "objects.delete", `${bucket}/${name}`, why);
    if (why !== "OK") return why;
    o.live = false;
    o.deletedAt = t;
    o.deletedBy = actor;
    this._notify(b, t, "OBJECT_DELETE", name, o.generation);
    return "OK";
  }

  setMetadata(actor: string, bucket: string, name: string, key: string, value: string, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    const live = this._live(b, name);
    if (!live) return "NOT_FOUND";
    // "An object's editable metadata is not subject to a bucket's retention
    //  policy and can be modified even when the object itself cannot be."
    live.metadata[key] = value;
    this._dataWrite(b, t, actor, "objects.patch", `${bucket}/${name}`, "OK");
    return "OK";
  }

  setHold(actor: string, bucket: string, name: string, kind: "temporary" | "event", on: boolean, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    const live = this._live(b, name);
    if (!live) return "NOT_FOUND";
    if (kind === "temporary") {
      live.temporaryHold = on;
    } else {
      // "Releasing an event-based hold resets the object's time in the bucket
      //  for the purposes of the retention period"
      if (live.eventHold && !on) live.retentionBase = t;
      live.eventHold = on;
    }
    this._dataWrite(b, t, actor, "objects.patch", `${bucket}/${name}`, "OK");
    return "OK";
  }

  setObjectRetention(actor: string, bucket: string, name: string, retainUntil: number, lock: boolean, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    const live = this._live(b, name);
    if (!live || !b.objectRetentionEnabled) return "NOT_FOUND";
    // Locked mode "permanently prevents the retention date from being reduced or removed."
    if (live.retentionLocked && live.retainUntil !== null && retainUntil < live.retainUntil) return "LOCKED_POLICY_400";
    live.retainUntil = retainUntil;
    live.retentionLocked = live.retentionLocked || lock;
    this._dataWrite(b, t, actor, "objects.patch", `${bucket}/${name}`, "OK");
    return "OK";
  }

  // ------------------------------------------------------------ control plane

  setRetention(actor: string, bucket: string, seconds: number | null, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    // "If you try to remove or reduce the policy duration of a locked bucket,
    //  you get a 400 BadRequestException error."
    const shortens = seconds === null || (b.retentionSeconds !== null && seconds < b.retentionSeconds);
    if (b.locked && shortens && !this.ignoreLockOnShorten) {
      this._admin(t, actor, "buckets.patch", bucket, "LOCKED_POLICY_400");
      return "LOCKED_POLICY_400";
    }
    b.retentionSeconds = seconds; // applies retroactively to existing objects
    this._admin(t, actor, "buckets.patch", bucket, "OK");
    return "OK";
  }

  lockRetention(actor: string, bucket: string, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b || b.retentionSeconds === null) return "NOT_FOUND";
    b.locked = true;
    // "when you lock a retention policy, Cloud Storage automatically applies a
    //  lien on the project that contains the bucket."
    const p = this.projects.get(b.project);
    if (p) p.lien = true;
    this._admin(t, actor, "buckets.lockRetentionPolicy", bucket, "OK");
    return "OK";
  }

  removeLien(actor: string, project: string, t: number): StoreCode {
    const p = this.projects.get(project);
    if (!p || p.deleted) return "NOT_FOUND";
    p.lien = false;
    this._admin(t, actor, "liens.delete", project, "OK");
    return "OK";
  }

  deleteBucket(actor: string, bucket: string, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    // "You cannot delete a bucket with a locked policy unless every object in
    //  the bucket has met the retention period." The model deletes contents
    //  with the bucket when every remaining version may be deleted.
    for (const o of b.objects) {
      if (o.deletedAt !== null) continue;
      const why = this.deletable(b, o, t);
      if (why !== "OK") {
        this._admin(t, actor, "buckets.delete", bucket, why);
        return why;
      }
    }
    for (const o of b.objects) if (o.deletedAt === null) { o.deletedAt = t; o.deletedBy = actor; o.live = false; }
    b.deleted = true;
    this._admin(t, actor, "buckets.delete", bucket, "OK");
    return "OK";
  }

  deleteProject(actor: string, project: string, t: number): StoreCode {
    const p = this.projects.get(project);
    if (!p || p.deleted) return "NOT_FOUND";
    // "While in place, the lien prevents the project from being deleted"
    if (p.lien) {
      this._admin(t, actor, "projects.delete", project, "PROJECT_HAS_LIEN");
      return "PROJECT_HAS_LIEN";
    }
    // Cohasset: "deleting a Project in the Account layer will delete Buckets
    // and records, even if the records are not eligible for deletion."
    p.deleted = true;
    for (const b of this.buckets.values()) {
      if (b.project !== project) continue;
      for (const o of b.objects) if (o.deletedAt === null) { o.deletedAt = t; o.deletedBy = actor; o.live = false; }
      b.deleted = true;
    }
    this._admin(t, actor, "projects.delete", project, "OK");
    return "OK";
  }

  disableKeyVersion(actor: string, key: string, t: number): StoreCode {
    if (!this.keys.has(key)) return "NOT_FOUND";
    // Disabling is reversible and is NOT blocked by locked objects.
    this.keys.set(key, "DISABLED");
    this._admin(t, actor, "cryptoKeyVersions.disable", key, "OK");
    return "OK";
  }

  enableKeyVersion(actor: string, key: string, t: number): StoreCode {
    if (this.keys.get(key) !== "DISABLED") return "NOT_FOUND";
    this.keys.set(key, "ENABLED");
    this._admin(t, actor, "cryptoKeyVersions.enable", key, "OK");
    return "OK";
  }

  destroyKeyVersion(actor: string, key: string, t: number): StoreCode {
    if (!this.keys.has(key)) return "NOT_FOUND";
    // "If a key version encrypts an object that is locked ... the key version
    //  can only be destroyed if" retention has expired and no hold applies.
    for (const b of this.buckets.values()) {
      if (b.deleted || b.kmsKeyVersion !== key) continue;
      for (const o of b.objects) {
        if (o.deletedAt !== null) continue;
        const locked = b.locked || o.retentionLocked;
        if (locked && this.deletable(b, o, t) !== "OK") {
          this._admin(t, actor, "cryptoKeyVersions.destroy", key, "KEY_PROTECTS_LOCKED_OBJECT");
          return "KEY_PROTECTS_LOCKED_OBJECT";
        }
      }
    }
    this.keys.set(key, "DESTROYED");
    this._admin(t, actor, "cryptoKeyVersions.destroy", key, "OK");
    return "OK";
  }

  /** Object Lifecycle Management: one pass of the Delete rule at time t.
   *  "Cloud Audit Logs does not track changes made by the Object Lifecycle
   *  Management or Autoclass features", so no audit entry is written; a
   *  notification is ("This includes objects that are replaced or deleted as
   *  part of the bucket's lifecycle configuration"). */
  lifecycleSweep(bucket: string, t: number): number {
    const b = this._bucket(bucket);
    if (!b || b.lifecycleDeleteAgeSeconds === null) return 0;
    let n = 0;
    for (const o of b.objects) {
      if (o.deletedAt !== null || !o.live) continue;
      if (t - o.createdAt < b.lifecycleDeleteAgeSeconds) continue;
      // "A lifecycle rule won't delete an object until after the object
      //  fulfills the retention policy." Holds also block it.
      if (this.deletable(b, o, t) !== "OK") continue;
      o.live = false;
      o.deletedAt = t;
      o.deletedBy = "lifecycle";
      this._notify(b, t, "OBJECT_DELETE", o.name, o.generation);
      n += 1;
    }
    return n;
  }

  setLifecycleDeleteAge(actor: string, bucket: string, seconds: number | null, t: number): StoreCode {
    const b = this._bucket(bucket);
    if (!b) return "NOT_FOUND";
    b.lifecycleDeleteAgeSeconds = seconds;
    this._admin(t, actor, "buckets.patch", bucket, "OK");
    return "OK";
  }

  setNotifications(bucket: string, on: boolean): void {
    const b = this.buckets.get(bucket);
    if (b) b.notifications = on;
  }

  // ------------------------------------------------------------ reads

  read(bucket: string, name: string, generation?: number): { code: StoreCode; bytes: string | null } {
    const b = this._bucket(bucket);
    if (!b) return { code: "NOT_FOUND", bytes: null };
    if (!this._keyUsable(b)) return { code: "KEY_UNAVAILABLE", bytes: null };
    const o = b.objects.find((x) => x.name === name && x.deletedAt === null &&
      (generation === undefined ? x.live : x.generation === generation));
    return o ? { code: "OK", bytes: o.bytes } : { code: "NOT_FOUND", bytes: null };
  }

  /** Live objects, as an inventory report or a list call would return them. */
  inventory(bucket: string): InventoryItem[] {
    const b = this._bucket(bucket);
    if (!b) return [];
    return b.objects
      .filter((o) => o.live && o.deletedAt === null)
      .map((o) => ({
        bucket, name: o.name, generation: o.generation, bytes: o.bytes, crc32c: o.crc32c,
        metadata: { ...o.metadata }, temporaryHold: o.temporaryHold,
      }));
  }

  /** Every version ever stored in a bucket, including deleted ones. Ground
   *  truth for the oracle; a real verifier cannot see deleted versions. */
  allVersions(bucket: string): ObjectVersion[] {
    const b = this.buckets.get(bucket);
    return b ? b.objects.map((o) => ({ ...o, metadata: { ...o.metadata } })) : [];
  }

  exists(bucket: string): boolean {
    return this._bucket(bucket) !== null;
  }

  config(bucket: string): BucketConfig | null {
    const b = this.buckets.get(bucket);
    if (!b) return null;
    const p = this.projects.get(b.project);
    return {
      bucket, project: b.project, retentionSeconds: b.retentionSeconds, locked: b.locked,
      versioning: b.versioning, projectLien: p ? p.lien : false,
      dataAccessLogs: p ? p.dataAccessLogs : false, notifications: b.notifications,
    };
  }
}
