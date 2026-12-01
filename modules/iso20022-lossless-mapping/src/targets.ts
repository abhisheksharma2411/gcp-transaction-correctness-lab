// The two narrow targets an ISO 20022 message is squeezed into.
//
// LEGACY is shaped like an MT103: fixed-width fields, lines of 35 characters,
// a restricted character set, and a '+' appended where text was cut (the
// convention J.P. Morgan's ISO 20022 FAQ describes). Its field names describe
// roles, not real MT tags, and its widths are this model's choices, except the
// 16-character references, which match the limit Clearstream's CBPR+ note
// gives for MT202 field 21. It is not Swift's translator.
//
// CORE is a bank's own flattened payment table: UTF-8, single-line columns of
// fixed width, no marker when text is cut, and no column for some parties.
//
// This file is the code under test. The detector (src/detect.ts) does not
// import it; it reads the rendered text with its own reader (src/inverse.ts).

import { shapeOf, type Leaf } from "./xml.ts";

export type TargetName = "LEGACY" | "CORE";

/** Message-level codes named after the table in Clearstream's CBPR+ note. A model, not Swift's logic. */
export type TranslationCode = "TROK" | "TRAK" | "TRNR" | "TRFR";

export interface Mapped {
  target: TargetName;
  fields: Array<{ name: string; lines: string[] }>;
  selfReport: TranslationCode | null; // LEGACY only; CORE reports nothing
}

export interface MapOptions {
  /** A planted mapper defect: only the first unstructured remittance line is read. */
  defect?: "FIRST_REMITTANCE_LINE_ONLY";
}

const LINE = 35;
const LINES = 4;

// The MT "X" character set, as this model implements it.
const X_OK = /^[A-Za-z0-9/\-?:().,'+ ]$/;

/** Replaces characters outside the restricted set: strip accents, else '.'. */
export function toRestricted(s: string): string {
  let out = "";
  for (const ch of s) {
    if (X_OK.test(ch)) {
      out += ch;
      continue;
    }
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += base.length === 1 && X_OK.test(base) ? base : ".";
  }
  return out;
}

function get(ls: Leaf[], shape: string): Leaf[] {
  return ls.filter((l) => shapeOf(l.path) === shape);
}
function one(ls: Leaf[], shape: string): string {
  const hit = get(ls, shape);
  return hit.length > 0 ? hit[0].value : "";
}

const T = "CdtTrfTxInf";

function addressItems(ls: Leaf[], party: "Dbtr" | "Cdtr"): string[] {
  const a = `${T}/${party}/PstlAdr`;
  const lines = get(ls, `${a}/AdrLine`).map((l) => l.value);
  const strt = [one(ls, `${a}/StrtNm`), one(ls, `${a}/BldgNb`)].filter((x) => x !== "").join(" ");
  const town = [one(ls, `${a}/PstCd`), one(ls, `${a}/TwnNm`)].filter((x) => x !== "").join(" ");
  const ctry = one(ls, `${a}/Ctry`);
  return [...lines, strt, town, ctry].filter((x) => x !== "");
}

function remittanceItems(ls: Leaf[], opts: MapOptions): string[] {
  let ustrd = get(ls, `${T}/RmtInf/Ustrd`).map((l) => l.value);
  if (opts.defect === "FIRST_REMITTANCE_LINE_ONLY") ustrd = ustrd.slice(0, 1);
  const nbs = get(ls, `${T}/RmtInf/Strd/RfrdDocInf/Nb`).map((l) => l.value);
  const amts = get(ls, `${T}/RmtInf/Strd/RfrdDocAmt/DuePyblAmt`).map((l) => l.value);
  const ccys = get(ls, `${T}/RmtInf/Strd/RfrdDocAmt/DuePyblAmt/@Ccy`).map((l) => l.value);
  const inv = nbs.map((nb, i) => `/INV/${nb}/${ccys[i] ?? ""}${amts[i] ?? ""}`);
  return [...ustrd, ...inv];
}

// ---------------------------------------------------------------- LEGACY

interface Flags {
  refCut: boolean;
  otherCut: boolean;
  dropped: boolean;
}

function fixed(value: string, width: number, isRef: boolean, f: Flags): string[] {
  const x = toRestricted(value);
  if (x !== value) {
    if (isRef) f.refCut = true;
    else f.otherCut = true;
  }
  if (x.length <= width) return [x];
  if (isRef) f.refCut = true;
  else f.otherCut = true;
  return [x.slice(0, width - 1) + "+"];
}

function folded(items: string[], f: Flags): string[] {
  const chunks: string[] = [];
  for (const it of items) {
    const x = toRestricted(it);
    if (x !== it) f.otherCut = true;
    for (let i = 0; i < x.length; i += LINE) chunks.push(x.slice(i, i + LINE));
  }
  if (chunks.length <= LINES) return chunks;
  f.otherCut = true;
  const kept = chunks.slice(0, LINES);
  const last = kept[LINES - 1];
  kept[LINES - 1] = last.length >= LINE ? last.slice(0, LINE - 1) + "+" : last + "+";
  return kept;
}

/** Elements the legacy shape has no place for. */
const LEGACY_NO_HOME = [
  `${T}/UltmtDbtr/Nm`,
  `${T}/UltmtCdtr/Nm`,
  `${T}/Dbtr/Id/OrgId/LEI`,
  `${T}/Cdtr/Id/OrgId/LEI`,
];

export function toLegacy(ls: Leaf[], opts: MapOptions = {}): Mapped {
  const f: Flags = { refCut: false, otherCut: false, dropped: false };
  const fields: Mapped["fields"] = [];
  const put = (name: string, lines: string[]) => fields.push({ name, lines });

  put("MSG_REF", fixed(one(ls, "GrpHdr/MsgId"), 16, true, f));
  put("CREATED", fixed(one(ls, "GrpHdr/CreDtTm"), 19, false, f));
  put("TX_COUNT", fixed(one(ls, "GrpHdr/NbOfTxs"), 3, false, f));
  put("SETTLEMENT", fixed(one(ls, "GrpHdr/SttlmInf/SttlmMtd"), 4, false, f));
  put("SENDER_REF", fixed(one(ls, `${T}/PmtId/InstrId`), 16, true, f));
  put("END_TO_END", fixed(one(ls, `${T}/PmtId/EndToEndId`), 16, true, f));
  put("UETR", fixed(one(ls, `${T}/PmtId/UETR`), 36, true, f));
  put("VALUE_DATE", fixed(one(ls, `${T}/IntrBkSttlmDt`), 10, false, f));
  put("CURRENCY", fixed(one(ls, `${T}/IntrBkSttlmAmt/@Ccy`), 3, false, f));
  put("AMOUNT", fixed(one(ls, `${T}/IntrBkSttlmAmt`), 15, false, f));
  put("CHARGES", fixed(one(ls, `${T}/ChrgBr`), 4, false, f));
  put("ORDERING_ACCOUNT", fixed(one(ls, `${T}/DbtrAcct/Id/Othr/Id`), 34, false, f));
  put("ORDERING_CUSTOMER", folded([one(ls, `${T}/Dbtr/Nm`), ...addressItems(ls, "Dbtr")], f));
  put("ORDERING_INSTITUTION", fixed(one(ls, `${T}/DbtrAgt/FinInstnId/BICFI`), 11, false, f));
  put("ACCOUNT_WITH_INSTITUTION", fixed(one(ls, `${T}/CdtrAgt/FinInstnId/BICFI`), 11, false, f));
  put("BENEFICIARY_ACCOUNT", fixed(one(ls, `${T}/CdtrAcct/Id/Othr/Id`), 34, false, f));
  put("BENEFICIARY", folded([one(ls, `${T}/Cdtr/Nm`), ...addressItems(ls, "Cdtr")], f));
  put("REMITTANCE", folded(remittanceItems(ls, opts), f));

  if (ls.some((l) => LEGACY_NO_HOME.includes(shapeOf(l.path)))) f.dropped = true;

  let code: TranslationCode = "TROK";
  if (f.dropped) code = "TRAK";
  if (f.otherCut) code = "TRNR";
  if (f.refCut) code = "TRFR";
  return { target: "LEGACY", fields, selfReport: code };
}

// ---------------------------------------------------------------- CORE

function cut(value: string, width: number): string {
  return value.length <= width ? value : value.slice(0, width);
}

export function toCore(ls: Leaf[], opts: MapOptions = {}): Mapped {
  const fields: Mapped["fields"] = [];
  const put = (name: string, v: string) => fields.push({ name, lines: [v] });
  put("msg_id", cut(one(ls, "GrpHdr/MsgId"), 35));
  put("created_at", cut(one(ls, "GrpHdr/CreDtTm"), 19));
  put("tx_count", cut(one(ls, "GrpHdr/NbOfTxs"), 3));
  put("settlement_method", cut(one(ls, "GrpHdr/SttlmInf/SttlmMtd"), 4));
  put("instr_ref", cut(one(ls, `${T}/PmtId/InstrId`), 35));
  put("e2e_ref", cut(one(ls, `${T}/PmtId/EndToEndId`), 35));
  put("uetr", cut(one(ls, `${T}/PmtId/UETR`), 36));
  put("value_date", cut(one(ls, `${T}/IntrBkSttlmDt`), 10));
  put("ccy", cut(one(ls, `${T}/IntrBkSttlmAmt/@Ccy`), 3));
  put("amount", cut(one(ls, `${T}/IntrBkSttlmAmt`), 18));
  put("charge_bearer", cut(one(ls, `${T}/ChrgBr`), 4));
  put("payer_name", cut(one(ls, `${T}/Dbtr/Nm`), 35));
  put("payer_address", cut(addressItems(ls, "Dbtr").join(", "), 70));
  put("payer_lei", cut(one(ls, `${T}/Dbtr/Id/OrgId/LEI`), 20));
  put("payer_account", cut(one(ls, `${T}/DbtrAcct/Id/Othr/Id`), 34));
  put("payer_bank", cut(one(ls, `${T}/DbtrAgt/FinInstnId/BICFI`), 11));
  put("payee_bank", cut(one(ls, `${T}/CdtrAgt/FinInstnId/BICFI`), 11));
  put("payee_name", cut(one(ls, `${T}/Cdtr/Nm`), 35));
  put("payee_address", cut(addressItems(ls, "Cdtr").join(", "), 70));
  put("payee_account", cut(one(ls, `${T}/CdtrAcct/Id/Othr/Id`), 34));
  put("remittance", cut(remittanceItems(ls, opts).join(" / "), 140));
  return { target: "CORE", fields, selfReport: null };
}

export function mapTo(target: TargetName, ls: Leaf[], opts: MapOptions = {}): Mapped {
  return target === "LEGACY" ? toLegacy(ls, opts) : toCore(ls, opts);
}

/**
 * Renders the mapped form as the text a downstream system would receive.
 * LEGACY: `:NAME:line` with continuation lines. CORE: one JSON object per row.
 */
export function render(m: Mapped): string {
  if (m.target === "CORE") {
    const row: Record<string, string> = {};
    for (const f of m.fields) row[f.name] = f.lines[0];
    return JSON.stringify(row);
  }
  return m.fields.map((f) => `:${f.name}:${f.lines.join("\n")}`).join("\n") + "\n";
}
