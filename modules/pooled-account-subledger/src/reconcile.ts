// Daily three-way reconciliation for a pooled account programme.
//
// Two checks, run at the close of each business day:
//
//   cash  - per bank: the bank's stated closing balance against the sum of
//           every owner's subledger balance at that bank. The difference is
//           explained line by line, each unexplained item gets a cause, and
//           whatever is left over is itself a break (UNEXPLAINED_RESIDUAL).
//   owner - per owner: the programme manager's records against the subledger,
//           item by item, then balance by balance.
//
// The reconciler sees only the three record sets. It never sees the scenario's
// events, plants or expectations.

import type {
  BankDay,
  BankId,
  BankLine,
  Break,
  BreakCause,
  CheckName,
  DayResult,
  ReconcileOptions,
  Records,
  SubledgerPosting,
  TimingItem,
  Verdict,
} from "./types.ts";
import { BANKS, FULL_OPTIONS } from "./types.ts";

const OWNER_KINDS = new Set(["DEPOSIT", "WITHDRAWAL", "FEE", "INTEREST"]);

interface CashOutcome {
  bankDay: BankDay;
  breaks: Break[];
  timing: TimingItem[];
}

function dayIndex(records: Records, day: string): number {
  const i = records.calendar.indexOf(day);
  if (i < 0) throw new Error(`day ${day} is not in the business calendar`);
  return i;
}

function newBreak(cause: BreakCause, ref: string, banks: BankId[], amount: number, day: string, by: CheckName): Break {
  return { cause, ref, banks: [...banks], amountMinor: Math.abs(amount), firstSeenDay: day, seenBy: [by] };
}

function classifyLine(line: BankLine, knownRefs: Set<string>): BreakCause {
  if (line.kind === "FEE") return "FEE_NOT_ALLOCATED";
  if (line.kind === "INTEREST") return "INTEREST_NOT_ALLOCATED";
  if (line.kind === "DEPOSIT" && !knownRefs.has(line.ref)) return "UNALLOCATED_CASH";
  return "BANK_ONLY_ITEM";
}

/** The cash check for one bank (or for the pooled programme when perBank is off). */
function cashCheck(records: Records, banks: BankId[], day: string, opt: ReconcileOptions): CashOutcome {
  const k = dayIndex(records, day);
  const inScope = (d: string) => dayIndex(records, d) <= k;
  const lines = records.statements
    .filter((s) => banks.includes(s.bankId) && inScope(s.day))
    .flatMap((s) => s.lines);
  const postings = records.postings.filter((p) => banks.includes(p.bankId) && inScope(p.day));
  const stated = records.statements
    .filter((s) => banks.includes(s.bankId) && s.day === day)
    .reduce((sum, s) => sum + s.closingMinor, 0);
  const ledgerTotal =
    records.opening.filter((o) => banks.includes(o.bankId)).reduce((sum, o) => sum + o.balanceMinor, 0) +
    postings.reduce((sum, p) => sum + p.amountMinor, 0);
  const difference = stated - ledgerTotal;
  const label = banks.length === 1 ? banks[0] : banks.join("+");

  const bankDay: BankDay = {
    bankId: banks[0],
    day,
    statedClosingMinor: stated,
    ledgerTotalMinor: ledgerTotal,
    differenceMinor: difference,
    explainedMinor: 0,
    residualMinor: difference,
    linesExamined: lines.length,
    postingsExamined: postings.length,
  };

  if (!opt.matchLines) {
    const breaks = difference === 0 ? [] : [newBreak("UNEXPLAINED_DIFFERENCE", `sum:${label}`, banks, difference, day, "sum")];
    return { bankDay, breaks, timing: [] };
  }

  const candidates = opt.crossBankMovesAreBookEntries
    ? postings.filter((p) => p.kind !== "MOVE_OUT" && p.kind !== "MOVE_IN")
    : postings;
  const unmatchedLines: BankLine[] = [];
  const matchedRefs = new Set<string>();
  const pool = [...candidates];
  for (const line of lines) {
    const i = pool.findIndex((p) => p.ref === line.ref && p.bankId === line.bankId && p.amountMinor === line.amountMinor);
    if (i < 0) {
      unmatchedLines.push(line);
      continue;
    }
    matchedRefs.add(`${line.bankId}|${line.ref}`);
    pool.splice(i, 1);
  }

  const knownRefs = new Set(records.postings.filter((p) => inScope(p.day)).map((p) => p.ref));
  const breaks: Break[] = [];
  const timing: TimingItem[] = [];
  let explained = 0;

  for (const line of unmatchedLines) {
    explained += line.amountMinor;
    breaks.push(newBreak(classifyLine(line, knownRefs), line.ref, [line.bankId], line.amountMinor, day, "cash"));
  }
  for (const p of pool) {
    explained -= p.amountMinor;
    const outcome = classifyPosting(records, p, k, matchedRefs, opt);
    if (outcome === "TIMING") {
      timing.push({ ref: p.ref, bankId: p.bankId, amountMinor: p.amountMinor, postedDay: p.day, ageDays: k - dayIndex(records, p.day) });
      continue;
    }
    const b = newBreak(outcome, p.ref, [p.bankId], p.amountMinor, day, "cash");
    b.beneficiaryId = p.beneficiaryId;
    breaks.push(b);
  }

  bankDay.explainedMinor = explained;
  bankDay.residualMinor = difference - explained;
  if (bankDay.residualMinor !== 0) {
    breaks.push(newBreak("UNEXPLAINED_RESIDUAL", `residual:${label}`, banks, bankDay.residualMinor, day, "cash"));
  }
  return { bankDay, breaks, timing };
}

function classifyPosting(
  records: Records,
  p: SubledgerPosting,
  k: number,
  matchedRefs: Set<string>,
  opt: ReconcileOptions,
): BreakCause | "TIMING" {
  if (matchedRefs.has(`${p.bankId}|${p.ref}`)) return "DUPLICATE_POSTING";
  const age = k - dayIndex(records, p.day);
  if (!opt.ageing || age < opt.inTransitLimitDays) return "TIMING";
  if (p.kind === "MOVE_OUT" || p.kind === "MOVE_IN") return "CROSS_BANK_MOVE_UNFUNDED";
  return "STALE_IN_TRANSIT";
}

/** The owner check: programme manager against subledger, item by item, then by balance. */
function ownerCheck(records: Records, day: string): { breaks: Break[]; owners: number } {
  const k = dayIndex(records, day);
  const inScope = (d: string) => dayIndex(records, d) <= k;
  const items = records.programItems.filter((i) => inScope(i.day));
  const postings = records.postings.filter((p) => inScope(p.day) && OWNER_KINDS.has(p.kind));
  const refs = [...new Set([...items.map((i) => i.ref), ...postings.map((p) => p.ref)])].sort();
  const breaks: Break[] = [];
  const itemised = new Map<string, number>(); // programme minus ledger, per owner

  const bump = (who: string, by: number) => itemised.set(who, (itemised.get(who) ?? 0) + by);

  for (const ref of refs) {
    const pm = items.filter((i) => i.ref === ref);
    const led = postings.filter((p) => p.ref === ref);
    const pairedLedger = new Set<number>();
    const leftoverPm = pm.filter((i) => {
      const j = led.findIndex((p, n) => !pairedLedger.has(n) && p.beneficiaryId === i.beneficiaryId && p.amountMinor === i.amountMinor);
      if (j < 0) return true;
      pairedLedger.add(j);
      return false;
    });
    const leftoverLed = led.filter((_, n) => !pairedLedger.has(n));

    for (const i of leftoverPm) {
      const j = leftoverLed.findIndex((p) => p.amountMinor === i.amountMinor && p.beneficiaryId !== i.beneficiaryId);
      if (j >= 0) {
        const p = leftoverLed.splice(j, 1)[0];
        const b = newBreak("MISATTRIBUTED", ref, [p.bankId], p.amountMinor, day, "owner");
        b.beneficiaryId = p.beneficiaryId;
        b.programBeneficiaryId = i.beneficiaryId;
        breaks.push(b);
        bump(i.beneficiaryId, i.amountMinor);
        bump(p.beneficiaryId, -p.amountMinor);
        continue;
      }
      const b = newBreak("PROGRAM_ONLY_ITEM", ref, [], i.amountMinor, day, "owner");
      b.programBeneficiaryId = i.beneficiaryId;
      breaks.push(b);
      bump(i.beneficiaryId, i.amountMinor);
    }
    for (const p of leftoverLed) {
      const cause: BreakCause = pairedLedger.size > 0 ? "DUPLICATE_POSTING" : "LEDGER_ONLY_FOR_OWNER";
      const b = newBreak(cause, ref, [p.bankId], p.amountMinor, day, "owner");
      b.beneficiaryId = p.beneficiaryId;
      breaks.push(b);
      bump(p.beneficiaryId, -p.amountMinor);
    }
  }

  const owners = [...new Set(records.programBalances.map((b) => b.beneficiaryId))].sort();
  for (const who of owners) {
    const stated = records.programBalances.find((b) => b.beneficiaryId === who && b.day === day)?.balanceMinor ?? 0;
    const ledger =
      records.opening.filter((o) => o.beneficiaryId === who).reduce((s, o) => s + o.balanceMinor, 0) +
      records.postings.filter((p) => p.beneficiaryId === who && inScope(p.day)).reduce((s, p) => s + p.amountMinor, 0);
    const residual = stated - ledger - (itemised.get(who) ?? 0);
    if (residual !== 0) {
      const b = newBreak("OWNER_UNEXPLAINED", `owner:${who}`, [], residual, day, "owner");
      b.beneficiaryId = who;
      breaks.push(b);
    }
  }
  return { breaks, owners: owners.length };
}

/** Merge findings that describe the same break, keeping every check that saw it. */
export function mergeBreaks(found: Break[]): Break[] {
  const out = new Map<string, Break>();
  for (const b of found) {
    const key = `${b.cause}|${b.ref}`;
    const prev = out.get(key);
    if (!prev) {
      out.set(key, { ...b, banks: [...b.banks], seenBy: [...b.seenBy] });
      continue;
    }
    for (const bank of b.banks) if (!prev.banks.includes(bank)) prev.banks.push(bank);
    for (const by of b.seenBy) if (!prev.seenBy.includes(by)) prev.seenBy.push(by);
    prev.amountMinor = Math.max(prev.amountMinor, b.amountMinor);
    prev.beneficiaryId ??= b.beneficiaryId;
    prev.programBeneficiaryId ??= b.programBeneficiaryId;
    if (prev.firstSeenDay > b.firstSeenDay) prev.firstSeenDay = b.firstSeenDay;
  }
  return [...out.values()]
    .map((b) => ({ ...b, banks: [...b.banks].sort(), seenBy: [...b.seenBy].sort() }))
    .sort((x, y) => (x.ref < y.ref ? -1 : x.ref > y.ref ? 1 : x.cause < y.cause ? -1 : 1));
}

/** Reconcile one close of business. */
export function reconcileDay(records: Records, day: string, opt: ReconcileOptions = FULL_OPTIONS): DayResult {
  const groups: BankId[][] = opt.perBank ? BANKS.map((b) => [b]) : [[...BANKS]];
  const outcomes = groups.map((g) => cashCheck(records, g, day, opt));
  const owner = opt.ownerCheck ? ownerCheck(records, day) : { breaks: [], owners: 0 };
  return {
    day,
    bankDays: outcomes.map((o) => o.bankDay),
    ownersExamined: owner.owners,
    breaks: mergeBreaks([...outcomes.flatMap((o) => o.breaks), ...owner.breaks]),
    timing: outcomes.flatMap((o) => o.timing),
  };
}

export interface WeekResult {
  days: DayResult[];
  breaks: Break[]; // every break seen on any day, with the first day it was seen
  verdict: Verdict;
}

/** Reconcile every business day in order, as a scheduled job would. */
export function reconcileWeek(records: Records, opt: ReconcileOptions = FULL_OPTIONS): WeekResult {
  const days = records.calendar.map((d) => reconcileDay(records, d, opt));
  const breaks = mergeBreaks(days.flatMap((d) => d.breaks));
  return { days, breaks, verdict: verdictOf(days, opt) };
}

/**
 * A reconciliation that examined nothing has shown nothing. The idea is Article
 * 14's (an invariant reports the population it examined); this is a separate
 * implementation of it.
 */
export function verdictOf(days: DayResult[], opt: ReconcileOptions): Verdict {
  const lines = days.reduce((s, d) => s + d.bankDays.reduce((t, b) => t + b.linesExamined + b.postingsExamined, 0), 0);
  const owners = days.reduce((s, d) => s + d.ownersExamined, 0);
  if (lines === 0 || (opt.ownerCheck && owners === 0)) return "INCONCLUSIVE";
  return days.some((d) => d.breaks.length > 0) ? "BREAKS" : "RECONCILED";
}
