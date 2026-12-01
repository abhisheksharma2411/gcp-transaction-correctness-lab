# ADR-001: Keep the original bytes, not a cleaned-up copy

## Context

Every mapped form loses something. The only complete record of what a
counterparty sent is the message itself.

## Decision

Store the raw message bytes before any other step, keyed by their SHA-256.
Check the hash on every read and refuse a mismatch. Keep the original in a
`STRING` or `BYTES` column (or a Cloud Storage object), never only as a parsed
or converted form.

## Alternatives

- **Store it as a BigQuery `JSON` value.** Attractive for querying, and worth
  having as a *derived* column. As the only copy it fails: BigQuery documents
  that when a JSON value is created, "Whitespace characters aren't preserved",
  "The order of the members of an object isn't guaranteed or preserved", and "If
  an object has duplicate keys, the first key that's found is preserved." Any of
  those changes the bytes and the hash, so the stored "original" could not be
  proved to be what arrived.
- **Store the parsed leaves.** Loses everything the parser skipped, which is
  exactly the class of loss this module looks for.
- **Store only the mapped form plus a loss record.** Records *that* something
  was lost but not *what*, so no consumer can get it back.

## Consequences

- Storage grows with every message, including rejected and unparseable ones
  (test L04 keeps those too).
- Test L05 plants a store that collapses whitespace; its reads are refused.
- Mutation M7 removes the hash check, and L05 goes red.
