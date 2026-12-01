# ADR-004: Unknown elements fail closed; structure loss is recorded, not rejected

## Context

The policy has to say, for each element, whether losing it rejects the message
or is recorded and tolerated. ISO 20022 message versions add elements, and
counterparties start using optional ones.

## Decision

1. An element no rule names is treated as must-carry: if it is lost, the
   message is rejected until someone writes a rule for it.
2. Losing only *structure* (a structured address folded into lines, structured
   remittance folded into text) is always recorded and never rejects by itself.
3. Transliteration of a party name (an accented letter replaced) is a separate,
   explicit setting: STRICT rejects it, LENIENT records it.

## Alternatives

- **Fail open on unknown elements.** No new element can ever stop the line, and
  no new element is ever reviewed. Mutation M5 does this; P01 goes red.
- **Reject on any structure loss.** Every message with a structured address
  would be rejected by a legacy target (490 of 500 messages lose structure in the
  legacy run), so the rule would be switched off within a day.
- **Treat transliteration like truncation.** Defensible for screening, and STRICT
  does it. LENIENT exists because the choice belongs to the business, and the
  rule should be written down either way.

## Consequences

- In the legacy run, STRICT rejects 246 of 500 messages and LENIENT 86. Both
  accept with zero unrecorded text loss.
- A new message version will reject messages until its elements have rules.
  That is the cost of rule 1, and it is the point.
