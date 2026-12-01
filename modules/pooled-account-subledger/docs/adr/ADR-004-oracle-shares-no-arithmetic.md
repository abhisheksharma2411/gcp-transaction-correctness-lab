# ADR-004: The test oracle shares no arithmetic with the reconciler

## Context

Five earlier modules in this programme shipped a checker that called the same
helper as the code it checked, so a bug in the helper would have been invisible
to both. That is the defect this ADR exists to avoid.

## Decision

Three separate sources of truth, none derived from another:

1. **Expectations are literals.** Each plant in `src/scenario.ts` declares its
   expected cause, ref, banks, amount, owners and first day by hand. The tests
   compare the reconciler's output with those literals.
2. **The plants are checked by an independent oracle.** `src/oracle.ts` walks
   the raw record arrays itself, sums with `BigInt`, and imports nothing from
   `src/reconcile.ts`. It confirms that each plant changes cash-minus-ledger
   and programme-minus-ledger by exactly what the plant declares, and that the
   clean world balances.
3. **The bank view sums separately.** `src/view.ts` computes per-owner balances
   with its own loop; test V03 compares its total with the reconciler's ledger
   total.

## What is still shared, stated plainly

- The record types in `src/types.ts`.
- The scenario builder's arithmetic (statement closings, app balances). The
  oracle checks the statements' internal consistency (S01, S04), so a builder
  bug in closings would be caught; a builder bug in app balances would make the
  oracle and the reconciler both see the same wrong app balance.
- The JavaScript runtime. All amounts are safe integers of minor units and the
  oracle refuses anything else.

## Guards

- S06: a plant declared with the wrong amount is caught by the oracle.
- S07: a statement whose lines do not reach its closing is caught.
- C-guard (identity): a fresh copy of the full options reproduces the full
  result cell for cell.
