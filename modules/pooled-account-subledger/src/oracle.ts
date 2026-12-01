// An independent check that the synthetic world is what the scenario says it is.
//
// The reconciler is tested against hand-written expectations. This file guards
// the other half: that each planted break really changes the records by the
// amount its declaration claims, and that the clean world really balances.
//
// It shares no code with reconcile.ts. It imports no helper from it, sums with
// BigInt rather than number, and walks the raw arrays itself. If the reconciler's
// arithmetic were wrong, nothing here would agree with it by accident.

import type { BankId, Records } from "./types.ts";

export interface OracleFinding {
  ok: boolean;
  problems: string[];
}

function big(n: number): bigint {
  if (!Number.isSafeInteger(n)) throw new Error(`amount ${n} is not a safe integer of minor units`);
  return BigInt(n);
}

/** Every statement's lines add up to its own closing, and each day opens where the last closed. */
export function statementsConsistent(r: Records): OracleFinding {
  const problems: string[] = [];
  for (const bankId of ["bank-a", "bank-b"] as BankId[]) {
    const days = r.statements.filter((s) => s.bankId === bankId);
    let expectedOpening: bigint | null = null;
    for (const s of days) {
      let total = big(s.openingMinor);
      for (const l of s.lines) total += big(l.amountMinor);
      if (total !== big(s.closingMinor)) problems.push(`${bankId} ${s.day}: lines do not reach the stated closing`);
      if (expectedOpening !== null && big(s.openingMinor) !== expectedOpening) problems.push(`${bankId} ${s.day}: opening is not yesterday's closing`);
      expectedOpening = big(s.closingMinor);
    }
  }
  return { ok: problems.length === 0, problems };
}

/** Cash held minus the subledger total, per bank, at the close of a day. */
export function cashMinusLedger(r: Records, day: string): Record<BankId, bigint> {
  const k = r.calendar.indexOf(day);
  const out: Record<BankId, bigint> = { "bank-a": 0n, "bank-b": 0n };
  for (const s of r.statements) if (s.day === day) out[s.bankId] += big(s.closingMinor);
  for (const o of r.opening) out[o.bankId] -= big(o.balanceMinor);
  for (const p of r.postings) if (r.calendar.indexOf(p.day) <= k) out[p.bankId] -= big(p.amountMinor);
  return out;
}

/** Programme manager's balance minus the subledger's, per owner, at the close of a day. */
export function programMinusLedger(r: Records, day: string): Map<string, bigint> {
  const k = r.calendar.indexOf(day);
  const out = new Map<string, bigint>();
  const add = (who: string, v: bigint) => out.set(who, (out.get(who) ?? 0n) + v);
  for (const b of r.programBalances) if (b.day === day) add(b.beneficiaryId, big(b.balanceMinor));
  for (const o of r.opening) add(o.beneficiaryId, -big(o.balanceMinor));
  for (const p of r.postings) if (r.calendar.indexOf(p.day) <= k) add(p.beneficiaryId, -big(p.amountMinor));
  return out;
}

/** Compare the world's actual deltas with what a plant declared, relative to the clean world. */
export function plantMatchesDeclaration(
  clean: Records,
  planted: Records,
  declaredCash: Record<BankId, number>,
  declaredOwner: Record<string, number>,
): OracleFinding {
  const problems: string[] = [];
  const last = clean.calendar[clean.calendar.length - 1];
  const c0 = cashMinusLedger(clean, last);
  const c1 = cashMinusLedger(planted, last);
  for (const bankId of ["bank-a", "bank-b"] as BankId[]) {
    const actual = c1[bankId] - c0[bankId];
    if (actual !== big(declaredCash[bankId])) problems.push(`${bankId}: cash delta ${actual} but declared ${declaredCash[bankId]}`);
  }
  const o0 = programMinusLedger(clean, last);
  const o1 = programMinusLedger(planted, last);
  const owners = new Set([...o0.keys(), ...o1.keys(), ...Object.keys(declaredOwner)]);
  for (const who of owners) {
    const actual = (o1.get(who) ?? 0n) - (o0.get(who) ?? 0n);
    if (actual !== big(declaredOwner[who] ?? 0)) problems.push(`${who}: owner delta ${actual} but declared ${declaredOwner[who] ?? 0}`);
  }
  return { ok: problems.length === 0, problems };
}
