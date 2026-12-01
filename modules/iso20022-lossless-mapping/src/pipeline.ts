// One validator step, as it would run on Cloud Run behind a Pub/Sub push
// subscription, modelled in memory.
//
// Order matters: the original is stored before anything else happens, so no
// later step can lose it. A business reject is a decision, not a crash: the
// message is routed to repair and acknowledged. Only a message the step cannot
// process at all (it will not parse) is left unacknowledged, retried, and
// eventually dead-lettered.
//
// A result is cached by the hash of the bytes, the target and the version of
// the mapper, contract and policy that produced it. A redelivery under the same
// version changes nothing; a resubmission after a fix (a new version) is judged
// again. Keying on the hash alone would return the old reject for ever.

import { leaves, parseXml, shapeOf } from "./xml.ts";
import { mapTo, render, type MapOptions, type TargetName, type TranslationCode } from "./targets.ts";
import { detect, type Finding } from "./detect.ts";
import { decide, type Decision, type Policy } from "./policy.ts";
import { OriginalStore } from "./store.ts";

export type Route = "MAPPED" | "REPAIR";

export interface Envelope {
  key: string; // SHA-256 of the original bytes
  uetr: string;
  target: TargetName;
  version: string; // mapper, contract and policy version that produced this result
  decision: Decision;
  route: Route;
  mapped: string | null; // withheld when rejected
  recorded: Finding[];
  rejectedFor: Finding[];
  selfReport: TranslationCode | null;
}

export interface Context {
  target: TargetName;
  policy: Policy;
  store: OriginalStore;
  envelopes: Map<string, Envelope>;
  /** Version of the mapper, mapping contract and policy. A fix to any of them is a new version. */
  version: string;
  mapOptions?: MapOptions;
}

export function processMessage(raw: string, ctx: Context): Envelope {
  const key = ctx.store.put(raw);
  const id = `${key}|${ctx.target}|${ctx.version}`;
  const seen = ctx.envelopes.get(id);
  if (seen) return seen; // a redelivery changes nothing

  const ls = leaves(parseXml(raw));
  const mapped = mapTo(ctx.target, ls, ctx.mapOptions ?? {});
  const text = render(mapped);
  const findings = detect(ctx.target, ls, text);
  const ruling = decide(findings, ctx.policy);
  const uetr = ls.find((l) => shapeOf(l.path) === "CdtTrfTxInf/PmtId/UETR")?.value ?? "";

  const env: Envelope = {
    key,
    uetr,
    target: ctx.target,
    version: ctx.version,
    decision: ruling.decision,
    route: ruling.decision === "REJECT" ? "REPAIR" : "MAPPED",
    mapped: ruling.decision === "REJECT" ? null : text,
    recorded: ruling.recorded,
    rejectedFor: ruling.rejectedFor,
    selfReport: mapped.selfReport,
  };
  ctx.envelopes.set(id, env);
  return env;
}

export interface Delivery {
  outcome: Route | "DEAD_LETTER";
  attempts: number;
  envelope: Envelope | null;
}

/** Pub/Sub's side of the exchange: redeliver on failure, dead-letter after maxAttempts. */
export function deliver(raw: string, ctx: Context, maxAttempts = 5): Delivery {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const env = processMessage(raw, ctx);
      return { outcome: env.route, attempts: attempt, envelope: env };
    } catch {
      // not acknowledged; Pub/Sub will try again
    }
  }
  return { outcome: "DEAD_LETTER", attempts: maxAttempts, envelope: null };
}

/** Reads elements back from the stored original, for a consumer that needs what the mapped form lost. */
export function rehydrate(store: OriginalStore, env: Envelope, shape: string): string[] {
  const ls = leaves(parseXml(store.get(env.key)));
  return ls.filter((l) => shapeOf(l.path) === shape).map((l) => l.value);
}
