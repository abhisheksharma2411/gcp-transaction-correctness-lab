// What to do about a loss: reject the message, or accept it with a loss record.
//
// Every loss is recorded either way. The policy only decides whether the mapped
// form may be used at all. A shape the policy does not name is rejected: a new
// element in a new message version should stop the line until someone decides
// what it means.

import { shapeOf } from "./xml.ts";
import { isLoss, isTextLoss, type Finding } from "./detect.ts";
import type { TranslationCode } from "./targets.ts";

export type Severity = "REJECT" | "RECORD";
export type Decision = "ACCEPT" | "ACCEPT_WITH_RECORD" | "REJECT";
export type PolicyName = "STRICT" | "LENIENT";

const T = "CdtTrfTxInf";

/** Elements whose text must arrive intact, in every policy. */
const MUST_CARRY = [
  `${T}/PmtId/EndToEndId`,
  `${T}/PmtId/UETR`,
  `${T}/IntrBkSttlmAmt`,
  `${T}/IntrBkSttlmAmt/@Ccy`,
  `${T}/IntrBkSttlmDt`,
  `${T}/Dbtr/Nm`,
  `${T}/Cdtr/Nm`,
  `${T}/DbtrAcct/Id/Othr/Id`,
  `${T}/CdtrAcct/Id/Othr/Id`,
  `${T}/DbtrAgt/FinInstnId/BICFI`,
  `${T}/CdtrAgt/FinInstnId/BICFI`,
];

/** Elements whose loss is recorded and tolerated, in every policy. */
const RECORD_ONLY = [
  "GrpHdr/MsgId",
  "GrpHdr/CreDtTm",
  "GrpHdr/NbOfTxs",
  "GrpHdr/SttlmInf/SttlmMtd",
  `${T}/PmtId/InstrId`,
  `${T}/ChrgBr`,
  `${T}/Dbtr/PstlAdr`,
  `${T}/Cdtr/PstlAdr`,
  `${T}/Dbtr/Id/OrgId/LEI`,
  `${T}/Cdtr/Id/OrgId/LEI`,
  `${T}/RmtInf`,
];

const ULTIMATE = [`${T}/UltmtDbtr/Nm`, `${T}/UltmtCdtr/Nm`];

export interface Policy {
  name: PolicyName;
  rules: Array<{ prefix: string; severity: Severity }>;
  unknown: Severity;
  /**
   * What a transliterated party name costs (an accented letter replaced to fit
   * a restricted character set). STRICT treats it like any other change to a
   * must-carry name; LENIENT records it and lets the message through.
   */
  transliteratedName: Severity;
}

const NAMES = [`${T}/Dbtr/Nm`, `${T}/Cdtr/Nm`, ...ULTIMATE];

export const POLICIES: Record<PolicyName, Policy> = {
  STRICT: {
    name: "STRICT",
    rules: [
      ...MUST_CARRY.map((p) => ({ prefix: p, severity: "REJECT" as const })),
      ...ULTIMATE.map((p) => ({ prefix: p, severity: "REJECT" as const })),
      ...RECORD_ONLY.map((p) => ({ prefix: p, severity: "RECORD" as const })),
    ],
    unknown: "REJECT",
    transliteratedName: "REJECT",
  },
  LENIENT: {
    name: "LENIENT",
    rules: [
      ...MUST_CARRY.map((p) => ({ prefix: p, severity: "REJECT" as const })),
      ...ULTIMATE.map((p) => ({ prefix: p, severity: "RECORD" as const })),
      ...RECORD_ONLY.map((p) => ({ prefix: p, severity: "RECORD" as const })),
    ],
    unknown: "REJECT",
    transliteratedName: "RECORD",
  },
};

/** Longest matching rule wins; a rule matches its own shape and anything below it. */
export function severityOf(policy: Policy, path: string): Severity {
  const shape = shapeOf(path);
  let best: { len: number; sev: Severity } | null = null;
  for (const r of policy.rules) {
    if (shape === r.prefix || shape.startsWith(r.prefix + "/")) {
      if (best === null || r.prefix.length > best.len) best = { len: r.prefix.length, sev: r.severity };
    }
  }
  return best === null ? policy.unknown : best.sev;
}

export interface Ruling {
  decision: Decision;
  recorded: Finding[]; // every loss, structural or textual
  rejectedFor: Finding[]; // the text losses that forced a reject
}

export function decide(findings: Finding[], policy: Policy): Ruling {
  const recorded = findings.filter(isLoss);
  const rejectedFor = findings.filter((f) => {
    if (!isTextLoss(f)) return false;
    if (f.kind === "ALTERED" && NAMES.includes(shapeOf(f.path))) return policy.transliteratedName === "REJECT" && severityOf(policy, f.path) === "REJECT";
    return severityOf(policy, f.path) === "REJECT";
  });
  let decision: Decision = "ACCEPT";
  if (recorded.length > 0) decision = "ACCEPT_WITH_RECORD";
  if (rejectedFor.length > 0) decision = "REJECT";
  return { decision, recorded, rejectedFor };
}

/**
 * The baseline: act on the translator's own message-level code, as Clearstream's
 * note describes for in-flow translation (TROK or TRAK processed, TRNR or TRFR
 * rejected). It keeps no field-level record.
 */
export function decideByCode(code: TranslationCode | null): Decision {
  if (code === "TRNR" || code === "TRFR") return "REJECT";
  return "ACCEPT";
}
