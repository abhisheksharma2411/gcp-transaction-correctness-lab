// Writes every number the article uses. Deterministic: no clock, no randomness.
//   node scripts/report.ts            -> results/*.json and results/report.md
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { reconcileDay, reconcileWeek } from "../src/reconcile.ts";
import { runMatrix, cleanAlarms, VARIANTS, type VariantName } from "../src/controls.ts";
import { allPlantedRecords, cleanRecords, plantedRecords, PLANTS, CALENDAR } from "../src/scenario.ts";
import { bankView } from "../src/view.ts";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "results");
mkdirSync(out, { recursive: true });

const money = (m: number) => {
  const sign = m < 0 ? "-" : "";
  const a = Math.abs(m);
  return `${sign}${Math.floor(a / 100).toLocaleString("en-US")}.${String(a % 100).padStart(2, "0")}`;
};

const records = allPlantedRecords();
const week = reconcileWeek(records);
const matrix = runMatrix();
const last = CALENDAR[CALENDAR.length - 1];
const views = { "bank-a": bankView(records, "bank-a", last), "bank-b": bankView(records, "bank-b", last) };

writeFileSync(join(out, "week.json"), JSON.stringify({ label: "Simulated result", verdict: week.verdict, breaks: week.breaks, days: week.days }, null, 2) + "\n");
writeFileSync(
  join(out, "matrix.json"),
  JSON.stringify(
    {
      label: "Simulated result",
      plants: PLANTS.map((p) => ({ id: p.id, title: p.title, expected: p.expect.type === "break" ? p.expect.cause : "TIMING (no break)" })),
      variants: (Object.keys(VARIANTS) as VariantName[]).map((v) => ({
        name: v,
        removes: VARIANTS[v].removes,
        cleanWorldAlarms: cleanAlarms(v),
        named: matrix.filter((c) => c.variant === v && c.named).map((c) => c.plant),
        silent: matrix.filter((c) => c.variant === v && !c.alarm).map((c) => c.plant),
      })),
      cells: matrix,
    },
    null,
    2,
  ) + "\n",
);
writeFileSync(join(out, "bank-view.json"), JSON.stringify({ label: "Simulated result", asOfDay: last, views }, null, 2) + "\n");

const L: string[] = [];
L.push("# Pooled account subledger: report", "");
L.push("All figures are a **Simulated result** from a synthetic programme: six owners, two partner banks, five business days (2026-03-02 to 2026-03-06). Regenerate with `make report`.", "");
L.push(`Clean world verdict: **${reconcileWeek(cleanRecords()).verdict}**. All-plants verdict: **${week.verdict}**.`, "");

L.push("## Breaks found with every plant present", "");
L.push("| ref | cause | banks | owner (ledger) | owner (app) | amount | first seen | seen by |", "|---|---|---|---|---|---:|---|---|");
for (const b of week.breaks) {
  L.push(`| ${b.ref} | ${b.cause} | ${b.banks.join(", ") || "-"} | ${b.beneficiaryId ?? "-"} | ${b.programBeneficiaryId ?? "-"} | ${money(b.amountMinor)} | ${b.firstSeenDay} | ${b.seenBy.join(", ")} |`);
}
L.push("");

L.push("## Cash against subledger, per bank, at each close", "");
L.push("| day | bank | bank says | subledger says | difference | itemised | residual | open timing items |", "|---|---|---:|---:|---:|---:|---:|---:|");
for (const d of week.days) {
  for (const b of d.bankDays) {
    const open = d.timing.filter((t) => t.bankId === b.bankId).length;
    L.push(`| ${d.day} | ${b.bankId} | ${money(b.statedClosingMinor)} | ${money(b.ledgerTotalMinor)} | ${money(b.differenceMinor)} | ${money(b.explainedMinor)} | ${money(b.residualMinor)} | ${open} |`);
  }
}
const finalDay = week.days[week.days.length - 1];
const programTotal = finalDay.bankDays.reduce((s, b) => s + b.differenceMinor, 0);
L.push("", `Programme-wide difference at ${last} (both banks summed): ${money(programTotal)}.`, "");

L.push("## Worked example: bank-a at the close of 2026-03-04", "");
const ex = reconcileDay(records, "2026-03-04");
const exA = ex.bankDays.find((b) => b.bankId === "bank-a");
if (exA) {
  L.push(`- bank statement closing: ${money(exA.statedClosingMinor)}`);
  L.push(`- sum of owner balances in the subledger: ${money(exA.ledgerTotalMinor)}`);
  L.push(`- difference: ${money(exA.differenceMinor)}`);
  for (const b of ex.breaks.filter((x) => x.banks.includes("bank-a"))) L.push(`- break ${b.cause} ${b.ref} ${money(b.amountMinor)}`);
  for (const t of ex.timing.filter((x) => x.bankId === "bank-a")) L.push(`- timing ${t.ref} ledger ${money(t.amountMinor)} age ${t.ageDays} day(s)`);
  L.push(`- residual after itemising: ${money(exA.residualMinor)}`, "");
}

L.push("## The offsetting pair: P6 run alone, close of 2026-03-04", "");
{
  const r6 = plantedRecords(["P6"]);
  const d6 = reconcileDay(r6, "2026-03-04");
  const b6 = d6.bankDays.find((b) => b.bankId === "bank-b");
  if (b6) L.push(`- bank-b: bank says ${money(b6.statedClosingMinor)}, subledger says ${money(b6.ledgerTotalMinor)}, difference ${money(b6.differenceMinor)}`);
  for (const who of ["u05", "u06"]) {
    const app = r6.programBalances.find((b) => b.beneficiaryId === who && b.day === "2026-03-04")?.balanceMinor ?? 0;
    const view = bankView(r6, "bank-b", "2026-03-04").find((v) => v.ownerId === who)?.currentBalanceMinor ?? 0;
    L.push(`- ${who}: app shows ${money(app)}, subledger holds ${money(view)}, app minus subledger ${money(app - view)}`);
  }
  for (const b of d6.breaks) L.push(`- break ${b.cause} ${b.ref}: subledger owner ${b.beneficiaryId}, app owner ${b.programBeneficiaryId}, ${money(b.amountMinor)}`);
  const d5 = reconcileDay(plantedRecords(["P5"]), last);
  L.push("", `P5 run alone, close of ${last}: ${d5.bankDays.map((b) => `${b.bankId} difference ${money(b.differenceMinor)}`).join("; ")}; both banks summed ${money(d5.bankDays.reduce((s, b) => s + b.differenceMinor, 0))}.`, "");
}

L.push("## Negative controls: each plant run on its own", "");
L.push("N = named correctly; A = raised some alarm but not the right one; . = silent. P3 is money in transit: silence is correct.", "");
L.push(`| variant | removes | ${PLANTS.map((p) => p.id).join(" | ")} | named | clean-world alarms |`, `|---|---|${PLANTS.map(() => ":-:").join("|")}|---:|---:|`);
for (const v of Object.keys(VARIANTS) as VariantName[]) {
  const row = PLANTS.map((p) => {
    const c = matrix.find((x) => x.variant === v && x.plant === p.id);
    if (!c) return "?";
    if (c.named) return "N";
    return c.alarm ? "A" : ".";
  });
  const named = matrix.filter((c) => c.variant === v && c.named).length;
  L.push(`| ${v} | ${VARIANTS[v].removes} | ${row.join(" | ")} | ${named} of ${PLANTS.length} | ${cleanAlarms(v)} |`);
}
L.push("");
L.push("## Plants", "");
for (const p of PLANTS) L.push(`- **${p.id}** ${p.title} -> ${p.expect.type === "break" ? p.expect.cause : "timing item only"}`);
L.push("");
L.push(`## Bank view at ${last} (what one bank could read directly)`, "");
for (const [bank, rows] of Object.entries(views)) {
  L.push(`- ${bank}: ${rows.map((r) => `${r.ownerId} ${money(r.currentBalanceMinor)}`).join("; ")}`);
}
L.push("");
writeFileSync(join(out, "report.md"), L.join("\n"));
console.log(L.join("\n"));
