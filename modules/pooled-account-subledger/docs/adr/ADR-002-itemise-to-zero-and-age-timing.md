# ADR-002: Itemise every difference to zero, and give "in transit" an age limit

## Context

Some differences between the bank and the subledger are not errors. A deposit
credited to the owner today may reach the bank tomorrow. The FDIC's 2024
proposal (a proposal, not a rule in force) says as much: it expects daily
reconciliation "with the understanding that reconciling variances due to
unposted transactions and timing of transactions occurs".

Two shortcuts follow naturally, and both are wrong:

1. treat any difference under some amount as timing;
2. treat any unmatched ledger item as timing until someone looks.

## Decision

- Every bank-day difference is explained item by item. Each unmatched bank line
  and each unmatched ledger posting is either a named break or a timing item.
  Whatever is left over is itself a break, `UNEXPLAINED_RESIDUAL`.
- A timing item has an age, counted in business days. At
  `inTransitLimitDays` (2 in this module, a design parameter chosen for the
  lab, not taken from any rule) it becomes a break: `STALE_IN_TRANSIT`, or
  `CROSS_BANK_MOVE_UNFUNDED` when it is one leg of a move between banks.

## Alternatives considered

- **No age limit** (control `NO_AGEING`). P4 (a deposit that never arrives) and
  P5 (a move whose cash never moved) stay "in transit" all week. Nothing is
  raised. Both are missed.
- **No residual rule.** Control `BOOK_TRANSFERS` removes the cash test for moves
  between banks. The residual rule still raises an alarm on P5, as
  `UNEXPLAINED_RESIDUAL` per bank, but it cannot say why. The residual rule is
  a backstop: it guarantees an alarm, not a diagnosis.

## Consequences

- A timing item is visible every day it is open, with its age. Operators see
  money on its way rather than a difference that might be anything.
- The age limit is a trade-off. Too short and ordinary delays become breaks;
  too long and a real loss hides for days. P5 is detected on 2026-03-05, two
  business days after the move was posted. That delay is the price of not
  raising every same-day timing item as a break.
