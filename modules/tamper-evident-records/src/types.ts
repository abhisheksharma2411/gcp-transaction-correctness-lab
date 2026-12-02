// Shared types. Time is always an integer number of seconds since the
// synthetic epoch (t = 0 is 2027-01-04T00:00:00Z, a Monday). Nothing in src/
// reads the wall clock; every function that needs the time is given it.

export const DAY = 86_400;
// Cloud Storage counts a year as 365.25 days for retention periods.
export const YEAR = 31_557_600;

/** What the store answers. Names ending in a status code are documented
 *  Cloud Storage errors; the others are names this model gives to refusals
 *  the documentation describes without naming an error code. */
export type StoreCode =
  | "OK"
  | "RETENTION_POLICY_NOT_MET_403"
  | "LOCKED_POLICY_400"
  | "OBJECT_ON_HOLD"
  | "PROJECT_HAS_LIEN"
  | "KEY_PROTECTS_LOCKED_OBJECT"
  | "KEY_UNAVAILABLE"
  | "NOT_FOUND";

export type NotificationType = "OBJECT_FINALIZE" | "OBJECT_DELETE" | "OBJECT_ARCHIVE";

export interface Notification {
  seq: number;
  t: number;
  type: NotificationType;
  bucket: string;
  name: string;
  generation: number;
}

export interface AuditEntry {
  t: number;
  actor: string;
  kind: "ADMIN_ACTIVITY" | "DATA_WRITE";
  method: string;
  resource: string;
  outcome: StoreCode;
}

export interface ObjectVersion {
  name: string;
  generation: number;
  bytes: string;
  crc32c: number;
  createdAt: number;
  /** Start of the bucket-retention clock: creation, or event-hold release. */
  retentionBase: number;
  metadata: Record<string, string>;
  temporaryHold: boolean;
  eventHold: boolean;
  /** Object Retention Lock: retain-until time and whether it is locked. */
  retainUntil: number | null;
  retentionLocked: boolean;
  live: boolean;
  deletedAt: number | null;
  deletedBy: string | null;
}

/** One row of the inventory a verifier can read: a live object. */
export interface InventoryItem {
  bucket: string;
  name: string;
  generation: number;
  bytes: string;
  crc32c: number;
  metadata: Record<string, string>;
  temporaryHold: boolean;
}

export interface BucketConfig {
  bucket: string;
  project: string;
  retentionSeconds: number | null;
  locked: boolean;
  versioning: boolean;
  projectLien: boolean;
  dataAccessLogs: boolean;
  notifications: boolean;
}

/** The daily manifest a producer writes for one stream. */
export interface Manifest {
  stream: string;
  day: number;
  firstSeq: number;
  lastSeq: number;
  count: number;
  headHash: string;
  retainUntil: number;
}

/** Index rows written from storage notifications (BigQuery in the design). */
export interface IndexRow {
  bucket: string;
  name: string;
  generation: number;
  sha256: string;
  metadata: Record<string, string>;
  t: number;
}

export interface DispositionRow {
  bucket: string;
  name: string;
  generation: number;
  t: number;
}

export interface HoldRegisterEntry {
  name: string;
  matter: string;
  since: number;
}

export type FindingCode =
  // records
  | "MISSING"
  | "ALTERED"
  | "REPLACED"
  | "INJECTED"
  | "DISPOSED_EARLY"
  | "DISPOSED_UNDER_HOLD"
  | "DISPOSED_UNLOGGED"
  | "HOLD_NOT_APPLIED"
  | "METADATA_DRIFT"
  | "MANIFEST_GAP"
  // configuration
  | "BUCKET_NOT_LOCKED"
  | "RETENTION_TOO_SHORT"
  | "NO_PROJECT_LIEN"
  | "DATA_ACCESS_LOGS_OFF"
  | "NOTIFICATIONS_OFF"
  // baselines
  | "COUNT_MISMATCH"
  | "CHECKSUM_MISMATCH";

export type Severity = "CRITICAL" | "WARNING" | "INFO";

export interface Finding {
  code: FindingCode;
  severity: Severity;
  subject: string;
  detail: string;
}

export interface VerifierInput {
  now: number;
  inventory: InventoryItem[];
  manifests: Manifest[];
  index: IndexRow[];
  dispositions: DispositionRow[];
  holds: HoldRegisterEntry[];
  config: BucketConfig[];
  /** stream -> bucket holding its records */
  streamBucket: Record<string, string>;
  /** bucket -> retention the records in it require, in seconds */
  requiredRetention: Record<string, number>;
}

/** Switches the source-level mutations and controls can use. All default false. */
export interface VerifierOptions {
  skipChain?: boolean;
  skipManifestRange?: boolean;
  trustAbsence?: boolean;
  skipHoldRegister?: boolean;
  skipIndex?: boolean;
}
