# ADR-002: One rule for wall-clock times, the same rule as the warehouse

## Context

A local time on a daylight-saving day can be missing (clocks jump forward) or
happen twice (clocks go back). A cut-off, a scheduled job and a report all
convert local times to instants, and if they convert differently the same
payment can belong to two business dates depending on who asks.

BigQuery documents its rule: a civil time in the skipped hour "is treated the
same as if it were written an hour later", and a civil time in the repeated
hour "is treated as if it's the earlier instance of that time".

## Options

1. **The BigQuery rule**: skipped → an hour later; repeated → the earlier.
2. **Earliest candidate in both cases**, which Article 21's deadline module uses,
   because for a deadline earlier is the safe direction.
3. **Refuse** ambiguous and missing times.

## Decision

Option 1 in `localToInstant`. `resolveLocal` still returns the full answer
(`unique`, `gap`, `overlap`) for code that needs to know.

## Why

This module converts local times mostly to *bucket* instants into business
dates, and the bucket is computed twice: once in the service, once in BigQuery
when someone reconciles. Two rules means two answers. Tests Z01 and Z02 pin the
module to BigQuery's own documented examples.

## What the alternative would have cost

Option 2 is better for deadlines and is the right choice there. Using it here
would make the service and the warehouse disagree for one hour a year in each
zone. Option 3 cannot be used for instants that already happened.

## Consequences

No cut-off in this module falls inside a daylight-saving change (16:45 versus
transitions between 01:00 and 03:00 local), so for cut-offs the rule never
applies. It matters for scheduled jobs, and for any business whose day ends
in the small hours.
