// Four ordinary checks a team might already have, used as negative controls
// against the round-trip detector. Each returns the paths it would name and
// whether it flags the message at all.

import { shapeOf, type Leaf } from "./xml.ts";
import { homeOf, lastLines } from "./inverse.ts";
import type { Mapped } from "./targets.ts";

export type BaselineName = "SCHEMA_VALID" | "PLUS_MARKER" | "SELF_REPORT" | "WIDTH_PRECHECK";

export interface Verdict {
  flagged: boolean;
  paths: string[];
}

const LEGACY_WIDTH: Record<string, number> = {
  MSG_REF: 16, CREATED: 19, TX_COUNT: 3, SETTLEMENT: 4, SENDER_REF: 16, END_TO_END: 16, UETR: 36,
  VALUE_DATE: 10, CURRENCY: 3, AMOUNT: 15, CHARGES: 4, ORDERING_ACCOUNT: 34, ORDERING_INSTITUTION: 11,
  ACCOUNT_WITH_INSTITUTION: 11, BENEFICIARY_ACCOUNT: 34,
  ORDERING_CUSTOMER: 140, BENEFICIARY: 140, REMITTANCE: 140,
};
const CORE_WIDTH: Record<string, number> = {
  msg_id: 35, created_at: 19, tx_count: 3, settlement_method: 4, instr_ref: 35, e2e_ref: 35, uetr: 36,
  value_date: 10, ccy: 3, amount: 18, charge_bearer: 4, payer_name: 35, payer_address: 70, payer_lei: 20,
  payer_account: 34, payer_bank: 11, payee_bank: 11, payee_name: 35, payee_address: 70, payee_account: 34,
  remittance: 140,
};
const LEGACY_SET = /^[A-Za-z0-9/\-?:().,'+ ]*$/;

/** The target's own format rules: widths, line counts, character set. The mapper never breaks them. */
export function schemaValid(m: Mapped): Verdict {
  const widths = m.target === "LEGACY" ? LEGACY_WIDTH : CORE_WIDTH;
  const ok = m.fields.every((f) => {
    if (!(f.name in widths)) return false;
    if (m.target === "CORE") return f.lines[0].length <= widths[f.name];
    const fixed = widths[f.name] < 140;
    if (fixed) return f.lines.length === 1 && f.lines[0].length <= widths[f.name] && LEGACY_SET.test(f.lines[0]);
    return f.lines.length <= 4 && f.lines.every((l) => l.length <= 35 && LEGACY_SET.test(l));
  });
  return { flagged: !ok, paths: [] };
}

/** The '+' convention: a field whose last character is '+' was cut. Names every path homed in that field. */
export function plusMarker(m: Mapped, rendered: string, original: Leaf[]): Verdict {
  if (m.target !== "LEGACY") return { flagged: false, paths: [] };
  const marked = new Set<string>();
  for (const [field, last] of lastLines(rendered)) if (last.endsWith("+")) marked.add(field);
  const paths = original
    .filter((l) => {
      const h = homeOf("LEGACY", shapeOf(l.path));
      return h.kind !== "none" && marked.has(h.field);
    })
    .map((l) => l.path);
  return { flagged: marked.size > 0, paths };
}

/** The translator's message-level code. Flags anything but TROK; names no field. */
export function selfReport(m: Mapped): Verdict {
  return { flagged: m.selfReport !== null && m.selfReport !== "TROK", paths: [] };
}

/** Before mapping: does any value, or any shared field's total, exceed the target width? */
export function widthPrecheck(target: "LEGACY" | "CORE", original: Leaf[]): Verdict {
  const widths = target === "LEGACY" ? LEGACY_WIDTH : CORE_WIDTH;
  const paths: string[] = [];
  const totals = new Map<string, { len: number; paths: string[] }>();
  for (const l of original) {
    const h = homeOf(target, shapeOf(l.path));
    if (h.kind === "exact" && l.value.length > widths[h.field]) paths.push(l.path);
    if (h.kind === "folded") {
      const t = totals.get(h.field) ?? { len: 0, paths: [] };
      t.len += l.value.length;
      t.paths.push(l.path);
      totals.set(h.field, t);
    }
  }
  for (const [field, t] of totals) if (t.len > widths[field]) paths.push(...t.paths);
  return { flagged: paths.length > 0, paths };
}
