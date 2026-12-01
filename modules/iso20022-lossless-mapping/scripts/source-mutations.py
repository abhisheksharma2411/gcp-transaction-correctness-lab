#!/usr/bin/env python3
"""Source-level negative controls.

Copies src/ and tests/ to a temporary directory, breaks the real code one way
at a time, runs the suite, and requires exactly the declared tests to fail. A
mutation that reddens a different set fails the build, and so does one that
reddens nothing. A final run of the unmutated copy guards the harness itself.

Nothing in the module directory is modified.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MUTATIONS = [
    (
        "M1 detector accepts a surviving prefix as the whole value",
        "src/detect.ts",
        'const kind: Kind = text === l.value ? "PRESERVED" : classify(l.value, text);',
        'const kind: Kind = text === l.value || l.value.startsWith(text.replace(/\\+$/, "")) ? "PRESERVED" : classify(l.value, text);',
        {'D02', 'D03', 'D09', 'E01', 'E09', 'L03', 'L06'},
    ),
    (
        "M2 detector skips elements the target has no place for",
        "src/detect.ts",
        'if (home.kind === "none") {',
        'if (home.kind === "none") { continue;',
        {'D05', 'D09', 'E01', 'E07', 'E09'},
    ),
    (
        "M3 detector strips accents before comparing, at both of its comparison sites",
        "src/detect.ts",
        [
            ("if (!absent.has(l) && text.includes(l.value)) {",
             'if (!absent.has(l) && text.includes(l.value.normalize("NFD").replace(/[\\u0300-\\u036f]/g, ""))) {'),
            ("function occurrences(text: string, v: string): number {\n  if (v === \"\") return 0;",
             'function occurrences(text: string, v0: string): number {\n  const v = v0.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");\n  if (v === "") return 0;'),
        ],
        {'D04', 'D09', 'E01', 'E09'},
    ),
    (
        "M4 detector trusts one surviving copy of a repeated value",
        "src/detect.ts",
        "let deficit = need - (occurrences(text, v) - explained);",
        "let deficit = 0;",
        {'D07'},
    ),
    (
        "M5 policy records an unknown element instead of rejecting",
        "src/policy.ts",
        "return best === null ? policy.unknown : best.sev;",
        'return best === null ? "RECORD" : best.sev;',
        {'P01'},
    ),
    (
        "M6 policy ignores the transliteration rule",
        "src/policy.ts",
        'if (f.kind === "ALTERED" && NAMES.includes(shapeOf(f.path)))',
        'if (false && f.kind === "ALTERED" && NAMES.includes(shapeOf(f.path)))',
        {'P05'},
    ),
    (
        "M7 store returns what it holds without checking the hash",
        "src/store.ts",
        "if (sha256(raw) !== key) throw new IntegrityError(`original for ${key} does not match its hash`);",
        "",
        {'L05'},
    ),
    (
        "M8 store never keeps the bytes",
        "src/store.ts",
        "if (!this._blobs.has(key)) {",
        "if (false) {",
        {'L01', 'L02', 'L04', 'L07', 'L08'},
    ),
    (
        "M9 pipeline treats a business reject as a crash",
        "src/pipeline.ts",
        'route: ruling.decision === "REJECT" ? "REPAIR" : "MAPPED",',
        'route: ruling.decision === "REJECT" ? (() => { throw new Error("reject"); })() : "MAPPED",',
        {'L01', 'L02', 'L03', 'L06', 'L07'},
    ),
    (
        "M10 oracle stops counting copies",
        "src/oracle.ts",
        "const missing = Math.max(0, want - occurrences(text, v));",
        "const missing = occurrences(text, v) > 0 ? 0 : want;",
        {'E01', 'H02'},
    ),
    (
        "M11 pipeline caches a result by hash alone, ignoring the version",
        "src/pipeline.ts",
        "const id = `${key}|${ctx.target}|${ctx.version}`;",
        "const id = `${key}|${ctx.target}`;",
        {'L08'},
    ),
]

FAIL_LINE = re.compile(r"^\s*✖ (.+?) \(\d")


def failing(workdir: str) -> list[str]:
    tests = sorted(t for t in os.listdir(os.path.join(workdir, "tests")) if t.endswith(".test.ts"))
    proc = subprocess.run(
        ["node", "--test", *[os.path.join("tests", t) for t in tests]],
        cwd=workdir, capture_output=True, text=True,
    )
    names = set()
    for line in proc.stdout.splitlines():
        m = FAIL_LINE.match(line)
        if m:
            names.add(m.group(1).split(" ")[0])
    return sorted(names)


def copy_module(dst: str) -> None:
    os.makedirs(dst)
    for d in ("src", "tests"):
        shutil.copytree(os.path.join(ROOT, d), os.path.join(dst, d))
    shutil.copy(os.path.join(ROOT, "package.json"), dst)


def main() -> int:
    ok = True
    with tempfile.TemporaryDirectory() as tmp:
        for i, entry in enumerate(MUTATIONS):
            if len(entry) == 4:
                name, rel, old, declared = entry
                new = None
            else:
                name, rel, old, new, declared = entry
            work = os.path.join(tmp, f"w{i}")
            copy_module(work)
            path = os.path.join(work, rel)
            src = open(path, encoding="utf-8").read()
            sites = old if isinstance(old, list) else [(old, new)]
            bad = [o for o, _ in sites if src.count(o) != 1]
            if bad:
                print(f"FAIL {name}: a mutation site is not unique or missing in {rel}: {bad[0][:60]}")
                ok = False
                continue
            for o, n in sites:
                src = src.replace(o, n, 1)
            open(path, "w", encoding="utf-8").write(src)
            actual = failing(work)
            if not actual:
                print(f"FAIL {name}: no test went red")
                ok = False
            elif set(actual) != declared:
                print(f"FAIL {name}: reddened {actual}, declared {sorted(declared)}")
                ok = False
            else:
                print(f"ok   {name}: red {', '.join(actual)}")
        base = os.path.join(tmp, "base")
        copy_module(base)
        if failing(base):
            print("FAIL harness: the unmutated copy does not pass")
            ok = False
        else:
            print("ok   harness: the unmutated copy passes")
    print("source mutations: PASS" if ok else "source mutations: FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
