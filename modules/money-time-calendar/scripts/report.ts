// Writes every number the article uses. Deterministic: no clock, fixed seeds.
//   node scripts/report.ts   -> results/*.json and results/report.md

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { civilFromDays, daysFromCivil } from "../src/civil.ts";
import { IMPLS, IMPL_NAMES, type ImplName } from "../src/impls.ts";
import { oracleIsRealDate } from "../src/oracle.ts";
import { countLeapDays, PROPERTIES, runProperty, type Mode, type PropertyId } from "../src/properties.ts";
import {
  accrualYear,
  checkPublishedTable,
  cutoffExample,
  doubleFireNight,
  juneteenth2021,
  leapExamples,
  policyDisagreements,
  RETRIED,
} from "../src/scenarios.ts";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "results");
mkdirSync(out, { recursive: true });
const LABEL = "Simulated result";
const write = (name: string, data: unknown) => writeFileSync(join(out, name), JSON.stringify(data, null, 2) + "\n");

// ---- examples
const examples = {
  label: LABEL,
  leap: leapExamples(),
  cutoff: cutoffExample(),
  doubleFireNight: doubleFireNight(),
  publishedTable: checkPublishedTable(),
  policyDisagreements: policyDisagreements(),
};
write("examples.json", examples);

// ---- one year of accrual
const year = accrualYear().map((r) => ({
  schedule: r.schedule,
  model: r.model,
  handler: r.handler,
  requests: r.requests,
  expectedDays: r.audit.expected,
  missing: r.audit.missing,
  twice: r.audit.duplicated,
  late: r.audit.late,
}));
write("accrual-year.json", { label: LABEL, retriedFireIndices: [...RETRIED], rows: year });

// ---- Juneteenth
const june = juneteenth2021();
write("juneteenth-2021.json", june);

// ---- properties
const SEED = 20240229;
const N = 1000;
const matrix: Array<{ impl: ImplName; mode: Mode; caughtBy: PropertyId[]; firstCounterexample: string | null }> = [];
for (const mode of ["uniform", "edge"] as const) {
  for (const name of IMPL_NAMES) {
    const runs = PROPERTIES.map((p) => runProperty(p, IMPLS[name], SEED, N, mode));
    const hit = runs.filter((r) => r.failures > 0);
    matrix.push({ impl: name, mode, caughtBy: hit.map((r) => r.property), firstCounterexample: hit[0]?.counterexample ?? null });
  }
}

const CURVES: ReadonlyArray<readonly [ImplName, PropertyId]> = [
  ["B1-add-one-to-year", "P1"],
  ["B2-date-rollover", "P2"],
  ["B3-wall-clock-batch", "P4"],
  ["B4-fixed-offset-cutoff", "P3"],
  ["B5-stale-holiday-table", "P5a"],
  ["B5-stale-holiday-table", "P5b"],
];
const SEEDS = 200;
const CAP = 10000;
const GRID = [10, 30, 100, 300, 1000, 3000, 10000];
const curves = CURVES.flatMap(([name, pid]) =>
  (["uniform", "edge"] as const).map((mode) => {
    const p = PROPERTIES.find((x) => x.id === pid);
    if (!p) throw new Error(pid);
    const firsts: number[] = [];
    for (let s = 1; s <= SEEDS; s++) firsts.push(runProperty(p, IMPLS[name], s, CAP, mode, true).firstFailure ?? Number.POSITIVE_INFINITY);
    const sorted = [...firsts].sort((a, b) => a - b);
    const median = sorted[SEEDS / 2 - 1];
    return {
      impl: name,
      property: pid,
      mode,
      seedsFinding: Object.fromEntries(GRID.map((n) => [String(n), firsts.filter((f) => f <= n).length])),
      medianCasesToFirstFailure: Number.isFinite(median) ? median : null,
    };
  }),
);

// Independent arithmetic check of the uniform B1 curve: the exact chance that one
// uniform P1 case is a 29 February moved to a year with no 29 February.
const lo = daysFromCivil({ y: 1900, m: 1, d: 1 });
const hi = daysFromCivil({ y: 2199, m: 12, d: 31 });
let bad = 0;
for (let n = lo; n <= hi; n++) {
  const c = civilFromDays(n);
  if (c.m !== 2 || c.d !== 29) continue;
  for (let k = 1; k <= 8; k++) if (!oracleIsRealDate({ y: c.y + k, m: 2, d: 29 })) bad++;
}
const pCase = bad / ((hi - lo + 1) * 8);
const analyticB1 = {
  perCaseProbability: Number(pCase.toFixed(7)),
  expectedShareFinding: Object.fromEntries(GRID.map((n) => [String(n), Number((1 - (1 - pCase) ** n).toFixed(3))])),
};

const generatorCheck = {
  cases: 10000,
  seed: SEED,
  leapDaysDrawn: { uniform: countLeapDays(SEED, 10000, "uniform"), edge: countLeapDays(SEED, 10000, "edge") },
};

write("properties.json", { label: LABEL, seed: SEED, casesPerRun: N, matrix, curves: { seeds: SEEDS, cap: CAP, grid: GRID, rows: curves }, analyticB1, generatorCheck });

// ---- report.md
const L: string[] = [];
L.push("# money-time-calendar: report", "", `All numbers: **${LABEL}**. Regenerate with \`make report\`.`, "");
L.push("## 1. Leap-day arithmetic", "", "| input | add | correct | B1 add-one-to-year | B2 date-rollover |", "|---|---|---|---|---|");
for (const e of examples.leap) L.push(`| ${e.input} | ${e.add} | ${e.results.correct} | ${e.results["B1-add-one-to-year"]} | ${e.results["B2-date-rollover"]} |`);
const t = examples.publishedTable;
L.push("", "## 2. Holiday rules against the published Federal Reserve Financial Services table (2026-2030)", "");
L.push(`- cells: ${t.cells}; footnote marks agreeing with computed weekday: ${t.marksAgreeWithWeekday}; dates reproduced by the rules: ${t.rulesReproduceDates}`);
L.push(`- closed days generated: ${t.closuresGenerated}; closed days implied by the table: ${t.closuresFromTable}; identical: ${t.closuresEqual}`);
L.push("", "Days where a Saturday-to-Friday policy and the reserve-banks policy disagree, 2021-2030:", "", "| holiday | falls on | closed under federal-offices | reserve banks |", "|---|---|---|---|");
for (const d of examples.policyDisagreements) L.push(`| ${d.holiday} | ${d.falls} | ${d.federalOfficesClosed} | ${d.reserveBanks} |`);
L.push("", "## 3. Cut-off 16:45 New York (synthetic rail)", "", "| id | instant (UTC) | local | business date | B4 fixed-offset cut-off |", "|---|---|---|---|---|");
for (const c of examples.cutoff) L.push(`| ${c.id} | ${c.utc} | ${c.local} | ${c.businessDate} (${c.reason}) | ${c.fixedOffsetBusinessDate}${c.agree ? "" : " **wrong**"} |`);
L.push("", "## 4. One year of daily accrual (2027, New York days)", "", "The night the clocks go back, a 01:30 New York job (worst model):", "");
for (const f of examples.doubleFireNight) L.push(`- schedule-time header ${f.scheduleTimeHeader} = ${f.local}; naive handler accrues ${f.naivePeriod}`);
L.push("", "| schedule | model | handler | requests | missing | twice | late |", "|---|---|---|---:|---|---|---|");
for (const r of year) L.push(`| ${r.schedule} | ${r.model} | ${r.handler} | ${r.requests} | ${r.missing.join(", ") || "-"} | ${r.twice.join(", ") || "-"} | ${r.late.join(", ") || "-"} |`);
L.push("", `Retries: fires at indices ${[...RETRIED].join(", ")} each get one at-least-once duplicate with the same schedule-time header.`);
L.push("", "## 5. A holiday with one day's notice (synthetic bank, real dates)", "");
L.push(`- scheduled items decided 1-17 June 2021: ${june.items}; dated 18 June: ${june.itemsDatedJune18}; to re-plan: ${june.impact.rePlan}; already past: ${june.impact.alreadyPast}`);
L.push(`- decisions after the new version (17 June 22:05Z to 18 June 21:55Z, every 30 min): ${june.decisions}`);
L.push(`- stale service: flagged by version audit ${june.staleService.flaggedByVersionAudit}; gave a different date ${june.staleService.differentAnswer}; correct service flagged ${june.correctService.flaggedByVersionAudit}`);
L.push("", "## 6. Property suite", "", `Seed ${SEED}, ${N} cases per property.`, "", "| implementation | uniform: caught by | edge: caught by |", "|---|---|---|");
for (const name of IMPL_NAMES) {
  const u = matrix.find((m) => m.impl === name && m.mode === "uniform");
  const e = matrix.find((m) => m.impl === name && m.mode === "edge");
  L.push(`| ${name} | ${u?.caughtBy.join(", ") || "none"} | ${e?.caughtBy.join(", ") || "none"} |`);
}
L.push("", `Seeds (of ${SEEDS}) whose run found the bug within N cases:`, "", `| bug | property | generator | ${GRID.join(" | ")} | median cases to first failure |`, `|---|---|---|${GRID.map(() => "---:").join("|")}|---:|`);
for (const c of curves) L.push(`| ${c.impl} | ${c.property} | ${c.mode} | ${GRID.map((n) => c.seedsFinding[String(n)]).join(" | ")} | ${c.medianCasesToFirstFailure ?? "-"} |`);
L.push("", `Generator check: in ${generatorCheck.cases} dates (seed ${SEED}), 29 February was drawn ${generatorCheck.leapDaysDrawn.uniform} times by the uniform generator and ${generatorCheck.leapDaysDrawn.edge} times by the edge generator.`);
L.push("", `Independent check, B1 under uniform: exact per-case probability ${analyticB1.perCaseProbability}; expected share of seeds finding it: ${GRID.map((n) => `${n}: ${analyticB1.expectedShareFinding[String(n)]}`).join(", ")}.`, "");
writeFileSync(join(out, "report.md"), L.join("\n"));
console.log("wrote results/examples.json, accrual-year.json, juneteenth-2021.json, properties.json, report.md");
