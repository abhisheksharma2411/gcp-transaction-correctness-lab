// Runs the corpus through each target and every detector, and counts.

import { generate, toXml, type MessageSpec } from "./corpus.ts";
import { leaves, parseXml, type Leaf } from "./xml.ts";
import { mapTo, render, type MapOptions, type Mapped, type TargetName } from "./targets.ts";
import { detect, isTextLoss, type Finding, type Kind } from "./detect.ts";
import { POLICIES, decide, decideByCode, type Decision, type PolicyName } from "./policy.ts";
import { plusMarker, schemaValid, selfReport, widthPrecheck, type BaselineName, type Verdict } from "./baselines.ts";
import { lostValues, MIN_JUDGED } from "./oracle.ts";

export const SEED = 2911;
export const CORPUS_SIZE = 500;

export type ScenarioName = "LEGACY" | "CORE" | "LEGACY_DEFECT";

export const SCENARIOS: Record<ScenarioName, { target: TargetName; options: MapOptions; title: string }> = {
  LEGACY: { target: "LEGACY", options: {}, title: "ISO 20022 to the MT103-shaped legacy target" },
  CORE: { target: "CORE", options: {}, title: "ISO 20022 to a flattened internal payments table" },
  LEGACY_DEFECT: {
    target: "LEGACY",
    options: { defect: "FIRST_REMITTANCE_LINE_ONLY" },
    title: "Legacy target, with a mapper that reads only the first remittance line",
  },
};

export type DetectorName = BaselineName | "ROUND_TRIP";
export const DETECTORS: readonly DetectorName[] = ["SCHEMA_VALID", "PLUS_MARKER", "SELF_REPORT", "WIDTH_PRECHECK", "ROUND_TRIP"];

export interface Row {
  spec: MessageSpec;
  raw: string;
  original: Leaf[];
  mapped: Mapped;
  rendered: string;
  findings: Finding[];
  verdicts: Record<DetectorName, Verdict>;
  oracleLost: string[];
}

export function runScenario(name: ScenarioName, corpus: MessageSpec[] = generate(SEED, CORPUS_SIZE)): Row[] {
  const sc = SCENARIOS[name];
  return corpus.map((spec) => {
    const raw = toXml(spec);
    const original = leaves(parseXml(raw));
    const mapped = mapTo(sc.target, original, sc.options);
    const rendered = render(mapped);
    const findings = detect(sc.target, original, rendered);
    const textLost = findings.filter(isTextLoss).map((f) => f.path);
    const verdicts: Record<DetectorName, Verdict> = {
      SCHEMA_VALID: schemaValid(mapped),
      PLUS_MARKER: plusMarker(mapped, rendered, original),
      SELF_REPORT: selfReport(mapped),
      WIDTH_PRECHECK: widthPrecheck(sc.target, original),
      ROUND_TRIP: { flagged: textLost.length > 0, paths: textLost }, // structure-only loss is reported separately
    };
    return { spec, raw, original, mapped, rendered, findings, verdicts, oracleLost: lostValues(spec, sc.target, rendered) };
  });
}

export interface DetectorScore {
  detector: DetectorName;
  lossesNamed: number; // text-loss instances whose path the detector named
  messagesWithLossFlagged: number;
  falseAlarms: number; // flagged, but the message lost no text (structure-only loss does not count)
}

export interface Summary {
  scenario: ScenarioName;
  title: string;
  messages: number;
  messagesWithTextLoss: number;
  messagesWithAnyLoss: number;
  textLossInstances: number;
  structureLossInstances: number;
  byKind: Record<Kind, number>;
  byElement: Record<string, number>;
  detectors: DetectorScore[];
  policies: Array<{ policy: PolicyName | "CODE_ONLY"; outcomes: Record<Decision, number>; silentLossInstances: number; acceptedMessagesWithSilentLoss: number }>;
  selfReportCodes: Record<string, number>;
  oracle: { judgedValues: number; lostJudged: number; agreeingMessages: number; minLength: number };
}

const generic = (path: string) => path.replace(/\[\d+\]/g, "").replace(/^CdtTrfTxInf\//, "");

/** Values (six characters or longer) the round-trip detector says did not arrive intact. */
/**
 * The same multiset as the oracle's, implied by the detector's findings: for
 * each distinct value, how many copies of it the text losses took away. A value
 * also counts where it sits inside a longer lost value (a town inside a lost
 * free-text address line), because the oracle counts it there too.
 */
export function detectorLostValues(findings: Finding[]): string[] {
  const count = (text: string, v: string) => {
    let n = 0;
    for (let p = text.indexOf(v); p >= 0; p = text.indexOf(v, p + v.length)) n++;
    return n;
  };
  const lost = findings.filter(isTextLoss);
  const distinct = new Set(findings.map((f) => f.value).filter((v) => v.length >= MIN_JUDGED));
  const out: string[] = [];
  for (const v of distinct) {
    const k = lost.reduce((n, f) => n + count(f.value, v), 0);
    for (let i = 0; i < k; i++) out.push(v);
  }
  return out.sort();
}

export function summarise(name: ScenarioName, rows: Row[]): Summary {
  const byKind: Record<Kind, number> = { PRESERVED: 0, FOLDED: 0, TRUNCATED: 0, ALTERED: 0, DROPPED: 0 };
  const byElement: Record<string, number> = {};
  let textLossInstances = 0;
  let structureLossInstances = 0;
  for (const r of rows) {
    for (const f of r.findings) {
      byKind[f.kind]++;
      if (isTextLoss(f)) {
        textLossInstances++;
        const g = generic(f.path);
        byElement[g] = (byElement[g] ?? 0) + 1;
      }
      if (f.kind === "FOLDED") structureLossInstances++;
    }
  }
  const hasText = (r: Row) => r.findings.some(isTextLoss);
  const hasAny = (r: Row) => r.findings.some((f) => f.kind !== "PRESERVED");

  const detectors: DetectorScore[] = DETECTORS.map((d) => {
    let lossesNamed = 0;
    let messagesWithLossFlagged = 0;
    let falseAlarms = 0;
    for (const r of rows) {
      const v = r.verdicts[d];
      const named = new Set(v.paths);
      lossesNamed += r.findings.filter((f) => isTextLoss(f) && named.has(f.path)).length;
      if (hasText(r) && v.flagged) messagesWithLossFlagged++;
      if (!hasText(r) && v.flagged) falseAlarms++;
    }
    return { detector: d, lossesNamed, messagesWithLossFlagged, falseAlarms };
  });

  const policies: Summary["policies"] = [];
  for (const p of ["STRICT", "LENIENT", "CODE_ONLY"] as const) {
    const outcomes: Record<Decision, number> = { ACCEPT: 0, ACCEPT_WITH_RECORD: 0, REJECT: 0 };
    let silent = 0;
    let silentMsgs = 0;
    for (const r of rows) {
      const textLosses = r.findings.filter(isTextLoss);
      let decision: Decision;
      let recordedPaths: Set<string>;
      if (p === "CODE_ONLY") {
        decision = decideByCode(r.mapped.selfReport);
        recordedPaths = new Set();
      } else {
        const ruling = decide(r.findings, POLICIES[p]);
        decision = ruling.decision;
        recordedPaths = new Set(ruling.recorded.map((f) => f.path));
      }
      outcomes[decision]++;
      if (decision !== "REJECT") {
        const s = textLosses.filter((f) => !recordedPaths.has(f.path)).length;
        silent += s;
        if (s > 0) silentMsgs++;
      }
    }
    policies.push({ policy: p, outcomes, silentLossInstances: silent, acceptedMessagesWithSilentLoss: silentMsgs });
  }

  const selfReportCodes: Record<string, number> = {};
  for (const r of rows) {
    const c = r.mapped.selfReport ?? "none";
    selfReportCodes[c] = (selfReportCodes[c] ?? 0) + 1;
  }

  let judged = 0;
  let lostJudged = 0;
  let agreeing = 0;
  for (const r of rows) {
    judged += r.original.filter((l) => l.value.length >= MIN_JUDGED).length;
    lostJudged += r.oracleLost.length;
    if (JSON.stringify(r.oracleLost) === JSON.stringify(detectorLostValues(r.findings))) agreeing++;
  }

  return {
    scenario: name,
    title: SCENARIOS[name].title,
    messages: rows.length,
    messagesWithTextLoss: rows.filter(hasText).length,
    messagesWithAnyLoss: rows.filter(hasAny).length,
    textLossInstances,
    structureLossInstances,
    byKind,
    byElement: Object.fromEntries(Object.entries(byElement).sort(([a], [b]) => a.localeCompare(b))),
    detectors,
    policies,
    selfReportCodes: Object.fromEntries(Object.entries(selfReportCodes).sort(([a], [b]) => a.localeCompare(b))),
    oracle: { judgedValues: judged, lostJudged, agreeingMessages: agreeing, minLength: MIN_JUDGED },
  };
}
