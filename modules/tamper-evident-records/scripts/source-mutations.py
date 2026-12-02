#!/usr/bin/env python3
"""Source-level negative controls.

The option variants in src/controls.ts switch mechanisms off through flags.
This script goes further: it copies src/ and tests/ to a temporary directory,
breaks the real code one way at a time, runs the suite, and requires exactly
the declared tests to fail. A mutation that reddens a different set fails the
build, and so does one that reddens nothing.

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
        "M1 store lets a locked retention period be shortened",
        "src/store.ts",
        "if (b.locked && shortens && !this.ignoreLockOnShorten) {",
        "if (false && b.locked && shortens) {",
        {"S05", "SC R3", "SC R4"},
    ),
    (
        "M2 store ignores the bucket retention period",
        "src/store.ts",
        "if (b.retentionSeconds !== null && t < o.retentionBase + b.retentionSeconds) return",
        "if (false && b.retentionSeconds !== null) return",
        {"S02", "S03", "S04", "S08", "S11", "S12", "S14", "S16",
         "SC R1", "SC R2", "SC R5", "SC R7", "SC R8", "C-guard"},
    ),
    (
        "M3 store ignores the project lien",
        "src/store.ts",
        "    if (p.lien) {\n      this._admin(t, actor, \"projects.delete\"",
        "    if (false && p.lien) {\n      this._admin(t, actor, \"projects.delete\"",
        {"S07", "SC R6"},
    ),
    (
        "M4 store destroys a key version that protects locked records",
        "src/store.ts",
        "if (locked && this.deletable(b, o, t) !== \"OK\") {",
        "if (false && locked) {",
        {"S12", "SC R7"},
    ),
    (
        "M5 lifecycle ignores retention and holds",
        "src/store.ts",
        "      if (this.deletable(b, o, t) !== \"OK\") continue;\n      o.live = false;",
        "      o.live = false;",
        {"S14", "SC R8", "SC H1"},
    ),
    (
        "M6 verifier drops the hash-chain check",
        "src/verifier.ts",
        "if (committed !== null && committed !== p.hash) {",
        "if (false && committed !== null) {",
        {"V03", "V04", "SC D1", "SC D6", "SC-harness", "C-INDEX"},
    ),
    (
        "M7 verifier treats every absence as fine",
        "src/verifier.ts",
        "if (opt.trustAbsence) continue;",
        "continue;",
        {"V06", "V07", "SC D3", "SC D4", "SC D7", "SC H2", "SC E2", "O01"},
    ),
    (
        "M8 verifier skips the legal-hold register",
        "src/verifier.ts",
        "if (!opt.skipHoldRegister) {",
        "if (false) {",
        {"V08", "SC H3", "O01"},
    ),
    (
        "M9 verifier accepts any logged disposal as on time",
        "src/verifier.ts",
        "else if (goneAt < m.retainUntil) out.push(",
        "else if (false) out.push(",
        {"V07", "SC D3", "O01"},
    ),
    (
        "M10 verifier takes the newest generation as the record's identity",
        "src/verifier.ts",
        "if (!prev || r.generation < prev.generation) firstIndex.set(k, r);",
        "if (!prev || r.generation > prev.generation) firstIndex.set(k, r);",
        {"SC D1", "SC D6", "SC-harness", "C-CHAIN"},
    ),
    (
        # The shared-helper question: the producer hashes with its own code,
        # so a verifier digest that ignores content disagrees with every
        # committed hash and the suite goes red loudly, not silently green.
        "M11 verifier digest ignores the bytes",
        "src/verifier.ts",
        'return createHash("sha256").update(bytes, "utf8").digest("hex");',
        'return createHash("sha256").update("", "utf8").digest("hex");',
        {"V0", "V10", "SC", "O01", "O03", "C-"},
    ),
]

FAIL_LINE = re.compile(r"^\s*✖ (.+?) \(\d")


def failing(workdir: str) -> list[str]:
    tests = sorted(os.listdir(os.path.join(workdir, "tests")))
    proc = subprocess.run(
        ["node", "--test", *[os.path.join("tests", t) for t in tests]],
        cwd=workdir, capture_output=True, text=True,
    )
    names = set()
    for line in proc.stdout.splitlines():
        m = FAIL_LINE.match(line)
        if m:
            names.add(m.group(1))
    return sorted(names)


def matches(declared: set[str], actual: list[str]) -> bool:
    # Every declared prefix must match a failing test, and every failing test a prefix.
    hit = all(any(a.startswith(d) for a in actual) for d in declared)
    covered = all(any(a.startswith(d) for d in declared) for a in actual)
    return hit and covered


def main() -> int:
    ok = True
    with tempfile.TemporaryDirectory() as tmp:
        for name, rel, old, new, declared in MUTATIONS:
            work = os.path.join(tmp, "w")
            shutil.rmtree(work, ignore_errors=True)
            os.makedirs(work)
            for d in ("src", "tests"):
                shutil.copytree(os.path.join(ROOT, d), os.path.join(work, d))
            shutil.copy(os.path.join(ROOT, "package.json"), work)
            path = os.path.join(work, rel)
            src = open(path, encoding="utf-8").read()
            if old not in src:
                print(f"FAIL {name}: mutation site not found in {rel}")
                ok = False
                continue
            open(path, "w", encoding="utf-8").write(src.replace(old, new, 1))
            actual = failing(work)
            if not actual:
                print(f"FAIL {name}: no test went red")
                ok = False
            elif not matches(declared, actual):
                print(f"FAIL {name}: reddened {actual}, declared {sorted(declared)}")
                ok = False
            else:
                print(f"ok   {name}: {len(actual)} named test(s) red")
        baseline = os.path.join(tmp, "base")
        os.makedirs(baseline)
        for d in ("src", "tests"):
            shutil.copytree(os.path.join(ROOT, d), os.path.join(baseline, d))
        shutil.copy(os.path.join(ROOT, "package.json"), baseline)
        if failing(baseline):
            print("FAIL harness: the unmutated copy does not pass")
            ok = False
        else:
            print("ok   harness: the unmutated copy passes")
    print("source mutations: PASS" if ok else "source mutations: FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
