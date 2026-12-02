# tamper-evident-records

Companion lab for **Article 32 — Records a Regulator Can Trust**.

A locked Cloud Storage bucket refuses to change or delete a record early. It
cannot tell you a record is missing. This module models the store and adds the
missing half: a **completeness verifier** that proves every record a producer
numbered is still there, unchanged, or was deleted after its retention period
with the deletion logged, and that legal holds are actually set.

```bash
make verify    # typecheck, 64 tests, report, byte-identical re-run, 11 source mutations, secret scan
make report    # writes results/report.md, results/results.json, results/cost.json
```

No cloud project, no credentials, no network. Node 22.18 or later. `npm install`
adds only `typescript` and `@types/node`, for the typecheck.

## What it shows (Simulated result)

600 synthetic records in three streams over five days, in two locked buckets
split by retention class, with daily manifests in a third bucket in another
project. Twenty-one scenarios, each planted alone:

- **Eight tampering attempts the store refuses** (R1–R8): early delete,
  overwrite, shortening or removing a locked policy, deleting the bucket,
  deleting the project (lien), destroying the key version, an over-eager
  lifecycle rule.
- **Ten problems the store accepts or cannot see** (D1–D7, H2, H3, E2): an
  overwrite in a versioned bucket, edited metadata, a skipped lock step, a
  dropped upload, an injected record, delete-and-replace in an unlocked bucket,
  a deleted project, a legal hold on the register but never set, and disposals
  nobody logged.

| check | names the record | flags without naming | silent | false alarms |
|---|---:|---:|---:|---|
| lock-only | 0 | 2 | 8 | none |
| count-only | 0 | 6 | 4 | H1, E1 |
| checksum-only | 0 | 0 | 10 | none |
| completeness verifier | 10 | 0 | 0 | none |

Full numbers: `results/report.md`. Every expectation is a literal in
`src/scenarios.ts`, written before the run.

## How the tests can fail

- `tests/scenarios.test.ts` compares each scenario with its literal expectation,
  and `SC-harness` proves a wrong expectation is reported.
- `tests/oracle.test.ts` compares the verifier with an oracle that reads the
  producer's own copy of every record and every version the store ever held,
  using string equality only (no hashing, no parsing).
- `tests/controls.test.ts` switches each verifier mechanism off and asserts which
  scenarios go quiet.
- `scripts/source-mutations.py` edits the real source eleven ways; each edit must
  turn exactly its declared tests red, and the unmutated copy must pass.

## Layout

```
src/types.ts        records, manifests, findings
src/store.ts        the Cloud Storage model: retention, lock, holds, versioning, lien, keys, lifecycle, notifications, audit
src/producer.ts     sequence numbers, hash chain, daily manifests
src/indexer.ts      notification-fed index and disposal log (at-least-once, unordered)
src/verifier.ts     the completeness and integrity check
src/baselines.ts    lock-only, count-only, checksum-only
src/world.ts        the synthetic programme
src/scenarios.ts    21 scenarios with literal expectations
src/oracle.ts       ground truth, independent of the verifier
src/cost.ts         illustrative storage cost of long retention
scripts/report.ts   writes results/
docs/MODEL.md       every way this departs from Cloud Storage and from a real records system
docs/adr/           four decisions and what the alternatives would have cost
```

## Not legal advice

This is an engineering model. It does not say what SEC Rule 17a-4 or any other
rule requires of any firm, and using Google Cloud does not make a firm
compliant. Rule text and product behaviour were checked on 2026-12-01 and may
change.
