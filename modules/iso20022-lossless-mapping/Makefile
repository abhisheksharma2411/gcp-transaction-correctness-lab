# One command runs everything. No cloud project, no credentials, no network.
#
#   make verify

NODE ?= node
NPX  ?= npx
PY   ?= python3

TESTS = tests/xml.test.ts tests/detect.test.ts tests/policy.test.ts tests/pipeline.test.ts tests/experiment.test.ts tests/harness.test.ts

.PHONY: help verify test typecheck report determinism mutate secret-scan clean

help:
	@echo "verify        run everything (no cloud project, no credentials, no network)"
	@echo "test          parser, detector, policy, pipeline, corpus claims, harness"
	@echo "typecheck     strict TypeScript check (needs: npm install)"
	@echo "report        run the synthetic corpus and write results/"
	@echo "determinism   run the report twice and fail if one byte differs"
	@echo "mutate        break the real source eleven ways; each must redden its declared tests"
	@echo "secret-scan   credential and card-number scan"
	@echo "clean         remove generated results"

verify: typecheck test report determinism mutate secret-scan
	@echo ""
	@echo "verify: PASS"

test:
	@echo "== parser, detector, policy, pipeline, corpus claims, harness =="
	$(NODE) --test $(TESTS)

typecheck:
	@echo "== strict type check =="
	@if [ -d node_modules/typescript ]; then \
		$(NPX) tsc --noEmit -p tsconfig.json && echo "typecheck: PASS"; \
	else \
		echo "typecheck: SKIPPED (run 'npm install' to enable)"; \
	fi

report:
	@echo "== synthetic corpus report =="
	@$(NODE) scripts/report.ts > /dev/null
	@echo "wrote results/results.json, report.md, worked-example.md"

determinism:
	@echo "== determinism =="
	@$(NODE) scripts/report.ts > /dev/null
	@shasum results/results.json results/report.md results/worked-example.md > .determinism-1
	@$(NODE) scripts/report.ts > /dev/null
	@shasum results/results.json results/report.md results/worked-example.md > .determinism-2
	@if cmp -s .determinism-1 .determinism-2; then echo "determinism: PASS (byte-identical re-run)"; rm -f .determinism-1 .determinism-2; \
	else echo "determinism: FAIL"; rm -f .determinism-1 .determinism-2; exit 1; fi

mutate:
	@echo "== source-level negative controls =="
	@$(PY) scripts/source-mutations.py

secret-scan:
	@echo "== secret scan =="
	@$(PY) scripts/secret-scan.py

clean:
	rm -rf results/*.json results/*.md
