# ADR-004: A new calendar version re-plans future items, never past ones

## Context

On 17 June 2021 the Juneteenth law was approved, and federal offices observed
the holiday the next day. Any system that had already computed a date of 18 June
for something not yet done had a date that one of its calendars no longer
allowed. (Federal Reserve Financial Services operated normally that day; the
bank in this module's scenario is synthetic and chooses to close.)

Article 21's dispute module takes the opposite position for deadlines: an open
case keeps the rule set it was created with, because an approval has attested
to that deadline.

## Options

1. **Never recompute.** Every item keeps the calendar version it was decided with.
2. **Recompute everything** under the new version.
3. **Re-plan items whose date is now closed and has not yet passed; report the
   rest.**

## Decision

Option 3 (`impactOf`). Every decision stores the calendar version it used; an
audit compares that with the version in force at the decision's own instant.

## Why

A transfer scheduled for a day the bank is now closed cannot execute on that
day, whatever version it was planned under. Never recomputing (option 1) leaves
18 items in the scenario dated for a closed day. Recomputing everything
(option 2) rewrites the record of decisions already acted on. A deadline is
different: it is a promise made to someone else, so Article 21's rule is right
for deadlines and this rule is right for execution dates.

## What the alternative would have cost

Option 3 needs a notification path to whoever owned the item (the customer, the
operations team), which the module does not model. It also needs the decision
time of each item, which most systems store, and the calendar version, which
most do not.

## Consequences

The version audit flags all 48 decisions a stale service made after the new
version was published, including 2 whose answer happened to be the same. A check
on answers alone would have missed those two.
