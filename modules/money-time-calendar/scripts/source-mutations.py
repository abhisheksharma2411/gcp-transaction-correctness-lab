#!/usr/bin/env python3
"""Source-level negative controls.

The planted bugs in src/impls.ts are alternative implementations. This script
goes further: it copies src/ and tests/ to a temporary directory,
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
        "M1 month-end clamp removed",
        "src/civil.ts",
        "const d = Math.min(c.d, daysInMonth(y, m));",
        "const d = c.d;",
        {"D03", "D04", "D05", "Q-B1", "Q-B3", "Q-B4", "Q-B5", "Q-correct"},
    ),
    (
        "M2 century rule removed from leap years",
        "src/civil.ts",
        "return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;",
        "return y % 4 === 0;",
        {"D01", "D04", "D07", "Q-correct: passes"},
    ),
    (
        "M3 repeated wall-clock time resolved to the later instant",
        "src/zones.ts",
        'if (r.kind === "overlap") return r.earlier;',
        'if (r.kind === "overlap") return r.later;',
        {"Z02"},
    ),
    (
        "M4 southern-hemisphere daylight saving read as northern",
        "src/zones.ts",
        "t >= start || t < end;",
        "t >= start && t < end;",
        {"Z03", "Z05", "Z08"},
    ),
    (
        "M5 after the cut-off stays on the same day",
        "src/calendar.ts",
        'return { businessDate: nextBusinessDay(cal, local.date), reason: "after-cutoff"',
        'return { businessDate: local.date, reason: "after-cutoff"',
        {"K07", "Q-B1", "Q-B2", "Q-B3", "Q-B5", "Q-correct", "V05", "V06"},
    ),
    (
        "M6 Saturday holidays always move to Friday",
        "src/holidays.ts",
        'if (wd === 6) return policy === "federal-offices" ? addDays(holiday, -1) : null;',
        "if (wd === 6) return addDays(holiday, -1);",
        {"K03", "K04", "K05", "K09"},
    ),
    (
        "M7 period ledger check removed",
        "src/scheduler.ts",
        "if (ledger.has(key)) continue;",
        "",
        {"S05", "Q-B1", "Q-B2", "Q-B4", "Q-B5", "Q-correct"},
    ),
    (
        "M8 version lookup keeps the first version",
        "src/versioning.ts",
        "for (const v of list) if (v.publishedAt <= t) found = v;",
        "for (const v of list) if (v.publishedAt <= t && !found) found = v;",
        {"V01", "V06", "Q-B1", "Q-B2", "Q-B3", "Q-B4", "Q-correct"},
    ),
    (
        "M9 impact report moves items already past",
        "src/versioning.ts",
        "const past = compareDate(parseDate(it.date), asOfLocalDate) < 0;",
        "const past = false && compareDate(parseDate(it.date), asOfLocalDate) < 0;",
        {"V04"},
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
