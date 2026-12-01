import { test } from "node:test";
import assert from "node:assert/strict";
import { leaves, parseXml, shapeOf, XmlError } from "../src/xml.ts";
import { generate, toXml, workedExample } from "../src/corpus.ts";
import { specValues } from "../src/oracle.ts";

test("X01 every value the generator writes reads back as a leaf, for the whole corpus", () => {
  for (const m of [...generate(2911, 500), workedExample()]) {
    const got = leaves(parseXml(toXml(m))).map((l) => l.value).sort();
    // specValues lists exactly what toXml writes; the two were written separately
    assert.deepEqual(got, specValues(m).sort(), m.id);
  }
});

test("X02 the five predefined entities are unescaped", () => {
  const doc = parseXml('<Document><M><A x="&quot;q&apos;">a &amp; b &lt;c&gt;</A></M></Document>');
  const ls = leaves(doc);
  assert.deepEqual(ls, [
    { path: "A/@x", value: "\"q'" },
    { path: "A", value: "a & b <c>" },
  ]);
});

test("X03 unsupported or malformed input is rejected, not guessed at", () => {
  const bad = [
    "<Document><!-- c --><M><A>1</A></M></Document>",
    "<Document><M><A><![CDATA[x]]></A></M></Document>",
    "<Document><M><A>1</B></M></Document>",
    "<Document><M>text<A>1</A></M></Document>",
    "<Document><M><A>&nbsp;</A></M></Document>",
    "<Document><M><A>1</A></M></Document><Extra/>",
    "<Document><M><A>1</A>",
  ];
  for (const b of bad) assert.throws(() => leaves(parseXml(b)), XmlError, b);
});

test("X04 repeated siblings are indexed, single ones are not", () => {
  const ls = leaves(parseXml("<Document><M><R><U>a</U><U>b</U><S>c</S></R></M></Document>"));
  assert.deepEqual(ls.map((l) => l.path), ["R/U[1]", "R/U[2]", "R/S"]);
  assert.equal(shapeOf("R/U[2]"), "R/U");
});

test("X05 a second transaction block is refused: one transaction per message", () => {
  assert.throws(() => leaves(parseXml("<Document><M><T><A>1</A></T><T><A>2</A></T></M></Document>")), XmlError);
});
