// Synthetic pacs.008-shaped messages, generated from a seed.
//
// Everything here is invented. Party names all begin with "Synthetic", agent
// identifiers use the country code XX (user-assigned in ISO 3166, so never a
// real bank's), and account identifiers are short and non-numeric. No message
// describes a real payment, person, bank or account.
//
// The generator records, next to each message, the values it wrote. The oracle
// (src/oracle.ts) reads those values and never parses the XML.

export interface Address {
  structured?: { strtNm: string; bldgNb: string; pstCd: string; twnNm: string; ctry: string };
  lines?: string[]; // unstructured AdrLine
}

export interface Party {
  name: string;
  address: Address;
  lei?: string;
}

export interface Invoice {
  number: string;
  amount: string;
  ccy: string;
}

export interface MessageSpec {
  id: string; // corpus identifier, not part of the message
  msgId: string;
  created: string;
  instrId: string;
  endToEndId: string;
  uetr: string;
  amount: string;
  ccy: string;
  valueDate: string;
  chargeBearer: string;
  debtor: Party;
  debtorAccount: string;
  debtorAgent: string;
  creditorAgent: string;
  creditor: Party;
  creditorAccount: string;
  ultimateDebtor?: string;
  ultimateCreditor?: string;
  remittanceLines: string[];
  invoices: Invoice[];
  planted: Feature[];
}

export type Feature =
  | "LONG_E2E"
  | "LONG_INSTR"
  | "LONG_NAME"
  | "NON_LATIN"
  | "ULTIMATE_DEBTOR"
  | "ULTIMATE_CREDITOR"
  | "LEI"
  | "LONG_REMITTANCE"
  | "STRUCTURED_REMITTANCE"
  | "TRAILING_PLUS";

export const FEATURES: readonly Feature[] = [
  "LONG_E2E",
  "LONG_INSTR",
  "LONG_NAME",
  "NON_LATIN",
  "ULTIMATE_DEBTOR",
  "ULTIMATE_CREDITOR",
  "LEI",
  "LONG_REMITTANCE",
  "STRUCTURED_REMITTANCE",
  "TRAILING_PLUS",
];

// Probability of each feature per message. Chosen so the corpus has a clean
// share and every feature appears dozens of times; not calibrated to any real
// payment flow.
const P: Record<Feature, number> = {
  LONG_E2E: 0.2,
  LONG_INSTR: 0.15,
  LONG_NAME: 0.15,
  NON_LATIN: 0.15,
  ULTIMATE_DEBTOR: 0.1,
  ULTIMATE_CREDITOR: 0.1,
  LEI: 0.15,
  LONG_REMITTANCE: 0.15,
  STRUCTURED_REMITTANCE: 0.15,
  TRAILING_PLUS: 0.03,
};

/** mulberry32: a small seeded PRNG, so the corpus is identical on every run. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ["Harbour", "Juniper", "Cobalt", "Willow", "Granite", "Saffron", "Lumen", "Alder", "Quarry", "Tide"];
const TRADES = ["Tooling", "Freight", "Textiles", "Ceramics", "Optics", "Packing", "Fixtures", "Polymers"];
const FORMS = ["Ltd", "Co", "AG", "SA"];
const LONG_TAILS = [
  "Regional Procurement and Shared Services Division",
  "Northern Operations Settlement and Treasury Unit",
  "Export Finance and Correspondent Payments Office",
];
const NON_LATIN = ["Müller", "Société", "Ørsted-Vej", "Łódź Works", "Kärnten", "Señora"];
const STREETS = ["Example Street", "Sample Avenue", "Placeholder Road", "Fictional Quay", "Model Lane"];
const TOWNS = ["Sampletown", "Testville", "Exampleburg", "Mockford", "Demoport"];
const COUNTRIES = ["DE", "FR", "NO", "CA", "JP", "BR", "PT", "NZ"];
const CCYS = ["EUR", "USD", "GBP", "CHF"];

export function generate(seed: number, count: number): MessageSpec[] {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const digits = (k: number) => Array.from({ length: k }, () => Math.floor(r() * 10)).join("");
  const alnum = (k: number) =>
    Array.from({ length: k }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(r() * 32)]).join("");
  const hex = (k: number) => Array.from({ length: k }, () => "0123456789abcdef"[Math.floor(r() * 16)]).join("");

  const out: MessageSpec[] = [];
  for (let k = 1; k <= count; k++) {
    const planted = FEATURES.filter((f) => r() < P[f]);
    const has = (f: Feature) => planted.includes(f);

    const party = (role: string, long: boolean, accented: boolean): Party => {
      let name = `Synthetic ${pick(WORDS)} ${pick(TRADES)} ${pick(FORMS)} ${digits(3)}`;
      if (accented) name = `Synthetic ${pick(NON_LATIN)} ${pick(TRADES)} ${digits(3)}`;
      if (long) name = `${name} ${pick(LONG_TAILS)}`;
      const structured = r() < 0.7;
      const address: Address = structured
        ? {
            structured: {
              strtNm: pick(STREETS),
              bldgNb: String(1 + Math.floor(r() * 240)),
              pstCd: digits(5),
              twnNm: pick(TOWNS),
              ctry: pick(COUNTRIES),
            },
          }
        : { lines: [`${1 + Math.floor(r() * 240)} ${pick(STREETS)}`, `${digits(5)} ${pick(TOWNS)} ${pick(COUNTRIES)}`] };
      void role;
      return { name, address };
    };

    // Which party carries the planted long name or accent is itself random.
    const longOnDebtor = r() < 0.5;
    const accentOnDebtor = r() < 0.5;
    const debtor = party("debtor", has("LONG_NAME") && longOnDebtor, has("NON_LATIN") && accentOnDebtor);
    const creditor = party("creditor", has("LONG_NAME") && !longOnDebtor, has("NON_LATIN") && !accentOnDebtor);
    if (has("LEI")) debtor.lei = `SYNTHLEI${alnum(10)}XX`;

    const remittanceLines: string[] = [`Synthetic invoice batch ${digits(6)}`];
    if (has("LONG_REMITTANCE")) {
      remittanceLines.push(
        `Settles purchase orders ${digits(6)} ${digits(6)} ${digits(6)} and credit note ${digits(6)} for the quarter`,
      );
      remittanceLines.push(`Contact accounts receivable desk ${alnum(4)} quoting case ${digits(8)} for queries`);
    }
    if (has("TRAILING_PLUS")) remittanceLines.push("Quality grade A+");

    const invoices: Invoice[] = [];
    if (has("STRUCTURED_REMITTANCE")) {
      const nInv = 2 + Math.floor(r() * 3);
      for (let j = 0; j < nInv; j++) invoices.push({ number: `INV-${digits(7)}`, amount: `${100 + Math.floor(r() * 9000)}.${digits(2)}`, ccy: "EUR" });
    }

    const day = 1 + Math.floor(r() * 27);
    const dd = String(day).padStart(2, "0");
    out.push({
      id: `M${String(k).padStart(4, "0")}`,
      msgId: `SYN${digits(10)}`,
      created: `2027-02-${dd}T09:${String(Math.floor(r() * 60)).padStart(2, "0")}:00`,
      instrId: has("LONG_INSTR") ? `SYN-INSTR-${alnum(8)}-${alnum(8)}` : `SI${digits(10)}`,
      endToEndId: has("LONG_E2E") ? `SYN-E2E-${alnum(6)}-${alnum(6)}-${digits(4)}` : `SE${digits(10)}`,
      uetr: `${hex(8)}-${hex(4)}-4${hex(3)}-${"89ab"[Math.floor(r() * 4)]}${hex(3)}-${hex(12)}`,
      amount: `${1 + Math.floor(r() * 250000)}.${digits(2)}`,
      ccy: pick(CCYS),
      valueDate: `2027-02-${dd}`,
      chargeBearer: "SHAR",
      debtor,
      debtorAccount: `SYNACCT${alnum(8)}`,
      debtorAgent: `SYN${"ABCDEFGH"[Math.floor(r() * 8)]}XX${digits(2)}`,
      creditorAgent: `SYN${"JKLMNPQR"[Math.floor(r() * 8)]}XX${digits(2)}`,
      creditor,
      creditorAccount: `SYNACCT${alnum(8)}`,
      ultimateDebtor: has("ULTIMATE_DEBTOR") ? `Synthetic Parent ${pick(WORDS)} Group ${digits(3)}` : undefined,
      ultimateCreditor: has("ULTIMATE_CREDITOR") ? `Synthetic Beneficial ${pick(WORDS)} Trust ${digits(3)}` : undefined,
      remittanceLines,
      invoices,
      planted,
    });
  }
  return out;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Writes a spec as pacs.008-shaped XML. Indented, so whitespace is part of the bytes. */
export function toXml(m: MessageSpec): string {
  const lines: string[] = [];
  const open = (d: number, tag: string, attrs = "") => lines.push(`${"  ".repeat(d)}<${tag}${attrs}>`);
  const close = (d: number, tag: string) => lines.push(`${"  ".repeat(d)}</${tag}>`);
  const leaf = (d: number, tag: string, v: string, attrs = "") => lines.push(`${"  ".repeat(d)}<${tag}${attrs}>${esc(v)}</${tag}>`);

  const party = (d: number, tag: string, p: Party) => {
    open(d, tag);
    leaf(d + 1, "Nm", p.name);
    open(d + 1, "PstlAdr");
    if (p.address.structured) {
      const a = p.address.structured;
      leaf(d + 2, "StrtNm", a.strtNm);
      leaf(d + 2, "BldgNb", a.bldgNb);
      leaf(d + 2, "PstCd", a.pstCd);
      leaf(d + 2, "TwnNm", a.twnNm);
      leaf(d + 2, "Ctry", a.ctry);
    }
    for (const l of p.address.lines ?? []) leaf(d + 2, "AdrLine", l);
    close(d + 1, "PstlAdr");
    if (p.lei) {
      open(d + 1, "Id");
      open(d + 2, "OrgId");
      leaf(d + 3, "LEI", p.lei);
      close(d + 2, "OrgId");
      close(d + 1, "Id");
    }
    close(d, tag);
  };
  const account = (d: number, tag: string, id: string) => {
    open(d, tag);
    open(d + 1, "Id");
    open(d + 2, "Othr");
    leaf(d + 3, "Id", id);
    close(d + 2, "Othr");
    close(d + 1, "Id");
    close(d, tag);
  };
  const agent = (d: number, tag: string, bic: string) => {
    open(d, tag);
    open(d + 1, "FinInstnId");
    leaf(d + 2, "BICFI", bic);
    close(d + 1, "FinInstnId");
    close(d, tag);
  };
  const named = (d: number, tag: string, name: string) => {
    open(d, tag);
    leaf(d + 1, "Nm", name);
    close(d, tag);
  };

  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  open(0, "Document", ' xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08"');
  open(1, "FIToFICstmrCdtTrf");
  open(2, "GrpHdr");
  leaf(3, "MsgId", m.msgId);
  leaf(3, "CreDtTm", m.created);
  leaf(3, "NbOfTxs", "1");
  open(3, "SttlmInf");
  leaf(4, "SttlmMtd", "INDA");
  close(3, "SttlmInf");
  close(2, "GrpHdr");
  open(2, "CdtTrfTxInf");
  open(3, "PmtId");
  leaf(4, "InstrId", m.instrId);
  leaf(4, "EndToEndId", m.endToEndId);
  leaf(4, "UETR", m.uetr);
  close(3, "PmtId");
  leaf(3, "IntrBkSttlmAmt", m.amount, ` Ccy="${m.ccy}"`);
  leaf(3, "IntrBkSttlmDt", m.valueDate);
  leaf(3, "ChrgBr", m.chargeBearer);
  if (m.ultimateDebtor) named(3, "UltmtDbtr", m.ultimateDebtor);
  party(3, "Dbtr", m.debtor);
  account(3, "DbtrAcct", m.debtorAccount);
  agent(3, "DbtrAgt", m.debtorAgent);
  agent(3, "CdtrAgt", m.creditorAgent);
  party(3, "Cdtr", m.creditor);
  account(3, "CdtrAcct", m.creditorAccount);
  if (m.ultimateCreditor) named(3, "UltmtCdtr", m.ultimateCreditor);
  open(3, "RmtInf");
  for (const u of m.remittanceLines) leaf(4, "Ustrd", u);
  for (const inv of m.invoices) {
    open(4, "Strd");
    open(5, "RfrdDocInf");
    leaf(6, "Nb", inv.number);
    close(5, "RfrdDocInf");
    open(5, "RfrdDocAmt");
    leaf(6, "DuePyblAmt", inv.amount, ` Ccy="${inv.ccy}"`);
    close(5, "RfrdDocAmt");
    close(4, "Strd");
  }
  close(3, "RmtInf");
  close(2, "CdtTrfTxInf");
  close(1, "FIToFICstmrCdtTrf");
  close(0, "Document");
  return lines.join("\n") + "\n";
}

/**
 * The worked example in the article: one message with a long end-to-end
 * reference, an accented creditor name, an ultimate creditor, a debtor LEI and
 * a remittance that overflows. Fixed by hand, not drawn from the seed.
 */
export function workedExample(): MessageSpec {
  return {
    id: "WORKED",
    msgId: "SYN-20270213-042",
    created: "2027-02-13T09:30:00",
    instrId: "SI-20270213-042",
    endToEndId: "SYN-E2E-INV-2027-000418",
    uetr: "6f1c2a9e-3b7d-4c2e-9a51-0d4e8b7c2f10",
    amount: "48250.00",
    ccy: "EUR",
    valueDate: "2027-02-13",
    chargeBearer: "SHAR",
    debtor: {
      name: "Synthetic Cobalt Tooling Ltd 214",
      address: { structured: { strtNm: "Example Street", bldgNb: "17", pstCd: "10115", twnNm: "Sampletown", ctry: "DE" } },
      lei: "SYNTHLEI7Q4K2M9X3RXX",
    },
    debtorAccount: "SYNACCTQ7M2K4P9",
    debtorAgent: "SYNAXX01",
    creditorAgent: "SYNJXX02",
    creditor: {
      name: "Synthetic Société Ceramics 088",
      address: { structured: { strtNm: "Fictional Quay", bldgNb: "4", pstCd: "69002", twnNm: "Exampleburg", ctry: "FR" } },
    },
    creditorAccount: "SYNACCTR3T8W6Z2",
    ultimateCreditor: "Synthetic Beneficial Willow Trust 031",
    remittanceLines: [
      "Synthetic invoice batch 418",
      "Settles purchase orders 771204 771205 771219 and credit note 330918 for the quarter",
    ],
    invoices: [
      { number: "INV-2027-0418", amount: "30150.00", ccy: "EUR" },
      { number: "INV-2027-0419", amount: "18100.00", ccy: "EUR" },
    ],
    planted: ["LONG_E2E", "NON_LATIN", "ULTIMATE_CREDITOR", "LEI", "LONG_REMITTANCE", "STRUCTURED_REMITTANCE"],
  };
}
