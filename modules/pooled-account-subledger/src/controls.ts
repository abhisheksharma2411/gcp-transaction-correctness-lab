// Negative controls. Each variant removes one mechanism from the reconciler.
// Each planted break is run on its own (clean world plus that one plant), so a
// result can only come from that plant.
//
// Two questions per cell:
//   alarm - did the variant raise any break at all, on any day of the week?
//   named - did it raise the expected break, with the right cause, ref, banks,
//           amount, owners and first day? (For the timing plant, "named" means
//           it stayed a timing item on the declared day and raised nothing.)

import { reconcileWeek, type WeekResult } from "./reconcile.ts";
import { cleanRecords, plantedRecords, PLANTS, type Expectation } from "./scenario.ts";
import { FULL_OPTIONS, type ReconcileOptions } from "./types.ts";

export type VariantName =
  | "FULL"
  | "IDENTITY"
  | "SUM_ONLY_PER_BANK"
  | "SUM_ONLY_PROGRAM"
  | "NO_OWNER_CHECK"
  | "BOOK_TRANSFERS"
  | "NO_AGEING";

export const VARIANTS: Record<VariantName, { options: ReconcileOptions; removes: string }> = {
  FULL: { options: FULL_OPTIONS, removes: "nothing" },
  // A harness guard: a fresh object with the same settings must behave identically.
  IDENTITY: { options: { ...FULL_OPTIONS }, removes: "nothing (harness guard)" },
  SUM_ONLY_PER_BANK: {
    options: { ...FULL_OPTIONS, matchLines: false, ownerCheck: false },
    removes: "line matching, causes and the owner check; keeps one total per bank",
  },
  SUM_ONLY_PROGRAM: {
    options: { ...FULL_OPTIONS, matchLines: false, ownerCheck: false, perBank: false },
    removes: "everything but one total across both banks",
  },
  NO_OWNER_CHECK: { options: { ...FULL_OPTIONS, ownerCheck: false }, removes: "the programme-manager comparison" },
  BOOK_TRANSFERS: {
    options: { ...FULL_OPTIONS, crossBankMovesAreBookEntries: true },
    removes: "the cash test for moves between banks",
  },
  NO_AGEING: { options: { ...FULL_OPTIONS, ageing: false }, removes: "the in-transit age limit" },
};

export function meetsExpectation(week: WeekResult, e: Expectation): boolean {
  if (e.type === "timing-only") {
    // No break may carry this ref. (An earlier version required the whole week to
    // be break-free, which only held when the timing plant ran alone.)
    if (week.breaks.some((b) => b.ref === e.ref)) return false;
    const openOn = week.days.filter((d) => d.timing.some((t) => t.ref === e.ref && t.bankId === e.bankId)).map((d) => d.day);
    return JSON.stringify(openOn) === JSON.stringify(e.openOn);
  }
  return week.breaks.some(
    (b) =>
      b.cause === e.cause &&
      b.ref === e.ref &&
      JSON.stringify(b.banks) === JSON.stringify([...e.banks].sort()) &&
      b.amountMinor === e.amountMinor &&
      b.beneficiaryId === e.beneficiaryId &&
      b.programBeneficiaryId === e.programBeneficiaryId &&
      b.firstSeenDay === e.firstSeenDay,
  );
}

export interface Cell {
  plant: string;
  variant: VariantName;
  alarm: boolean;
  named: boolean;
  breaksRaised: number;
}

export function runCell(plantId: string, variant: VariantName): Cell {
  const plant = PLANTS.find((p) => p.id === plantId);
  if (!plant) throw new Error(`no plant ${plantId}`);
  const week = reconcileWeek(plantedRecords([plantId]), VARIANTS[variant].options);
  return {
    plant: plantId,
    variant,
    alarm: week.breaks.length > 0,
    named: meetsExpectation(week, plant.expect),
    breaksRaised: week.breaks.length,
  };
}

export function runMatrix(): Cell[] {
  const out: Cell[] = [];
  for (const variant of Object.keys(VARIANTS) as VariantName[]) {
    for (const p of PLANTS) out.push(runCell(p.id, variant));
  }
  return out;
}

/** The clean world under a variant: anything raised here is a false alarm. */
export function cleanAlarms(variant: VariantName): number {
  return reconcileWeek(cleanRecords(), VARIANTS[variant].options).breaks.length;
}
