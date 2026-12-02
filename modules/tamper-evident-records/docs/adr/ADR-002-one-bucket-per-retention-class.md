# ADR-002: One locked bucket per retention class

## Context

Bucket Lock sets one retention period for every object in a bucket, and a
locked period can be increased but never reduced. Cohasset's assessment
(December 2023) lists among the regulated entity's responsibilities "Setting
the fixed retention duration associated with Bucket Lock to the longest
retention period for all records to be stored in the Bucket." Records with
different required periods therefore pay for the longest period if they share
a bucket.

## Options considered

1. **One bucket, locked at the longest period** (six years in the model).
2. **One bucket per retention class**, each locked at its own period (three and
   six years in the model).
3. **One bucket with Object Retention Lock**, each object carrying its own
   retain-until time in locked mode.

## Decision

Option 2, with event-based holds for records whose clock starts at an event
(for example, a period that runs from when an account closes).

## Why

Option 1 keeps the three-year records for six. With the illustrative numbers in
`results/cost.json` (20 GiB a day, half three-year, half six-year, Archive in
us-central1), it holds 43,830 GiB at year six instead of 32,873, a third more
storage for as long as the records keep arriving. Option 3 avoids that but moves the retention decision into
every write: a wrong retain-until time on one object is locked in, and the
assessment notes the regulated entity must transmit "an appropriate Retain
Until Time and a locked retention mode with each record". Option 2 puts the
decision in a few bucket policies that can be reviewed before they are locked.

## What it costs

Routing at write time (which class is this record?), more buckets to configure
and monitor, and a decision that cannot be undone if the classes were drawn
wrong: a record placed in the three-year bucket that needed six can only be
fixed by increasing that whole bucket's period.

## What would change the decision

Retention periods that vary per record by more than a handful of classes, or
periods measured from per-record events at large volume, favour Object
Retention Lock.
