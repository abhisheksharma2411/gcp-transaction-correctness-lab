# ADR-003: Compare owners item by item, and use balances only as a backstop

## Context

The programme manager (the app the customer uses) keeps its own record of each
customer's money. The subledger keeps another. A deposit posted to the wrong
owner at the same bank (plant P6) leaves the bank's cash and the subledger total
in agreement. Only the owners disagree: one is 250.00 short, another 250.00
over.

## Decision

The owner check matches programme-manager items to subledger postings by
reference first. A reference both sides know, with the same amount but a
different owner, is `MISATTRIBUTED`, and the break names both owners. A
reference only the app knows is `PROGRAM_ONLY_ITEM`. Balances are compared
last, and only to catch what the item match could not explain
(`OWNER_UNEXPLAINED`).

## Alternative considered

Compare per-owner balances and pair equal-and-opposite differences.

## What the alternative would have cost

It finds a +250.00 and a −250.00 but cannot say which transaction caused them,
and two unrelated errors of the same size pair up as if they were one. Article
19 reports the same trap in settlement matching (a heuristic that scores a pair
of unrelated defects as a perfect match); it is cited, not reproduced, here.

## Consequences

- The owner check needs the programme manager's item-level records, not only
  its balances. An arrangement that delivers only daily balances cannot name a
  misattribution.
- Moves between banks are excluded from the owner check (they net to zero per
  owner). The cash check owns them.
- Control `NO_OWNER_CHECK` shows what is lost without it: P6 and P9, both silent.
