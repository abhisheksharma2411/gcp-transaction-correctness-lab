// Types for a pooled (for-benefit-of) account programme held at more than one
// bank. Amounts are integer minor units (cents). Days are ISO dates taken from a
// declared business calendar; nothing here reads a clock.

export type BankId = "bank-a" | "bank-b";
export const BANKS: readonly BankId[] = ["bank-a", "bank-b"] as const;

/** What the bank's own statement says happened on its pooled account. */
export type BankLineKind = "DEPOSIT" | "WITHDRAWAL" | "FEE" | "INTEREST" | "WIRE";

export interface BankLine {
  bankId: BankId;
  day: string;
  ref: string;
  kind: BankLineKind;
  amountMinor: number; // signed: credit to the pooled account is positive
}

/** One day of one bank's statement. The closing balance is the bank's own figure. */
export interface BankStatement {
  bankId: BankId;
  day: string;
  openingMinor: number;
  closingMinor: number;
  lines: BankLine[];
}

/** What the platform's subledger records against one beneficial owner. */
export type PostingKind =
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "FEE"
  | "INTEREST"
  | "MOVE_OUT" // the owner's money leaves this bank's pooled account...
  | "MOVE_IN"; // ...and arrives at another bank's

export interface SubledgerPosting {
  postingId: string;
  beneficiaryId: string;
  bankId: BankId;
  day: string;
  kind: PostingKind;
  ref: string; // the reference the bank line is expected to carry
  amountMinor: number; // signed: positive increases what the owner holds
}

/** What the programme manager (the app the customer uses) believes. */
export interface ProgramItem {
  beneficiaryId: string;
  day: string;
  ref: string;
  amountMinor: number;
}

export interface ProgramBalance {
  beneficiaryId: string;
  day: string;
  balanceMinor: number;
}

/** Opening position: who owns how much, at which bank, before day one. */
export interface OpeningPosition {
  beneficiaryId: string;
  bankId: BankId;
  balanceMinor: number;
}

/** The three independent records a daily reconciliation compares. */
export interface Records {
  calendar: string[]; // business days, in order
  opening: OpeningPosition[];
  statements: BankStatement[];
  postings: SubledgerPosting[];
  programItems: ProgramItem[];
  programBalances: ProgramBalance[];
}

/** Why a break exists. A break without a cause is a number, not a finding. */
export type BreakCause =
  | "FEE_NOT_ALLOCATED"
  | "INTEREST_NOT_ALLOCATED"
  | "UNALLOCATED_CASH"
  | "BANK_ONLY_ITEM"
  | "STALE_IN_TRANSIT"
  | "CROSS_BANK_MOVE_UNFUNDED"
  | "DUPLICATE_POSTING"
  | "MISATTRIBUTED"
  | "PROGRAM_ONLY_ITEM"
  | "LEDGER_ONLY_FOR_OWNER"
  | "UNEXPLAINED_RESIDUAL"
  | "OWNER_UNEXPLAINED"
  | "UNEXPLAINED_DIFFERENCE"; // the only cause a sum-only check can give

export type CheckName = "cash" | "owner" | "sum";

export interface Break {
  cause: BreakCause;
  ref: string;
  banks: BankId[];
  amountMinor: number; // absolute size of the break
  beneficiaryId?: string; // owner the ledger names
  programBeneficiaryId?: string; // owner the programme manager names, when they differ
  firstSeenDay: string;
  seenBy: CheckName[];
}

/** An item that is open but not yet wrong: money on its way. */
export interface TimingItem {
  ref: string;
  bankId: BankId;
  amountMinor: number;
  postedDay: string;
  ageDays: number;
}

export interface BankDay {
  bankId: BankId;
  day: string;
  statedClosingMinor: number;
  ledgerTotalMinor: number;
  differenceMinor: number; // stated closing minus ledger total
  explainedMinor: number; // what the itemised breaks and timing items account for
  residualMinor: number; // difference minus explained; must be zero
  linesExamined: number;
  postingsExamined: number;
}

export interface DayResult {
  day: string;
  bankDays: BankDay[];
  ownersExamined: number;
  breaks: Break[];
  timing: TimingItem[];
}

export type Verdict = "RECONCILED" | "BREAKS" | "INCONCLUSIVE";

export interface ReconcileOptions {
  inTransitLimitDays: number; // a design parameter, not a rule from any source
  perBank: boolean; // false pools both banks into one cash check
  ownerCheck: boolean; // compare the subledger with the programme manager
  ageing: boolean; // false lets money stay "in transit" forever
  matchLines: boolean; // false is a sum-only check
  crossBankMovesAreBookEntries: boolean; // true skips the cash test for moves
}

export const FULL_OPTIONS: ReconcileOptions = {
  inTransitLimitDays: 2,
  perBank: true,
  ownerCheck: true,
  ageing: true,
  matchLines: true,
  crossBankMovesAreBookEntries: false,
};
