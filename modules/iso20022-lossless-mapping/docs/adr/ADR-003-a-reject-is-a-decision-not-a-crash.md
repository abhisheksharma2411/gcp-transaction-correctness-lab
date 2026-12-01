# ADR-003: A reject is a decision, not a crash

## Context

On Google Cloud the validator runs on Cloud Run behind a Pub/Sub subscription.
Pub/Sub has a dead-letter topic for messages a subscriber cannot acknowledge.
It is tempting to reject a lossy message by not acknowledging it and letting it
fall into the dead-letter topic.

## Decision

A policy reject is acknowledged and published to a separate *repair* topic,
carrying the hash of the original and the loss record. The dead-letter topic is
kept for messages the step cannot process at all (they will not parse, or the
step keeps crashing).

## Alternatives

- **Nack and let it dead-letter.** Every reject is then retried until the
  delivery-attempt limit, which Pub/Sub lets you set "between 5 and 100", for an
  outcome that cannot change. Pub/Sub also says it forwards "on a best-effort
  basis", so the attempt count is approximate. And the dead-letter topic would
  mix "this message is malformed" with "this message is fine but would lose a
  must-carry element", which need different people.

## Consequences

- Test L03: a reject goes to repair on attempt 1. Test L04: an unparseable
  message is retried and dead-lettered after 5 attempts, and its bytes are
  still stored.
- Mutation M9 makes a reject throw; L01, L02, L03, L06 and L07 go red.
- Repair needs an owner and a way to resubmit; this module does not model the
  owner. It does model the resubmission: a result is cached under the version
  of the mapper, contract and policy, so the same bytes resubmitted after a fix
  are judged again (test L08; mutation M11 drops the version and L08 goes red).
