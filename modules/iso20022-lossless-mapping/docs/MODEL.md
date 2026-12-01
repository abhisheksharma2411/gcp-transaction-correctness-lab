# How this model departs from reality

Read this before trusting any number in `results/`. Every figure is a
*Simulated result* on a synthetic corpus whose shape I chose.

## The messages

- **Not schema-valid pacs.008.** The generator writes a pacs.008-shaped document
  with a subset of elements. There is no XSD validation, no CBPR+ or Fedwire
  usage-guideline rules, no business application header, no namespace handling
  beyond ignoring the root declaration, and exactly one transaction per message.
- **The XML reader is deliberately small.** It rejects comments, CDATA, mixed
  content and unknown entities. A real system needs a full, schema-validating
  parser, and the parser itself becomes part of what must be tested, because a
  parser that silently skips an element defeats any loss check built on it.
- **The corpus is not calibrated.** Feature probabilities (long references,
  accented names, ultimate parties, LEIs, long or structured remittance) were
  chosen so each appears dozens of times. They say nothing about how often these
  occur in any real payment flow. Which detector "wins" by how much depends on
  this mix.
- **Address and remittance content is invented.** Real structured addresses
  have more elements (department, floor, post box, country subdivision) and real
  remittance can be far larger.

## The targets

- **LEGACY is not Swift's translator and not MT103.** Field names describe roles,
  not real MT tags. Widths are this model's choices, except the 16-character
  references, which match the limit Clearstream's CBPR+ note states for MT202
  field 21. Real translation rules are published by Swift (MyStandards, the
  Translation Portal) and were not read for this lab.
- **The character set is modelled.** `toRestricted` keeps letters, digits and
  `/-?:().,'+ ` and strips accents or substitutes `.`. Real translators have
  their own replacement tables.
- **The translation codes are borrowed names.** TROK, TRAK, TRNR and TRFR follow
  the meanings in Clearstream's table. The precedence (TRFR over TRNR over TRAK)
  is mine. The failure code TRNK is not modelled, because the model's mapper never
  fails.
- **The planted defect is a planted defect.** `FIRST_REMITTANCE_LINE_ONLY` shows
  what happens when a mapper loses data it does not know it lost. It is not a
  claim about any real product.
- **CORE is one invented table.** Real internal systems differ in every column.
- **Only the down-translation direction is modelled.** Swift's contingency
  conversion of MT into ISO 20022, and enrichment generally, are not.

## The detector

- **It depends on the mapping contract in `src/inverse.ts`.** If the contract is
  wrong, the detector is wrong in the same way. The oracle is the check on that,
  but only for values of six characters or more.
- **Folded fields are judged by containment.** A value counts as present in a
  shared field if the text contains it as many times as the field's elements
  need, after subtracting copies explained by longer elements that arrived. A
  coincidental substring can still make a lost value look present. When copies
  are short, the *latest* elements in document order are judged missing; that
  is a heuristic, chosen because a cut removes the tail.
- **TRUNCATED versus DROPPED versus ALTERED is a best guess.** A value that was
  both truncated and transliterated is classed DROPPED. The binary question, was
  text lost, is what the tests and the oracle check.
- **Order and structure are only partly judged.** FOLDED records that structure
  was lost. The detector does not check that the text arrived in the right order
  or against the right party.

## The pipeline and Google Cloud

- **Nothing here touches Google Cloud.** Pub/Sub, Cloud Run, BigQuery and Cloud
  Storage are described in the article, not deployed. Redelivery, the repair
  route and the dead-letter path are simulated in memory; Pub/Sub's documented
  behaviour (at-least-once delivery, best-effort dead-lettering after an
  approximate number of attempts) is only approximated by a loop.
- **Idempotency is an in-memory map** keyed by the hash, the target and the
  version of the mapper, contract and policy. In production it is a `MERGE`
  keyed the same way. The version is part of the key on purpose: the first
  build keyed on the hash and target only, so a message resubmitted after a
  mapping fix got its old reject back and the repair loop could never close.
  Test L08 and mutation M11 cover it.
- **The original store is a map.** It shows the hash check, not durability,
  retention, encryption or access control.
- **The policies are examples.** STRICT and LENIENT show the shape of a decision;
  which elements must arrive intact is a business and compliance decision this
  model does not make for anyone.

## Known gaps in the tests

- Mutation M4 (trust one surviving copy) is caught only by unit test D07. The
  corpus-level tests miss it, because the lost copies are three-letter currency
  codes the oracle does not judge.
- Mutation M3 first reddened nothing. A single-site accent normalisation is
  masked by the per-field copy count, which catches the same loss another way.
  M3 now normalises at both comparison sites, as a shared helper would.
