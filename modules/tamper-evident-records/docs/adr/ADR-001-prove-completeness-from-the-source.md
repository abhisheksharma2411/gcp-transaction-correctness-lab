# ADR-001: Prove completeness from the source, not from the store

## Context

A locked bucket proves that what is in it has not been changed or deleted
early. It cannot say what should be in it. A record that was never uploaded,
or that was removed while the bucket was not yet locked, leaves no trace in the
bucket. Rule 17a-4(f)(2)(ii) asks the system to "Verify automatically the
completeness and accuracy of the processes for storing and retaining records
electronically".

## Options considered

1. **Trust the store.** List the bucket and treat what is there as complete.
2. **Use the audit trail.** Enable Data Access `DATA_WRITE` logs and treat the
   log of writes as the list of what should be there.
3. **Number at the source.** Each producer gives every record a gap-free
   sequence number and the previous record's hash, and writes a daily manifest
   (range, count, hash of the last record) to a separate locked bucket in a
   separate project. A verifier compares the three: manifests, live inventory,
   and the disposal log.

## Decision

Option 3.

## Why

Option 1 cannot see scenario D4, an upload that failed after the producer had
numbered it. Option 2 records writes that happened, so it cannot see a write
that never happened either, and Cloud Audit Logs "does not track changes made
by the Object Lifecycle Management" feature, so it cannot explain an absence
after retention. Only the producer knows what it meant to write.

## What it costs

A sequencer per stream, a manifest writer, a second project and bucket, and a
daily job. Sequence numbers must be gap-free across retries, which is a design
problem of its own (the model avoids it with one single-threaded producer).
The manifests become the thing an attacker would forge, so they live in a
different project with different administrators.

## What would change the decision

A source system that already produces a numbered, signed journal (a ledger
with gap-free sequence numbers, for example) can supply the manifest; the
records system then only has to carry it.
