// The per-owner record one partner bank can read for its own pooled account.
//
// The FDIC's 2024 proposal (a proposal, not a rule in force) would have a bank
// keep, for each custodial account, the beneficial owners, the balance owed to
// each, and the ownership category, with direct access when a third party keeps
// the records. This view is a small model of that idea: one bank, one day, only
// the owners whose money that bank holds. Field names are this module's own; the
// proposal's file layout (its appendix A) is not reproduced.

import type { BankId, Records } from "./types.ts";

export interface OwnerRecord {
  bankId: BankId;
  asOfDay: string;
  ownerId: string;
  ownershipCategory: "SINGLE"; // the only category this synthetic programme uses
  currentBalanceMinor: number;
  accruedInterestMinor: number; // interest is not allocated in this model, so always 0
}

/** Build one bank's view. `filterByBank` exists so a negative control can turn it off. */
export function bankView(records: Records, bankId: BankId, day: string, filterByBank = true): OwnerRecord[] {
  const k = records.calendar.indexOf(day);
  if (k < 0) throw new Error(`day ${day} is not in the business calendar`);
  const atBank = (b: BankId) => !filterByBank || b === bankId;
  const balances = new Map<string, number>();
  for (const o of records.opening) {
    if (atBank(o.bankId)) balances.set(o.beneficiaryId, (balances.get(o.beneficiaryId) ?? 0) + o.balanceMinor);
  }
  for (const p of records.postings) {
    if (!atBank(p.bankId) || records.calendar.indexOf(p.day) > k) continue;
    balances.set(p.beneficiaryId, (balances.get(p.beneficiaryId) ?? 0) + p.amountMinor);
  }
  return [...balances.entries()]
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([ownerId, currentBalanceMinor]) => ({
      bankId,
      asOfDay: day,
      ownerId,
      ownershipCategory: "SINGLE" as const,
      currentBalanceMinor,
      accruedInterestMinor: 0,
    }));
}

/** Which owners hold money at which bank, read straight from the opening and the postings. */
export function ownersAt(records: Records, bankId: BankId): Set<string> {
  const s = new Set<string>();
  for (const o of records.opening) if (o.bankId === bankId) s.add(o.beneficiaryId);
  for (const p of records.postings) if (p.bankId === bankId) s.add(p.beneficiaryId);
  return s;
}
