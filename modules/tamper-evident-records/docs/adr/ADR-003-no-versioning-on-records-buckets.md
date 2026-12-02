# ADR-003: No Object Versioning on records buckets

## Context

Bucket Lock's page says: "In buckets that use Object Versioning, a live object
version that has a retention expiration date in the future can still be made
noncurrent". An upload under an existing name then succeeds: the original is
kept as a noncurrent version, but a reader who asks for the record by name gets
the new bytes. Without versioning, the same upload fails with
`retentionPolicyNotMet`.

## Options considered

1. **Versioning on**, so a correction can be written over a record and the
   original is still kept.
2. **Versioning off**; a correction is a new record with its own sequence
   number that refers to the one it corrects.

## Decision

Option 2.

## Why

Scenario D1 shows option 1: the store answers `OK` to an overwrite of a locked
record, every lock check stays green, and only the verifier (hash chain and the
index's first generation) notices. Scenario R2 shows option 2: the same
overwrite is refused. Cohasset's assessment lists versioning as something to
enable "if overwrite capability is required", with retention controls and
holds applied to each version separately. Records that a regulator reads do not
need overwrite.

## What it costs

Corrections become explicit records, so every reader must know to look for
them, and the index must link a correction to its original. That is the same
discipline as a correcting journal in a ledger.

## What would change the decision

A record type whose rules require keeping every draft or iteration as a
separate version of one record, under one name.
