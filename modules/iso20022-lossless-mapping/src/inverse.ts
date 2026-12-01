// The detector's view of each target: where every ISO 20022 element should
// land, and how to read the rendered text back.
//
// Written separately from the mappers in src/targets.ts and sharing no code
// with them. If a mapper and this table disagree about where an element goes,
// the detector reports a loss, which is the point: the table is the contract,
// the mapper is the implementation.

export type Home =
  | { kind: "exact"; field: string } // the element has a field of its own
  | { kind: "folded"; field: string; structured: boolean } // shares a text field; structured = its structure is lost
  | { kind: "none" }; // the target has nowhere to put it

const T = "CdtTrfTxInf";

const COMMON_LEGACY: Record<string, string> = {
  "GrpHdr/MsgId": "MSG_REF",
  "GrpHdr/CreDtTm": "CREATED",
  "GrpHdr/NbOfTxs": "TX_COUNT",
  "GrpHdr/SttlmInf/SttlmMtd": "SETTLEMENT",
  [`${T}/PmtId/InstrId`]: "SENDER_REF",
  [`${T}/PmtId/EndToEndId`]: "END_TO_END",
  [`${T}/PmtId/UETR`]: "UETR",
  [`${T}/IntrBkSttlmDt`]: "VALUE_DATE",
  [`${T}/IntrBkSttlmAmt/@Ccy`]: "CURRENCY",
  [`${T}/IntrBkSttlmAmt`]: "AMOUNT",
  [`${T}/ChrgBr`]: "CHARGES",
  [`${T}/DbtrAcct/Id/Othr/Id`]: "ORDERING_ACCOUNT",
  [`${T}/DbtrAgt/FinInstnId/BICFI`]: "ORDERING_INSTITUTION",
  [`${T}/CdtrAgt/FinInstnId/BICFI`]: "ACCOUNT_WITH_INSTITUTION",
  [`${T}/CdtrAcct/Id/Othr/Id`]: "BENEFICIARY_ACCOUNT",
};

const COMMON_CORE: Record<string, string> = {
  "GrpHdr/MsgId": "msg_id",
  "GrpHdr/CreDtTm": "created_at",
  "GrpHdr/NbOfTxs": "tx_count",
  "GrpHdr/SttlmInf/SttlmMtd": "settlement_method",
  [`${T}/PmtId/InstrId`]: "instr_ref",
  [`${T}/PmtId/EndToEndId`]: "e2e_ref",
  [`${T}/PmtId/UETR`]: "uetr",
  [`${T}/IntrBkSttlmDt`]: "value_date",
  [`${T}/IntrBkSttlmAmt/@Ccy`]: "ccy",
  [`${T}/IntrBkSttlmAmt`]: "amount",
  [`${T}/ChrgBr`]: "charge_bearer",
  [`${T}/Dbtr/Nm`]: "payer_name",
  [`${T}/Dbtr/Id/OrgId/LEI`]: "payer_lei",
  [`${T}/DbtrAcct/Id/Othr/Id`]: "payer_account",
  [`${T}/DbtrAgt/FinInstnId/BICFI`]: "payer_bank",
  [`${T}/CdtrAgt/FinInstnId/BICFI`]: "payee_bank",
  [`${T}/Cdtr/Nm`]: "payee_name",
  [`${T}/CdtrAcct/Id/Othr/Id`]: "payee_account",
};

const ADDR_PARTS = ["StrtNm", "BldgNb", "PstCd", "TwnNm", "Ctry"];

function partyFolds(party: "Dbtr" | "Cdtr", field: string, withName: boolean): Record<string, Home> {
  const out: Record<string, Home> = {};
  if (withName) out[`${T}/${party}/Nm`] = { kind: "folded", field, structured: false };
  out[`${T}/${party}/PstlAdr/AdrLine`] = { kind: "folded", field, structured: false };
  for (const p of ADDR_PARTS) out[`${T}/${party}/PstlAdr/${p}`] = { kind: "folded", field, structured: true };
  return out;
}

function remittanceFolds(field: string): Record<string, Home> {
  return {
    [`${T}/RmtInf/Ustrd`]: { kind: "folded", field, structured: false },
    [`${T}/RmtInf/Strd/RfrdDocInf/Nb`]: { kind: "folded", field, structured: true },
    [`${T}/RmtInf/Strd/RfrdDocAmt/DuePyblAmt`]: { kind: "folded", field, structured: true },
    [`${T}/RmtInf/Strd/RfrdDocAmt/DuePyblAmt/@Ccy`]: { kind: "folded", field, structured: true },
  };
}

function exact(m: Record<string, string>): Record<string, Home> {
  const out: Record<string, Home> = {};
  for (const [k, v] of Object.entries(m)) out[k] = { kind: "exact", field: v };
  return out;
}

export const HOMES: Record<"LEGACY" | "CORE", Record<string, Home>> = {
  LEGACY: {
    ...exact(COMMON_LEGACY),
    ...partyFolds("Dbtr", "ORDERING_CUSTOMER", true),
    ...partyFolds("Cdtr", "BENEFICIARY", true),
    ...remittanceFolds("REMITTANCE"),
  },
  CORE: {
    ...exact(COMMON_CORE),
    ...partyFolds("Dbtr", "payer_address", false),
    ...partyFolds("Cdtr", "payee_address", false),
    ...remittanceFolds("remittance"),
  },
};

/** Where a path (indexes already stripped) should land. Unknown shapes have no home. */
export function homeOf(target: "LEGACY" | "CORE", shape: string): Home {
  return HOMES[target][shape] ?? { kind: "none" };
}

/**
 * Reads rendered target text back into field -> text.
 * LEGACY continuation lines are joined with no separator, so a value that was
 * wrapped at 35 characters reads back whole.
 */
export function readBack(target: "LEGACY" | "CORE", text: string): Map<string, string> {
  const out = new Map<string, string>();
  if (target === "CORE") {
    const row = JSON.parse(text) as Record<string, unknown>;
    for (const [k, v] of Object.entries(row)) out.set(k, String(v));
    return out;
  }
  let current: string | null = null;
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const m = /^:([A-Z_]+):(.*)$/.exec(line);
    if (m) {
      current = m[1];
      out.set(current, m[2]);
    } else if (current !== null) {
      out.set(current, (out.get(current) ?? "") + line);
    } else {
      throw new Error(`text before the first field: ${line}`);
    }
  }
  return out;
}

/** Reads rendered LEGACY text into field -> last line, for the '+' marker detector. */
export function lastLines(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let current: string | null = null;
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const m = /^:([A-Z_]+):(.*)$/.exec(line);
    if (m) {
      current = m[1];
      out.set(current, m[2]);
    } else if (current !== null) {
      out.set(current, line);
    }
  }
  return out;
}
