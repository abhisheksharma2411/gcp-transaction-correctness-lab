// Runs one scenario end to end and classifies what each check reported.

import { checksumOnly, countOnly, lockOnly } from "./baselines.ts";
import { truth } from "./oracle.ts";
import type { TruthRow } from "./oracle.ts";
import type { Outcome, Scenario } from "./scenarios.ts";
import type { Finding, FindingCode, VerifierOptions } from "./types.ts";
import { verify } from "./verifier.ts";
import { buildWorld } from "./world.ts";

export interface Run {
  id: string;
  responses: string[];
  findings: Finding[];
  counts: Partial<Record<FindingCode, number>>;
  outcomes: { lockOnly: Outcome; countOnly: Outcome; checksumOnly: Outcome; verifier: Outcome };
  truth: TruthRow[];
}

function outcome(findings: Finding[], targets: string[]): Outcome {
  if (findings.length === 0) return "silent";
  if (targets.length > 0 && findings.some((f) => targets.includes(f.subject))) return "named";
  return "flagged";
}

export function countByCode(findings: Finding[]): Partial<Record<FindingCode, number>> {
  const out: Partial<Record<FindingCode, number>> = {};
  for (const f of findings) out[f.code] = (out[f.code] ?? 0) + 1;
  return out;
}

export function runScenario(s: Scenario, opt: VerifierOptions = {}): Run {
  const w = buildWorld(s.options);
  const responses = s.plant(w);
  const input = w.verifierInput(s.now);
  const findings = verify(input, opt);
  const targets = s.expect.mustName;
  return {
    id: s.id,
    responses,
    findings,
    counts: countByCode(findings),
    outcomes: {
      lockOnly: outcome(lockOnly(input), targets),
      countOnly: outcome(countOnly(input), targets),
      checksumOnly: outcome(checksumOnly(input), targets),
      verifier: outcome(findings, targets),
    },
    truth: truth(w),
  };
}
