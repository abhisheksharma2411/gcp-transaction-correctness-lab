# iso20022-lossless-mapping

Companion lab for **Article 29 — ISO 20022 Without Losing the Data**.

An ISO 20022 payment message carries more than the formats it is often squeezed
into. Data is lost when the message is translated down to an older, narrower
format (the MT direction) or flattened into a bank's own tables. The mapped form
is still valid, so nothing errors. This module shows one way to make that loss
impossible to miss:

1. **Keep the original.** Store the message bytes first, under their SHA-256,
   and check the hash on every read.
2. **Detect loss field by field.** Read the mapped text back, and for every
   element of the original ask where the mapping contract says it should be and
   what survived: preserved, folded (text kept, structure lost), truncated,
   altered (characters replaced) or dropped.
3. **Reject or record, by policy.** A loss in a must-carry element rejects the
   message to a repair route. Any other loss is accepted *with a loss record*.
   An element the policy does not name is rejected. Nothing is lost silently.

```bash
make verify    # typecheck, 45 tests, report, byte-identical re-run, 11 source mutations, secret scan
make report    # writes results/results.json, results/report.md, results/worked-example.md
```

No cloud project, no credentials, no network. Node 22.18 or later. `npm install`
adds only `typescript` and `@types/node`, for the typecheck.

All data is synthetic: every party name starts with `Synthetic`, every agent
identifier uses the unassigned country code `XX`, and no message describes a
real payment, person, bank or account.

## What it shows (Simulated result)

500 synthetic pacs.008-shaped messages from seed 2911, mapped to two targets:
an MT103-shaped legacy format (`LEGACY`) and a flattened internal table
(`CORE`). A third run uses a legacy mapper with a planted defect: it reads only
the first unstructured remittance line (`LEGACY_DEFECT`).

| detector | LEGACY: text losses named | CORE | LEGACY_DEFECT |
|---|---:|---:|---:|
| target schema validity | 0 of 859 | 0 of 408 | 0 of 831 |
| '+' truncation marker | 579 of 859 | 0 of 408 | 410 of 831 |
| translator self-report (message code) | 0 of 859 | 0 of 408 | 0 of 831 |
| width pre-check | 343 of 859 | 246 of 408 | 310 of 831 |
| round-trip detector | 859 of 859 | 408 of 408 | 831 of 831 |

The self-report flags the right *messages* in `LEGACY` (378 of 378) but names no
field, and with the defective mapper it reports `TROK` on 23 messages that lost
remittance text. Acting on the message code alone (`TROK`/`TRAK` processed,
`TRNR`/`TRFR` rejected) accepts 85 legacy messages carrying 93 unrecorded text
losses; for the internal table, which has no code at all, it accepts all 500
and 408 losses go unrecorded. Under either policy here, zero.

Full tables: `results/report.md`. The worked example: `results/worked-example.md`.

## Layout

```
src/xml.ts          small XML reader (rejects what it does not support) and leaf flattening
src/corpus.ts       seeded synthetic message generator and XML writer; the worked example
src/targets.ts      the code under test: LEGACY and CORE mappers, rendering
src/inverse.ts      the mapping contract as the detector sees it, and the text readers
src/detect.ts       round-trip, field-level loss detection
src/policy.ts       STRICT and LENIENT policies; the code-only baseline
src/store.ts        original store keyed by SHA-256, verified on read
src/pipeline.ts     store, map, detect, decide; redelivery, repair route, dead letter
src/baselines.ts    four ordinary checks used as negative controls
src/oracle.ts       independent judge: knows only the generator's values and the rendered text
src/experiment.ts   runs the scenarios and counts
scripts/report.ts   writes results/
scripts/source-mutations.py   eleven source mutations, each with its declared red tests
docs/MODEL.md       every way this differs from real ISO 20022 and real Google Cloud
docs/adr/           four decisions and what the alternatives would have cost
docs/bigquery-tables.sql   illustrative DDL for the Google Cloud design (not executed)
```

## How the tests check themselves

- **An oracle that shares nothing with the detector.** `src/oracle.ts` reads no
  XML and no contract; it asks whether each value the generator wrote appears in
  the received text as often as it was written. It agrees with the detector on
  every message in all three scenarios (test E01). It does not judge values under
  six characters, which unit tests cover instead.
- **Eleven source mutations.** Each breaks one mechanism and must turn exactly its
  declared tests red; an unmutated copy must pass.
- **Mutation M4 is caught only by a unit test (D07).** The corpus-level checks
  cannot see a lost three-letter currency code, because the oracle does not
  judge short values. This is recorded rather than hidden.
