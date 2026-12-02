# ADR-004: The checker and the oracle share no arithmetic with the producer

## Context

In five earlier modules of this programme, a checker and the thing it checked
called the same helper, so a bug in the helper made both wrong in the same way
and the check stayed green. Here the risk is the SHA-256 digest: the producer
computes a hash for the chain, and the verifier recomputes it.

## Decision

1. The producer (`src/producer.ts`) and the verifier (`src/verifier.ts`) each
   call `node:crypto` directly. Neither imports a hashing or serialising helper
   from the other. The only shared code is the standard library.
2. The verifier hashes the stored bytes as they are. It never rebuilds a record
   from fields, so a serialiser bug cannot cancel out.
3. The oracle (`src/oracle.ts`) computes no hash and parses no record. It
   compares the producer's own copy of each record with every version the store
   held, by string equality and timestamps.

## Evidence that it holds

Source mutation M11 makes the verifier's digest ignore its input. If the
producer shared that helper, the chain would still agree and the suite would
stay green. Instead 37 tests go red, including the clean week (`SC C0`) and the
oracle agreement test (`O01`). Mutation M6 removes the chain check entirely;
the oracle test stays green there because the index still names the change
(`REPLACED`), which is the defence in depth the article describes, and the
named chain tests (`V03`, `V04`) go red.

## What remains shared

The store model. Both the verifier's inputs and the oracle's ground truth come
from `src/store.ts`; a wrong store rule would give both the same wrong world.
`tests/store.test.ts` checks each store rule against the documented behaviour
in the documentation's own words, and `docs/MODEL.md` lists the departures.
