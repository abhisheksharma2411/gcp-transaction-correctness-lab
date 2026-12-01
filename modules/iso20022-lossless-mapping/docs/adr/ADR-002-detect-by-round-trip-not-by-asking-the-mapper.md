# ADR-002: Detect loss by round trip, not by asking the mapper

## Context

Three signals already exist in most pipelines: the target format validates, the
translator reports a message-level code, and a cut field may end in `+`. Each
says something; none says which element was lost.

## Decision

After mapping, read the rendered text back with a reader that shares no code
with the mapper. For every leaf of the original, look up where the mapping
contract (`src/inverse.ts`) says it lands, and classify what survived. Check the
detector with an oracle that knows only the generator's values and the received
text.

## Alternatives

- **Trust the translator's code.** In the legacy run it flags the right 378
  messages and names no field. With a mapper that loses data it does not know
  about, it reports `TROK` on 23 messages that lost text. An internal table has
  no code at all.
- **Trust the `+` marker.** Names 579 of 859 legacy losses. It cannot see an
  element with no field to put a `+` in (ultimate parties, LEI), and a value that
  really ends in `+` looks like a cut (6 false alarms). An internal table usually
  has no marker.
- **Check widths before mapping.** Names 343 of 859. It sees long values, not
  drops, transliteration, or the way items start on new lines.
- **Have the mapper emit a field-level loss list.** Cheaper, and the obvious
  choice. It shares every bug with the mapper: a loss the mapper does not know it
  caused is not in the list. That is exactly the defect planted in
  `LEGACY_DEFECT`.

## Consequences

- The contract is a second artefact to maintain beside the mapper. When they
  disagree, the detector reports a loss: that is intended.
- The detector and the contract can be wrong together. The oracle covers values
  of six or more characters; unit tests cover the rest (see MODEL.md).
- Mutation M3, which normalises accents in the detector the way the mapper does,
  is caught by the oracle (E01), not only by unit tests.
