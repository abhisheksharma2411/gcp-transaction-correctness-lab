import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leaves, parseXml, type Leaf } from "../src/xml.ts";
import { toXml, workedExample, type MessageSpec } from "../src/corpus.ts";
import { mapTo, render } from "../src/targets.ts";
import { detect, type Finding } from "../src/detect.ts";

const T = "CdtTrfTxInf";

function base(): MessageSpec {
  return {
    id: "T",
    msgId: "SYN-TEST-001",
    created: "2027-02-13T09:30:00",
    instrId: "SI-TEST-001",
    endToEndId: "SE-TEST-001",
    uetr: "00000000-0000-4000-8000-000000000001",
    amount: "100.00",
    ccy: "EUR",
    valueDate: "2027-02-13",
    chargeBearer: "SHAR",
    debtor: { name: "Synthetic Alder Optics Ltd 001", address: { lines: ["1 Example Street", "10001 Sampletown DE"] } },
    debtorAccount: "SYNACCTAAAA0001",
    debtorAgent: "SYNAXX01",
    creditorAgent: "SYNJXX02",
    creditor: { name: "Synthetic Cobalt Freight Co 002", address: { lines: ["2 Sample Avenue", "20002 Testville FR"] } },
    creditorAccount: "SYNACCTBBBB0002",
    remittanceLines: ["Synthetic invoice batch 1"],
    invoices: [],
    planted: [],
  };
}

function run(target: "LEGACY" | "CORE", m: MessageSpec): { ls: Leaf[]; f: Finding[] } {
  const ls = leaves(parseXml(toXml(m)));
  return { ls, f: detect(target, ls, render(mapTo(target, ls))) };
}
const at = (f: Finding[], path: string) => f.find((x) => x.path === path)?.kind;

test("D01 a message that fits both targets loses nothing", () => {
  for (const t of ["LEGACY", "CORE"] as const) {
    const { f } = run(t, base());
    assert.deepEqual(f.filter((x) => x.kind !== "PRESERVED"), [], t);
  }
});

test("D02 a reference cut to a column width with no marker is TRUNCATED", () => {
  const m = base();
  m.debtor.name = "Synthetic Alder Optics Ltd 001 Regional Procurement Office";
  assert.equal(at(run("CORE", m).f, `${T}/Dbtr/Nm`), "TRUNCATED");
});

test("D03 a reference cut and marked with '+' is TRUNCATED", () => {
  const m = base();
  m.endToEndId = "SYN-E2E-INV-2027-000418";
  assert.equal(at(run("LEGACY", m).f, `${T}/PmtId/EndToEndId`), "TRUNCATED");
});

test("D04 an accented name replaced to fit a restricted character set is ALTERED", () => {
  const m = base();
  m.creditor.name = "Synthetic Société Ceramics 088";
  assert.equal(at(run("LEGACY", m).f, `${T}/Cdtr/Nm`), "ALTERED");
  assert.equal(at(run("CORE", m).f, `${T}/Cdtr/Nm`), "PRESERVED");
});

test("D05 an element the target has no place for is DROPPED", () => {
  const m = base();
  m.ultimateCreditor = "Synthetic Beneficial Willow Trust 031";
  m.debtor.lei = "SYNTHLEI7Q4K2M9X3RXX";
  const legacy = run("LEGACY", m).f;
  assert.equal(at(legacy, `${T}/UltmtCdtr/Nm`), "DROPPED");
  assert.equal(at(legacy, `${T}/Dbtr/Id/OrgId/LEI`), "DROPPED");
  const core = run("CORE", m).f;
  assert.equal(at(core, `${T}/UltmtCdtr/Nm`), "DROPPED");
  assert.equal(at(core, `${T}/Dbtr/Id/OrgId/LEI`), "PRESERVED");
});

test("D06 a structured address component that survives as text is FOLDED, not PRESERVED", () => {
  const m = base();
  m.debtor.address = { structured: { strtNm: "Example Street", bldgNb: "17", pstCd: "10115", twnNm: "Sampletown", ctry: "DE" } };
  for (const t of ["LEGACY", "CORE"] as const) {
    const { f } = run(t, m);
    for (const p of ["StrtNm", "BldgNb", "PstCd", "TwnNm", "Ctry"]) assert.equal(at(f, `${T}/Dbtr/PstlAdr/${p}`), "FOLDED", `${t} ${p}`);
  }
});

test("D07 in a shared field, one surviving copy of a value does not prove a second arrived", () => {
  // Found while building: two invoices in EUR, the column cut after the first.
  const m = base();
  m.remittanceLines = ["Synthetic invoice batch 418", "Settles purchase orders 771204 771205 771219 and credit note 330918 for the quarter"];
  m.invoices = [
    { number: "INV-2027-0418", amount: "30150.00", ccy: "EUR" },
    { number: "INV-2027-0419", amount: "18100.00", ccy: "EUR" },
  ];
  const { f } = run("CORE", m);
  assert.equal(at(f, `${T}/RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt/@Ccy`), "FOLDED");
  assert.equal(at(f, `${T}/RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt/@Ccy`), "DROPPED");
});

test("D08 a short value is not judged missing because a longer element containing it was lost", () => {
  const m = base();
  m.debtor.name = "Synthetic Alder Optics Ltd 001 Northern Operations Settlement and Treasury Unit";
  m.debtor.address = { structured: { strtNm: "Example Street", bldgNb: "5", pstCd: "55555", twnNm: "Sampletown", ctry: "DE" } };
  const { f } = run("LEGACY", m);
  assert.equal(at(f, `${T}/Dbtr/PstlAdr/BldgNb`), "FOLDED");
  assert.notEqual(at(f, `${T}/Dbtr/PstlAdr/PstCd`), "FOLDED");
});

test("D09 the worked example's LEGACY text losses, exactly", () => {
  const { f } = run("LEGACY", workedExample());
  const lost = f.filter((x) => ["TRUNCATED", "ALTERED", "DROPPED"].includes(x.kind)).map((x) => `${x.kind} ${x.path.replace(`${T}/`, "")}`);
  assert.deepEqual(lost, [
    "TRUNCATED PmtId/EndToEndId",
    "DROPPED Dbtr/Id/OrgId/LEI",
    "ALTERED Cdtr/Nm",
    "DROPPED UltmtCdtr/Nm",
    "DROPPED RmtInf/Strd[1]/RfrdDocInf/Nb",
    "DROPPED RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt/@Ccy",
    "DROPPED RmtInf/Strd[1]/RfrdDocAmt/DuePyblAmt",
    "DROPPED RmtInf/Strd[2]/RfrdDocInf/Nb",
    "DROPPED RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt/@Ccy",
    "DROPPED RmtInf/Strd[2]/RfrdDocAmt/DuePyblAmt",
  ]);
});

test("D10 the detector never imports the mapper", () => {
  for (const file of ["../src/detect.ts", "../src/inverse.ts"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(src, /from "\.\/targets\.ts"/, file);
  }
});
