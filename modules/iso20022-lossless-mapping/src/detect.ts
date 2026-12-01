// Field-level loss detection by round trip.
//
// For every leaf of the original message, find where the contract (src/inverse.ts)
// says it should land, read that field back out of the rendered target text, and
// classify what survived. The detector never asks the mapper what it did, and
// imports nothing from src/targets.ts.

import { leaves, parseXml, shapeOf, type Leaf } from "./xml.ts";
import { homeOf, readBack } from "./inverse.ts";

export type Kind =
  | "PRESERVED" // the value is in its own field, unchanged
  | "FOLDED" // the text survived inside a shared field, but its structure did not
  | "TRUNCATED" // a prefix survived, then the field ended or a '+' marker
  | "ALTERED" // same length, but characters were replaced
  | "DROPPED"; // nothing of it survived, or the target has nowhere to put it

export interface Finding {
  path: string;
  value: string;
  kind: Kind;
  field: string | null;
}

export const TEXT_LOSS: readonly Kind[] = ["TRUNCATED", "ALTERED", "DROPPED"];
export const isTextLoss = (f: Finding) => TEXT_LOSS.includes(f.kind);
export const isLoss = (f: Finding) => f.kind !== "PRESERVED";

/** A window of `text` matching `v` everywhere except where `v` has a non-ASCII character. */
function replacedWindow(v: string, text: string): boolean {
  if (![...v].some((c) => c.charCodeAt(0) > 127)) return false;
  const vs = [...v];
  const ts = [...text];
  for (let p = 0; p + vs.length <= ts.length; p++) {
    let ok = true;
    for (let i = 0; i < vs.length && ok; i++) {
      if (vs[i] !== ts[p + i] && vs[i].charCodeAt(0) <= 127) ok = false;
    }
    if (ok) return true;
  }
  return false;
}

/** The longest prefix of `v` that survives and is followed by the end of the field or a '+'. */
function survivingPrefix(v: string, text: string): number {
  for (let k = v.length - 1; k >= 1; k--) {
    const pre = v.slice(0, k);
    let from = 0;
    for (;;) {
      const p = text.indexOf(pre, from);
      if (p < 0) break;
      const after = p + k;
      if (after === text.length || text[after] === "+") return k;
      from = p + 1;
    }
  }
  return 0;
}

function classify(v: string, text: string): Kind {
  if (replacedWindow(v, text)) return "ALTERED";
  if (survivingPrefix(v, text) > 0) return "TRUNCATED";
  return "DROPPED";
}

function occurrences(text: string, v: string): number {
  if (v === "") return 0;
  let n = 0;
  for (let p = text.indexOf(v); p >= 0; p = text.indexOf(v, p + v.length)) n++;
  return n;
}

/**
 * In a shared field, finding a value once does not prove that every element
 * carrying it arrived: two invoices in EUR need two "EUR"s. For each value,
 * count the elements that carry exactly it, and the copies in the text that are
 * not explained by a longer element that arrived (a building number "5" inside
 * a surviving postcode). Where copies are short, the latest elements in
 * document order are judged missing, because a cut removes the tail.
 */
function absentInFold(text: string, here: Leaf[]): Set<Leaf> {
  const absent = new Set<Leaf>();
  for (const v of new Set(here.map((l) => l.value))) {
    const need = here.filter((l) => l.value === v).length;
    const explained = here
      .filter((l) => l.value !== v && l.value.includes(v) && text.includes(l.value))
      .reduce((n, l) => n + occurrences(l.value, v), 0);
    let deficit = need - (occurrences(text, v) - explained);
    for (let i = here.length - 1; i >= 0 && deficit > 0; i--) {
      if (here[i].value === v) {
        absent.add(here[i]);
        deficit--;
      }
    }
  }
  return absent;
}

export function detect(target: "LEGACY" | "CORE", original: Leaf[], rendered: string): Finding[] {
  const fields = readBack(target, rendered);
  const byField = new Map<string, Leaf[]>();
  for (const l of original) {
    const h = homeOf(target, shapeOf(l.path));
    if (h.kind === "folded") byField.set(h.field, [...(byField.get(h.field) ?? []), l]);
  }
  const absent = new Set<Leaf>();
  for (const [field, here] of byField) for (const l of absentInFold(fields.get(field) ?? "", here)) absent.add(l);

  const out: Finding[] = [];
  for (const l of original) {
    const home = homeOf(target, shapeOf(l.path));
    if (home.kind === "none") {
      out.push({ path: l.path, value: l.value, kind: "DROPPED", field: null });
      continue;
    }
    const text = fields.get(home.field);
    if (text === undefined) {
      out.push({ path: l.path, value: l.value, kind: "DROPPED", field: home.field });
      continue;
    }
    if (home.kind === "exact") {
      const kind: Kind = text === l.value ? "PRESERVED" : classify(l.value, text);
      out.push({ path: l.path, value: l.value, kind, field: home.field });
      continue;
    }
    if (!absent.has(l) && text.includes(l.value)) {
      out.push({ path: l.path, value: l.value, kind: home.structured ? "FOLDED" : "PRESERVED", field: home.field });
      continue;
    }
    out.push({ path: l.path, value: l.value, kind: classify(l.value, text), field: home.field });
  }
  return out;
}

/** Convenience: detect from raw XML. */
export function detectRaw(target: "LEGACY" | "CORE", rawXml: string, rendered: string): Finding[] {
  return detect(target, leaves(parseXml(rawXml)), rendered);
}
