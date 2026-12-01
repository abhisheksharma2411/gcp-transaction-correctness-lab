# ADR-001: 29 February plus one year is 28 February

## Context

Adding a year or a month to a date can land on a day that does not exist:
29 February 2024 + 1 year, 31 January + 1 month. Something has to decide what
the answer is. Microsoft's 2012 Azure post-mortem describes code that added one
to the year field and produced 29 February 2013, "an invalid date that caused
the certificate creation to fail". JavaScript's `Date` does the opposite: it
accepts 29 February 2025 and silently returns 1 March.

## Options

1. **Clamp to the last day of the target month** (28 February; 30 September for
   31 March + 6 months).
2. **Roll forward to the first day of the next month** (1 March).
3. **Refuse** and make the caller choose.

## Decision

Clamp (option 1), in one function (`addMonths`), with `addYears` defined as
twelve months. Property P1 compares it with an independent Date-based oracle.

## Why

- Clamping keeps the result inside the month the caller asked for. A one-year
  term that starts in February ends in February.
- Rolling forward is what `Date` does by accident, so a codebase that rolls
  forward cannot tell its policy from its bug (planted bug B2).
- Refusing pushes the decision to every caller, and most will add a fallback
  without thinking about it.

## What the alternative would have cost

Rolling forward is defensible for some contracts, and some products or
contracts may specify it. Where a contract names its own rule, that rule wins
and this function must not be used; the cost of a single module-wide policy is
that such contracts need their own, named function. Refusing would have cost a
decision at every call site.

## Consequences

`addYears(addYears(d, 1), -1)` is not always `d`: 2024-02-29 → 2025-02-28 →
2024-02-28. No test asserts that round trip, because it is not true.
