// An independent judge of text loss.
//
// It knows only what the generator wrote (the MessageSpec) and the rendered
// target text. It does not parse XML, does not know the contract in
// src/inverse.ts, and does not know any width or character set. It asks one
// question per value: does this exact string appear anywhere in what the
// target received?
//
// Short values (under six characters: country codes, currencies, building
// numbers, the transaction count) are not judged, because a two-letter code
// can appear inside an unrelated reference by chance. The detector's handling
// of those is covered by unit tests instead.

import type { MessageSpec } from "./corpus.ts";

export const MIN_JUDGED = 6;

export function specValues(m: MessageSpec): string[] {
  const out: string[] = [m.msgId, m.created, "1", "INDA", m.instrId, m.endToEndId, m.uetr, m.amount, m.ccy, m.valueDate, m.chargeBearer];
  if (m.ultimateDebtor) out.push(m.ultimateDebtor);
  for (const p of [m.debtor, m.creditor]) {
    out.push(p.name);
    const s = p.address.structured;
    if (s) out.push(s.strtNm, s.bldgNb, s.pstCd, s.twnNm, s.ctry);
    out.push(...(p.address.lines ?? []));
    if (p.lei) out.push(p.lei);
  }
  out.push(m.debtorAccount, m.debtorAgent, m.creditorAgent, m.creditorAccount);
  if (m.ultimateCreditor) out.push(m.ultimateCreditor);
  out.push(...m.remittanceLines);
  for (const inv of m.invoices) out.push(inv.number, inv.amount, inv.ccy);
  return out;
}

/** The text a target received, with field boundaries kept as NUL so no match spans two fields. */
export function receivedText(target: "LEGACY" | "CORE", rendered: string): string {
  if (target === "CORE") {
    return Object.values(JSON.parse(rendered) as Record<string, string>).join("\u0000");
  }
  return rendered
    .split("\n")
    .map((line) => (/^:[A-Z_]+:/.test(line) ? "\u0000" + line.replace(/^:[A-Z_]+:/, "") : line))
    .join("");
}

/** Non-overlapping occurrences of `v` in `text`. */
function occurrences(text: string, v: string): number {
  let n = 0;
  for (let p = text.indexOf(v); p >= 0; p = text.indexOf(v, p + v.length)) n++;
  return n;
}

/**
 * Values (six characters or longer) that did not arrive intact, as a sorted
 * multiset. A value must appear as many times as it occurs inside everything
 * the generator wrote: the same town can be one party's structured town name
 * and part of the other party's free-text address line, and finding it once
 * proves only one of them arrived.
 */
export function lostValues(m: MessageSpec, target: "LEGACY" | "CORE", rendered: string): string[] {
  const text = receivedText(target, rendered);
  const all = specValues(m);
  const distinct = new Set(all.filter((v) => v.length >= MIN_JUDGED));
  const lost: string[] = [];
  for (const v of distinct) {
    const want = all.reduce((n, w) => n + occurrences(w, v), 0);
    const missing = Math.max(0, want - occurrences(text, v));
    for (let i = 0; i < missing; i++) lost.push(v);
  }
  return lost.sort();
}
