# Pooled account subledger: report

All figures are a **Simulated result** from a synthetic programme: six owners, two partner banks, five business days (2026-03-02 to 2026-03-06). Regenerate with `make report`.

Clean world verdict: **RECONCILED**. All-plants verdict: **BREAKS**.

## Breaks found with every plant present

| ref | cause | banks | owner (ledger) | owner (app) | amount | first seen | seen by |
|---|---|---|---|---|---:|---|---|
| ach-u02-0302 | STALE_IN_TRANSIT | bank-a | u02 | - | 120.00 | 2026-03-04 | cash |
| ach-u05-0304 | MISATTRIBUTED | bank-b | u06 | u05 | 250.00 | 2026-03-04 | owner |
| fee-a-0303 | FEE_NOT_ALLOCATED | bank-a | - | - | 25.00 | 2026-03-03 | cash |
| int-b-0305 | INTEREST_NOT_ALLOCATED | bank-b | - | - | 18.40 | 2026-03-05 | cash |
| mv-u03-0303 | CROSS_BANK_MOVE_UNFUNDED | bank-a, bank-b | u03 | - | 400.00 | 2026-03-05 | cash |
| promo-u02-0305 | PROGRAM_ONLY_ITEM | - | - | u02 | 30.00 | 2026-03-05 | owner |
| unk-b-0305 | UNALLOCATED_CASH | bank-b | - | - | 75.00 | 2026-03-05 | cash |
| wd-u04-0304 | DUPLICATE_POSTING | bank-b | u04 | - | 60.00 | 2026-03-04 | cash, owner |

## Cash against subledger, per bank, at each close

| day | bank | bank says | subledger says | difference | itemised | residual | open timing items |
|---|---|---:|---:|---:|---:|---:|---:|
| 2026-03-02 | bank-a | 4,700.00 | 4,820.00 | -120.00 | -120.00 | 0.00 | 1 |
| 2026-03-02 | bank-b | 2,850.00 | 2,850.00 | 0.00 | 0.00 | 0.00 | 0 |
| 2026-03-03 | bank-a | 4,675.00 | 4,920.00 | -245.00 | -245.00 | 0.00 | 3 |
| 2026-03-03 | bank-b | 3,250.00 | 3,650.00 | -400.00 | -400.00 | 0.00 | 1 |
| 2026-03-04 | bank-a | 5,125.00 | 4,870.00 | 255.00 | 255.00 | 0.00 | 1 |
| 2026-03-04 | bank-b | 3,440.00 | 3,780.00 | -340.00 | -340.00 | 0.00 | 1 |
| 2026-03-05 | bank-a | 5,125.00 | 4,870.00 | 255.00 | 255.00 | 0.00 | 0 |
| 2026-03-05 | bank-b | 3,623.40 | 3,870.00 | -246.60 | -246.60 | 0.00 | 0 |
| 2026-03-06 | bank-a | 5,050.00 | 4,795.00 | 255.00 | 255.00 | 0.00 | 0 |
| 2026-03-06 | bank-b | 3,623.40 | 3,870.00 | -246.60 | -246.60 | 0.00 | 0 |

Programme-wide difference at 2026-03-06 (both banks summed): 8.40.

## Worked example: bank-a at the close of 2026-03-04

- bank statement closing: 5,125.00
- sum of owner balances in the subledger: 4,870.00
- difference: 255.00
- break STALE_IN_TRANSIT ach-u02-0302 120.00
- break FEE_NOT_ALLOCATED fee-a-0303 25.00
- timing mv-u03-0303 ledger -400.00 age 1 day(s)
- residual after itemising: 0.00

## The offsetting pair: P6 run alone, close of 2026-03-04

- bank-b: bank says 3,500.00, subledger says 3,500.00, difference 0.00
- u05: app shows 550.00, subledger holds 300.00, app minus subledger 250.00
- u06: app shows 2,150.00, subledger holds 2,400.00, app minus subledger -250.00
- break MISATTRIBUTED ach-u05-0304: subledger owner u06, app owner u05, 250.00

P5 run alone, close of 2026-03-06: bank-a difference 400.00; bank-b difference -400.00; both banks summed 0.00.

## Negative controls: each plant run on its own

N = named correctly; A = raised some alarm but not the right one; . = silent. P3 is money in transit: silence is correct.

| variant | removes | P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8 | P9 | named | clean-world alarms |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---:|---:|
| FULL | nothing | N | N | N | N | N | N | N | N | N | 9 of 9 | 0 |
| IDENTITY | nothing (harness guard) | N | N | N | N | N | N | N | N | N | 9 of 9 | 0 |
| SUM_ONLY_PER_BANK | line matching, causes and the owner check; keeps one total per bank | A | A | A | A | A | . | A | A | . | 0 of 9 | 0 |
| SUM_ONLY_PROGRAM | everything but one total across both banks | A | A | A | A | . | . | A | A | . | 0 of 9 | 0 |
| NO_OWNER_CHECK | the programme-manager comparison | N | N | N | N | N | . | N | N | . | 7 of 9 | 0 |
| BOOK_TRANSFERS | the cash test for moves between banks | N | N | N | N | A | N | N | N | N | 8 of 9 | 0 |
| NO_AGEING | the in-transit age limit | N | N | N | . | . | N | N | N | N | 7 of 9 | 0 |

## Plants

- **P1** bank charges an account fee nobody allocated -> FEE_NOT_ALLOCATED
- **P2** bank credits interest nobody allocated -> INTEREST_NOT_ALLOCATED
- **P3** deposit posted today, cash arrives tomorrow (timing, not a break) -> timing item only
- **P4** deposit credited to the owner, cash never arrives -> STALE_IN_TRANSIT
- **P5** owner moved to another bank in the ledger, cash never moved -> CROSS_BANK_MOVE_UNFUNDED
- **P6** deposit posted to the wrong owner at the same bank -> MISATTRIBUTED
- **P7** withdrawal posted twice in the ledger, paid once by the bank -> DUPLICATE_POSTING
- **P8** money arrives at the bank with no owner -> UNALLOCATED_CASH
- **P9** the app shows a credit the ledger and the bank never had -> PROGRAM_ONLY_ITEM

## Bank view at 2026-03-06 (what one bank could read directly)

- bank-a: u01 1,825.00; u02 870.00; u03 2,100.00
- bank-b: u03 400.00; u04 680.00; u05 390.00; u06 2,400.00
