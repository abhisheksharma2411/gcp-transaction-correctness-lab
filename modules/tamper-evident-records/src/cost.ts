// Storage cost of long retention: an illustrative model, not a quote.
//
// Prices are the Cloud Storage list prices for regional storage in Iowa
// (us-central1), as shown on https://cloud.google.com/storage/pricing on
// 2026-12-01, per GiB per month. Operations, retrieval, network, logging and
// soft-delete charges are not modelled; docs/MODEL.md says why.

export const PRICES_CHECKED_ON = "2026-12-01";
export const PRICE_PER_GIB_MONTH = {
  STANDARD: 0.02,
  ARCHIVE: 0.0012,
} as const;
export const ARCHIVE_RETRIEVAL_PER_GIB = 0.05;
export const DAYS_PER_YEAR = 365.25;

export interface Strategy {
  id: string;
  label: string;
  storageClass: keyof typeof PRICE_PER_GIB_MONTH;
  /** share of daily volume -> years it is kept */
  buckets: Array<{ share: number; years: number }>;
}

export const STRATEGIES: Strategy[] = [
  { id: "S1", label: "Standard, one bucket locked at 6 years", storageClass: "STANDARD", buckets: [{ share: 1, years: 6 }] },
  { id: "S2", label: "Archive, one bucket locked at 6 years", storageClass: "ARCHIVE", buckets: [{ share: 1, years: 6 }] },
  { id: "S3", label: "Archive, split: 3-year and 6-year buckets", storageClass: "ARCHIVE", buckets: [{ share: 0.5, years: 3 }, { share: 0.5, years: 6 }] },
];

/** GiB held at the end of `year` when `dailyGiB` arrives every day. */
export function heldGiB(dailyGiB: number, s: Strategy, year: number): number {
  let total = 0;
  for (const b of s.buckets) total += dailyGiB * b.share * DAYS_PER_YEAR * Math.min(year, b.years);
  return total;
}

export interface CostRow {
  strategy: string;
  label: string;
  byYear: Array<{ year: number; heldGiB: number; monthlyUsd: number }>;
  eightYearUsd: number;
}

export function costTable(dailyGiB: number, years = 8): CostRow[] {
  return STRATEGIES.map((s) => {
    const byYear: CostRow["byYear"] = [];
    let total = 0;
    for (let y = 1; y <= years; y++) {
      const held = heldGiB(dailyGiB, s, y);
      const monthly = held * PRICE_PER_GIB_MONTH[s.storageClass];
      byYear.push({ year: y, heldGiB: Math.round(held), monthlyUsd: Math.round(monthly * 100) / 100 });
    }
    // Sum over months, with holdings growing linearly inside each year.
    for (let m = 1; m <= years * 12; m++) {
      total += heldGiB(dailyGiB, s, m / 12) * PRICE_PER_GIB_MONTH[s.storageClass];
    }
    return { strategy: s.id, label: s.label, byYear, eightYearUsd: Math.round(total) };
  });
}
