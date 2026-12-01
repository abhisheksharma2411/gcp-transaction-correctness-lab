// A deliberately small XML reader for the synthetic messages in this lab.
//
// It supports what the generator writes and nothing more: one root element,
// nested elements, attributes, text, the five predefined entities and an XML
// declaration. Comments, CDATA, processing instructions other than the
// declaration, and mixed content are rejected with an error rather than
// guessed at. A production system would use a real, schema-validating parser;
// see docs/MODEL.md.
//
// This file shares no code with the writer in src/corpus.ts. The writer escapes,
// this reader unescapes, and the tests round-trip one through the other.

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string | null; // set only on leaf elements
}

export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescape(raw: string, at: number): string {
  return raw.replace(/&([a-z]+);|&/g, (m, name: string | undefined) => {
    if (name !== undefined && name in ENTITIES) return ENTITIES[name];
    throw new XmlError(`unsupported entity ${m} near offset ${at}`);
  });
}

export function parseXml(input: string): XmlElement {
  let i = 0;
  const n = input.length;

  const skipSpace = () => {
    while (i < n && /\s/.test(input[i])) i++;
  };

  skipSpace();
  if (input.startsWith("<?xml", i)) {
    const end = input.indexOf("?>", i);
    if (end < 0) throw new XmlError("unterminated XML declaration");
    i = end + 2;
  }
  skipSpace();

  const readName = (): string => {
    const m = /^[A-Za-z_][A-Za-z0-9_.:-]*/.exec(input.slice(i, i + 200));
    if (!m) throw new XmlError(`expected a name at offset ${i}`);
    i += m[0].length;
    return m[0];
  };

  const readElement = (): XmlElement => {
    if (input[i] !== "<") throw new XmlError(`expected '<' at offset ${i}`);
    if (input.startsWith("<!--", i) || input.startsWith("<![CDATA[", i) || input.startsWith("<?", i)) {
      throw new XmlError(`comments, CDATA and processing instructions are not supported (offset ${i})`);
    }
    i++;
    const name = readName();
    const attrs: Record<string, string> = {};
    for (;;) {
      skipSpace();
      if (input.startsWith("/>", i)) {
        i += 2;
        return { name, attrs, children: [], text: "" };
      }
      if (input[i] === ">") {
        i++;
        break;
      }
      const an = readName();
      skipSpace();
      if (input[i] !== "=") throw new XmlError(`expected '=' after attribute ${an}`);
      i++;
      skipSpace();
      const q = input[i];
      if (q !== '"' && q !== "'") throw new XmlError(`expected a quoted value for ${an}`);
      const end = input.indexOf(q, i + 1);
      if (end < 0) throw new XmlError(`unterminated attribute ${an}`);
      if (an in attrs) throw new XmlError(`duplicate attribute ${an} on ${name}`);
      attrs[an] = unescape(input.slice(i + 1, end), i);
      i = end + 1;
    }

    const children: XmlElement[] = [];
    let textStart = i;
    let sawText = false;
    for (;;) {
      if (i >= n) throw new XmlError(`unterminated element ${name}`);
      if (input.startsWith("</", i)) {
        const raw = input.slice(textStart, i);
        i += 2;
        const close = readName();
        if (close !== name) throw new XmlError(`expected </${name}> but found </${close}>`);
        skipSpace();
        if (input[i] !== ">") throw new XmlError(`expected '>' closing ${name}`);
        i++;
        if (children.length > 0) {
          if (raw.trim() !== "") throw new XmlError(`mixed content in ${name}`);
          return { name, attrs, children, text: null };
        }
        return { name, attrs, children, text: unescape(raw, textStart) };
      }
      if (input[i] === "<") {
        const between = input.slice(textStart, i);
        if (between.trim() !== "") sawText = true;
        if (sawText) throw new XmlError(`mixed content in ${name}`);
        children.push(readElement());
        textStart = i;
        continue;
      }
      i++;
    }
  };

  const root = readElement();
  skipSpace();
  if (i !== n) throw new XmlError(`content after the root element at offset ${i}`);
  return root;
}

export interface Leaf {
  path: string;
  value: string;
}

/**
 * Flattens a parsed document into (path, value) leaves.
 *
 * Paths start below the message root (Document/FIToFICstmrCdtTrf), so they read
 * like `CdtTrfTxInf/Dbtr/Nm`. Repeated siblings get a 1-based index on every
 * occurrence (`Ustrd[1]`, `Ustrd[2]`); a single occurrence gets none. Attributes
 * appear as `<element path>/@<name>`. The namespace declaration on the root is
 * not a leaf.
 */
export function leaves(doc: XmlElement): Leaf[] {
  const out: Leaf[] = [];
  if (doc.name !== "Document" || doc.children.length !== 1) {
    throw new XmlError("expected Document with one message element");
  }
  const msg = doc.children[0];
  const walk = (el: XmlElement, prefix: string) => {
    for (const [a, v] of Object.entries(el.attrs)) out.push({ path: `${prefix}/@${a}`, value: v });
    if (el.text !== null) {
      out.push({ path: prefix, value: el.text });
      return;
    }
    const counts = new Map<string, number>();
    for (const c of el.children) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    const seen = new Map<string, number>();
    for (const c of el.children) {
      const k = (seen.get(c.name) ?? 0) + 1;
      seen.set(c.name, k);
      const seg = (counts.get(c.name) ?? 0) > 1 ? `${c.name}[${k}]` : c.name;
      walk(c, prefix === "" ? seg : `${prefix}/${seg}`);
    }
  };
  const top = new Set<string>();
  for (const c of msg.children) {
    // A message with two CdtTrfTxInf blocks is outside this lab's scope.
    if (top.has(c.name)) throw new XmlError(`more than one ${c.name}: one transaction per message only`);
    top.add(c.name);
    walk(c, c.name);
  }
  return out;
}

/** Strips repetition indexes so a path can be matched against a rule. */
export function shapeOf(path: string): string {
  return path.replace(/\[\d+\]/g, "");
}
