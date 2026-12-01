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
        "M1 residual rule removed",
        "src/reconcile.ts",
        "if (bankDay.residualMinor !== 0) {",
        "if (false && bankDay.residualMinor !== 0) {",
        {"R07", "R15", "C-BOOK_TRANSFERS: stays silent"},
    ),
    (
        "M2 misattribution branch removed",
        "src/reconcile.ts",
        "if (j >= 0) {\n        const p = leftoverLed",
        "if (false && j >= 0) {\n        const p = leftoverLed",
        {"R03 P6", "R04", "R09", "C-FULL: fails to name", "C-IDENTITY: fails to name",
         "C-BOOK_TRANSFERS: fails to name", "C-NO_AGEING: fails to name",
         "C-guard: every single-mechanism", "C-headline: a sum-only check misses", "R15"},
    ),
    (
        "M3 cash-side duplicate detection removed",
        "src/reconcile.ts",
        'if (matchedRefs.has(`${p.bankId}|${p.ref}`)) return "DUPLICATE_POSTING";',
        "",
        {"R03 P7", "R04", "R08", "C-NO_OWNER_CHECK: fails to name", "C-guard: every single-mechanism"},
    ),
    (
        "M4 merge forgets which checks saw a break",
        "src/reconcile.ts",
        "for (const by of b.seenBy) if (!prev.seenBy.includes(by)) prev.seenBy.push(by);",
        "",
        {"R08"},
    ),
    (
        "M5 bank view ignores the bank",
        "src/view.ts",
        "const atBank = (b: BankId) => !filterByBank || b === bankId;",
        "const atBank = (_b: BankId) => true;",
        {"V01", "V03", "V04"},
    ),
    (
        "M6 oracle forgets opening balances",
        "src/oracle.ts",
        "for (const o of r.opening) out[o.bankId] -= big(o.balanceMinor);",
        "",
        {"S02"},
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
