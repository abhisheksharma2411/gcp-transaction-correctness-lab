# What this model is, and where it is wrong

`src/store.ts` is a small in-memory model of the Cloud Storage behaviour the
article depends on. It is not Cloud Storage, and nothing here was run against a
real bucket. Each rule in the store quotes the documentation page it models
(checked 2026-12-01). This file lists every departure I know of. Where a
departure matters to a claim in the article, the article says so.

## The store

- **Error names.** `RETENTION_POLICY_NOT_MET_403` and `LOCKED_POLICY_400` follow
  documented errors (`403 - retentionPolicyNotMet`, `400 BadRequestException`).
  `OBJECT_ON_HOLD`, `PROJECT_HAS_LIEN`, `KEY_PROTECTS_LOCKED_OBJECT` and
  `KEY_UNAVAILABLE` are names I gave to refusals the documentation describes
  without naming an error. Real responses differ.
- **Bucket deletion.** The real service refuses to delete a bucket that still
  has objects; tools delete the objects first. The model deletes contents with
  the bucket when every version may be deleted, and refuses otherwise. The
  locked-bucket rule ("You cannot delete a bucket with a locked policy unless
  every object in the bucket has met the retention period") is the one tested.
- **Project deletion.** The model deletes a project's buckets and records at
  once. In reality a deleted project enters a pending-deletion period and can be
  restored for a time; the model ignores that window. It also sends no storage
  notifications for records lost with a project. I do not know whether real
  notifications fire in that case, and the verifier does not depend on them
  (it reports the loss as `MISSING`).
- **Liens.** The model applies one boolean lien per project when a policy is
  locked. Real liens have reasons and origins, there can be several, and the
  Resource Manager liens page carried a Preview banner on 2026-12-01.
- **Keys.** One key version per bucket; no rotation, no re-encryption, no
  scheduled-for-destruction period (30 days by default in Cloud KMS). The model
  lets a key version be **disabled** at any time even when it protects locked
  objects. The Cloud Storage page documents a limit on destroying such a key
  version and is silent on disabling; the model assumes disabling is allowed,
  which is the riskier reading.
- **Listing does not need the key.** `inventory()` returns bytes even while the
  key is disabled; `read()` does not. A real verifier reading object contents
  would fail with the key disabled.
- **Object Retention Lock** is modelled only far enough to block deletion
  before a retain-until time and to refuse shortening a locked one. The
  scenarios use Bucket Lock.
- **Versioning.** A versioned delete without a generation makes the live
  version noncurrent; the bytes stay. Soft delete is not modelled at all: in the
  model a deleted object is gone. On Google Cloud, soft delete (seven days by
  default) adds a recovery window and a storage cost.
- **Lifecycle** runs exactly when `lifecycleSweep` is called, over every object.
  The real service acts asynchronously, can take "24 to 72 hours or longer" on
  large buckets, and configuration changes take up to 24 hours to apply.
- **Notifications** are delivered when the world drains them. The model
  duplicates every seventh message and reverses odd days' batches to exercise
  at-least-once, unordered delivery; it never loses one except when a scenario
  turns notifications off. Real delivery has no time guarantee and a
  notification that cannot be delivered "may" be deleted after 7 days.
- **Audit logs.** Admin Activity entries for control-plane calls; Data Access
  `DATA_WRITE` entries only when the project enables them; none for lifecycle
  deletions. No `DATA_READ`, no detailed audit logging mode, no log routing or
  log-bucket retention. Nothing in the verifier reads the audit log; the tests
  check only that the model writes it the way the documentation describes.
- **Checksums.** CRC32C is computed once at write time and never decays. The
  checksum-only baseline therefore can never fire; that is the point it makes
  (bytes read equal bytes stored), not a measurement of Cloud Storage.
- **Time** is integer seconds from a synthetic epoch. A year is 31,557,600 s,
  the conversion Cloud Storage documents for retention periods.

## The programme

- Three streams, five days, forty records a stream a day: 600 records. Real
  volumes are many orders of magnitude larger; nothing here measures speed.
- One producer per stream, single-threaded, so sequence numbers are gap-free by
  construction. A real producer that runs in parallel needs a sequencer, and
  gap-free numbering across retries is its own problem.
- The manifest says no record of a day may be gone before the start of that day
  plus the retention period. That is up to about 16 hours more lenient than the
  true per-record date. A deletion inside that window would be reported as an
  on-time disposal by the verifier and as early by the oracle. No scenario
  plants one.
- Manifests are trusted. They are written to a locked bucket in a second
  project and the verifier believes them. A producer that writes a false
  manifest defeats the check.
- The index is written from notifications within the same drain as the write,
  so it records the metadata as written. A real index writer running late
  could index a value that had already been changed.

## The verifier

- It reads live objects only. It cannot see noncurrent or deleted versions, by
  design; recovering an original from a noncurrent generation is described in
  the article, not implemented.
- It trusts the legal-hold register it is given.
- It checks configuration it is told about; a records bucket missing from the
  configuration list is not reported as such (scenario D7 shows the effect:
  once the project is deleted, the lock-only check has nothing to look at).

## The oracle

`src/oracle.ts` reads the producer's own copy of what it meant to write and
every version the store ever held, and compares with string equality. It
computes no hash and parses no record, so it is independent of the verifier's
digest and parser. It is not independent of the store model: if the model
misplaced a deletion, both would see the same wrong world.

## Cost

`src/cost.ts` multiplies GiB held by a list price. It ignores operation
charges, retrieval (except one worked number), network, soft-delete storage,
logging, early-deletion charges, discounts and price changes over eight years.
It is an illustrative example, not a quote.
