// A synthetic programme: six owners, two partner banks, one business week.
//
// The world is written once as a list of events. Each event says what the bank
// statement, the platform subledger and the programme manager each recorded
// about it. A clean event is recorded the same way by all three. A planted break
// is an event the three records disagree about, in one declared way.
//
// The builder's arithmetic (statement closings, programme-manager balances)
// lives here and only here. The reconciler never sees an event, a plant or an
// expectation; it sees the three record sets, as a real one would.

import type {
  BankId,
  BankLineKind,
  BankStatement,
  BreakCause,
  OpeningPosition,
  PostingKind,
  ProgramBalance,
  ProgramItem,
  Records,
  SubledgerPosting,
} from "./types.ts";

export const CALENDAR = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"];

export const OPENING: OpeningPosition[] = [
  { beneficiaryId: "u01", bankId: "bank-a", balanceMinor: 120_000 },
  { beneficiaryId: "u02", bankId: "bank-a", balanceMinor: 80_000 },
  { beneficiaryId: "u03", bankId: "bank-a", balanceMinor: 250_000 },
  { beneficiaryId: "u04", bankId: "bank-b", balanceMinor: 95_000 },
  { beneficiaryId: "u05", bankId: "bank-b", balanceMinor: 30_000 },
  { beneficiaryId: "u06", bankId: "bank-b", balanceMinor: 175_000 },
];

export interface LedgerLeg {
  beneficiaryId: string;
  bankId: BankId;
  day: string;
  kind: PostingKind;
  amountMinor: number;
}

export interface WorldEvent {
  ref: string;
  bank: { bankId: BankId; day: string; kind: BankLineKind; amountMinor: number } | null;
  ledger: LedgerLeg[];
  program: { beneficiaryId: string; day: string; amountMinor: number } | null;
}

/** Ordinary activity. Every record agrees about every one of these. */
export const CLEAN_EVENTS: WorldEvent[] = [
  agreed("dep-u01-0302", "u01", "bank-a", "2026-03-02", "DEPOSIT", 20_000),
  agreed("wd-u04-0302", "u04", "bank-b", "2026-03-02", "WITHDRAWAL", -15_000),
  agreed("dep-u06-0303", "u06", "bank-b", "2026-03-03", "DEPOSIT", 40_000),
  agreed("wd-u02-0304", "u02", "bank-a", "2026-03-04", "WITHDRAWAL", -5_000),
  agreed("dep-u05-0305", "u05", "bank-b", "2026-03-05", "DEPOSIT", 9_000),
  agreed("wd-u01-0306", "u01", "bank-a", "2026-03-06", "WITHDRAWAL", -7_500),
];

function agreed(
  ref: string,
  who: string,
  bankId: BankId,
  day: string,
  kind: "DEPOSIT" | "WITHDRAWAL",
  amountMinor: number,
): WorldEvent {
  return {
    ref,
    bank: { bankId, day, kind, amountMinor },
    ledger: [{ beneficiaryId: who, bankId, day, kind, amountMinor }],
    program: { beneficiaryId: who, day, amountMinor },
  };
}

/** What a planted break is expected to produce. Literals, written by hand. */
export type Expectation =
  | {
      type: "break";
      cause: BreakCause;
      ref: string;
      banks: BankId[];
      amountMinor: number;
      beneficiaryId?: string;
      programBeneficiaryId?: string;
      firstSeenDay: string;
    }
  | { type: "timing-only"; ref: string; bankId: BankId; openOn: string[] };

export interface Plant {
  id: string;
  title: string;
  events: WorldEvent[];
  expect: Expectation;
  /** Declared effect on cash minus subledger, per bank, at the end of the week. */
  cashMinusLedger: Record<BankId, number>;
  /** Declared effect on programme manager minus subledger, per owner, at the end of the week. */
  programMinusLedger: Record<string, number>;
}

export const PLANTS: Plant[] = [
  {
    id: "P1",
    title: "bank charges an account fee nobody allocated",
    events: [{ ref: "fee-a-0303", bank: { bankId: "bank-a", day: "2026-03-03", kind: "FEE", amountMinor: -2_500 }, ledger: [], program: null }],
    expect: { type: "break", cause: "FEE_NOT_ALLOCATED", ref: "fee-a-0303", banks: ["bank-a"], amountMinor: 2_500, firstSeenDay: "2026-03-03" },
    cashMinusLedger: { "bank-a": -2_500, "bank-b": 0 },
    programMinusLedger: {},
  },
  {
    id: "P2",
    title: "bank credits interest nobody allocated",
    events: [{ ref: "int-b-0305", bank: { bankId: "bank-b", day: "2026-03-05", kind: "INTEREST", amountMinor: 1_840 }, ledger: [], program: null }],
    expect: { type: "break", cause: "INTEREST_NOT_ALLOCATED", ref: "int-b-0305", banks: ["bank-b"], amountMinor: 1_840, firstSeenDay: "2026-03-05" },
    cashMinusLedger: { "bank-a": 0, "bank-b": 1_840 },
    programMinusLedger: {},
  },
  {
    id: "P3",
    title: "deposit posted today, cash arrives tomorrow (timing, not a break)",
    events: [{
      ref: "ach-u01-0303",
      bank: { bankId: "bank-a", day: "2026-03-04", kind: "DEPOSIT", amountMinor: 50_000 },
      ledger: [{ beneficiaryId: "u01", bankId: "bank-a", day: "2026-03-03", kind: "DEPOSIT", amountMinor: 50_000 }],
      program: { beneficiaryId: "u01", day: "2026-03-03", amountMinor: 50_000 },
    }],
    expect: { type: "timing-only", ref: "ach-u01-0303", bankId: "bank-a", openOn: ["2026-03-03"] },
    cashMinusLedger: { "bank-a": 0, "bank-b": 0 },
    programMinusLedger: {},
  },
  {
    id: "P4",
    title: "deposit credited to the owner, cash never arrives",
    events: [{
      ref: "ach-u02-0302",
      bank: null,
      ledger: [{ beneficiaryId: "u02", bankId: "bank-a", day: "2026-03-02", kind: "DEPOSIT", amountMinor: 12_000 }],
      program: { beneficiaryId: "u02", day: "2026-03-02", amountMinor: 12_000 },
    }],
    expect: { type: "break", cause: "STALE_IN_TRANSIT", ref: "ach-u02-0302", banks: ["bank-a"], amountMinor: 12_000, beneficiaryId: "u02", firstSeenDay: "2026-03-04" },
    cashMinusLedger: { "bank-a": -12_000, "bank-b": 0 },
    programMinusLedger: {},
  },
  {
    id: "P5",
    title: "owner moved to another bank in the ledger, cash never moved",
    events: [{
      ref: "mv-u03-0303",
      bank: null,
      ledger: [
        { beneficiaryId: "u03", bankId: "bank-a", day: "2026-03-03", kind: "MOVE_OUT", amountMinor: -40_000 },
        { beneficiaryId: "u03", bankId: "bank-b", day: "2026-03-03", kind: "MOVE_IN", amountMinor: 40_000 },
      ],
      program: null,
    }],
    expect: { type: "break", cause: "CROSS_BANK_MOVE_UNFUNDED", ref: "mv-u03-0303", banks: ["bank-a", "bank-b"], amountMinor: 40_000, beneficiaryId: "u03", firstSeenDay: "2026-03-05" },
    cashMinusLedger: { "bank-a": 40_000, "bank-b": -40_000 },
    programMinusLedger: {},
  },
  {
    id: "P6",
    title: "deposit posted to the wrong owner at the same bank",
    events: [{
      ref: "ach-u05-0304",
      bank: { bankId: "bank-b", day: "2026-03-04", kind: "DEPOSIT", amountMinor: 25_000 },
      ledger: [{ beneficiaryId: "u06", bankId: "bank-b", day: "2026-03-04", kind: "DEPOSIT", amountMinor: 25_000 }],
      program: { beneficiaryId: "u05", day: "2026-03-04", amountMinor: 25_000 },
    }],
    expect: { type: "break", cause: "MISATTRIBUTED", ref: "ach-u05-0304", banks: ["bank-b"], amountMinor: 25_000, beneficiaryId: "u06", programBeneficiaryId: "u05", firstSeenDay: "2026-03-04" },
    cashMinusLedger: { "bank-a": 0, "bank-b": 0 },
    programMinusLedger: { u05: 25_000, u06: -25_000 },
  },
  {
    id: "P7",
    title: "withdrawal posted twice in the ledger, paid once by the bank",
    events: [{
      ref: "wd-u04-0304",
      bank: { bankId: "bank-b", day: "2026-03-04", kind: "WITHDRAWAL", amountMinor: -6_000 },
      ledger: [
        { beneficiaryId: "u04", bankId: "bank-b", day: "2026-03-04", kind: "WITHDRAWAL", amountMinor: -6_000 },
        { beneficiaryId: "u04", bankId: "bank-b", day: "2026-03-04", kind: "WITHDRAWAL", amountMinor: -6_000 },
      ],
      program: { beneficiaryId: "u04", day: "2026-03-04", amountMinor: -6_000 },
    }],
    expect: { type: "break", cause: "DUPLICATE_POSTING", ref: "wd-u04-0304", banks: ["bank-b"], amountMinor: 6_000, beneficiaryId: "u04", firstSeenDay: "2026-03-04" },
    cashMinusLedger: { "bank-a": 0, "bank-b": 6_000 },
    programMinusLedger: { u04: 6_000 },
  },
  {
    id: "P8",
    title: "money arrives at the bank with no owner",
    events: [{ ref: "unk-b-0305", bank: { bankId: "bank-b", day: "2026-03-05", kind: "DEPOSIT", amountMinor: 7_500 }, ledger: [], program: null }],
    expect: { type: "break", cause: "UNALLOCATED_CASH", ref: "unk-b-0305", banks: ["bank-b"], amountMinor: 7_500, firstSeenDay: "2026-03-05" },
    cashMinusLedger: { "bank-a": 0, "bank-b": 7_500 },
    programMinusLedger: {},
  },
  {
    id: "P9",
    title: "the app shows a credit the ledger and the bank never had",
    events: [{ ref: "promo-u02-0305", bank: null, ledger: [], program: { beneficiaryId: "u02", day: "2026-03-05", amountMinor: 3_000 } }],
    expect: { type: "break", cause: "PROGRAM_ONLY_ITEM", ref: "promo-u02-0305", banks: [], amountMinor: 3_000, programBeneficiaryId: "u02", firstSeenDay: "2026-03-05" },
    cashMinusLedger: { "bank-a": 0, "bank-b": 0 },
    programMinusLedger: { u02: 3_000 },
  },
];

/** Project a list of world events into the three records each party keeps. */
export function buildRecords(events: WorldEvent[]): Records {
  const statements: BankStatement[] = [];
  const openingCash: Record<BankId, number> = { "bank-a": 0, "bank-b": 0 };
  for (const o of OPENING) openingCash[o.bankId] += o.balanceMinor;

  for (const bankId of ["bank-a", "bank-b"] as BankId[]) {
    let running = openingCash[bankId];
    for (const day of CALENDAR) {
      const lines = events
        .filter((e) => e.bank !== null && e.bank.bankId === bankId && e.bank.day === day)
        .map((e) => ({ bankId, day, ref: e.ref, kind: e.bank!.kind, amountMinor: e.bank!.amountMinor }));
      const opening = running;
      for (const l of lines) running += l.amountMinor;
      statements.push({ bankId, day, openingMinor: opening, closingMinor: running, lines });
    }
  }

  const postings: SubledgerPosting[] = [];
  for (const e of events) {
    e.ledger.forEach((leg, i) => {
      postings.push({
        postingId: `${e.ref}#${i + 1}`,
        beneficiaryId: leg.beneficiaryId,
        bankId: leg.bankId,
        day: leg.day,
        kind: leg.kind,
        ref: e.ref,
        amountMinor: leg.amountMinor,
      });
    });
  }

  const programItems: ProgramItem[] = events
    .filter((e) => e.program !== null)
    .map((e) => ({ beneficiaryId: e.program!.beneficiaryId, day: e.program!.day, ref: e.ref, amountMinor: e.program!.amountMinor }));

  const owners = [...new Set(OPENING.map((o) => o.beneficiaryId))].sort();
  const programBalances: ProgramBalance[] = [];
  for (const who of owners) {
    let running = OPENING.filter((o) => o.beneficiaryId === who).reduce((s, o) => s + o.balanceMinor, 0);
    for (const day of CALENDAR) {
      for (const item of programItems) if (item.beneficiaryId === who && item.day === day) running += item.amountMinor;
      programBalances.push({ beneficiaryId: who, day, balanceMinor: running });
    }
  }

  return {
    calendar: [...CALENDAR],
    opening: OPENING.map((o) => ({ ...o })),
    statements,
    postings,
    programItems,
    programBalances,
  };
}

export function cleanRecords(): Records {
  return buildRecords(CLEAN_EVENTS);
}

export function plantedRecords(ids: string[]): Records {
  const extra = PLANTS.filter((p) => ids.includes(p.id)).flatMap((p) => p.events);
  return buildRecords([...CLEAN_EVENTS, ...extra]);
}

export function allPlantedRecords(): Records {
  return plantedRecords(PLANTS.map((p) => p.id));
}
