# One command runs everything. No cloud project, no credentials, no network.
#
#   make verify

NODE ?= node
NPX  ?= npx
PY   ?= python3

TESTS = tests/civil.test.ts tests/zones.test.ts tests/calendar.test.ts tests/scheduler.test.ts tests/versioning.test.ts tests/properties.test.ts

.PHONY: help verify test typecheck no-clock report determinism mutate secret-scan tz-crosscheck clean

help:
	@echo "verify         run everything (no cloud project, no credentials, no network)"
	@echo "test           dates, zones, calendars, the daily job, versions, the property suite"
	@echo "typecheck      strict TypeScript check (needs: npm install)"
	@echo "no-clock       fail if src/ or scripts/report.ts reads the clock or Math.random"
	@echo "report         write results/"
	@echo "determinism    run the report twice and fail if one byte differs"
	@echo "mutate         break the real source nine ways; each must redden its declared tests"
	@echo "secret-scan    credential and card-number scan"
	@echo "tz-crosscheck  compare the zone rules with this host's time zone database (not part of verify)"
	@echo "clean          remove generated results"

verify: typecheck no-clock test report determinism mutate secret-scan
	@echo ""
	@echo "verify: PASS"

test:
	@echo "== dates, zones, calendars, daily job, versions, properties =="
	$(NODE) --test $(TESTS)

typecheck:
	@echo "== strict type check =="
	@if [ -d node_modules/typescript ]; then \
		$(NPX) tsc --noEmit -p tsconfig.json && echo "typecheck: PASS"; \
	else \
		echo "typecheck: SKIPPED (run 'npm install' to enable)"; \
	fi

no-clock:
	@echo "== no clock reads in src/ or the report =="
	@if grep -nE 'Date\.now|new Date\(\)|Math\.random|performance\.now|process\.hrtime' src/*.ts scripts/report.ts; then \
		echo "no-clock: FAIL"; exit 1; \
	else echo "no-clock: PASS (src/ and scripts/report.ts take every time as a parameter)"; fi

report:
	@echo "== report =="
	@$(NODE) scripts/report.ts

determinism:
	@echo "== determinism =="
	@$(NODE) scripts/report.ts > /dev/null
	@shasum results/*.json results/report.md > .determinism-1
	@$(NODE) scripts/report.ts > /dev/null
	@shasum results/*.json results/report.md > .determinism-2
	@if cmp -s .determinism-1 .determinism-2; then echo "determinism: PASS (byte-identical re-run)"; rm -f .determinism-1 .determinism-2; \
	else echo "determinism: FAIL"; rm -f .determinism-1 .determinism-2; exit 1; fi

mutate:
	@echo "== source-level negative controls =="
	@$(PY) scripts/source-mutations.py

secret-scan:
	@echo "== secret scan =="
	@$(PY) scripts/secret-scan.py

tz-crosscheck:
	@$(NODE) scripts/tz-crosscheck.ts

clean:
	rm -rf results/*.json results/*.md
