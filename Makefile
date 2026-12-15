PY ?= python3
.PHONY: all setup provision rtl-test sim traces synth facts verifier-test web e2e single api clean
all: provision rtl-test traces synth facts verifier-test web e2e   ## everything, in dependency order

setup:            ## one-time: python + node dependencies (needs iverilog and yosys installed)
	$(PY) -m pip install -r requirements.txt
	cd web && npm ci
provision:        ## assemble firmware, derive demo keys, compute golden measurements
	$(PY) tools/provision.py
rtl-test:         ## unit-level RTL: SHA3 vs hashlib, mesh scoreboard
	$(PY) tools/run_rtl_tests.py
sim: provision    ## run one scenario and print the raw packet trace   (SCN=normal|tamper|revoke|forged)
	./build.sh && vvp build/tb_soc.vvp +scn=$(or $(SCN),normal) +cycles=9000
traces:           ## run all scenarios, co-check against the Python model, write web/public/data/*.json
	$(PY) tools/make_trace.py
synth:            ## Yosys area per block -> web/public/data/synth.json (several minutes)
	$(PY) tools/synth.py
facts:            ## collect measured facts (test counts, sizes) for the site
	$(PY) tools/make_facts.py
verifier-test:    ## verifier, API, crypto and RTL<->software co-simulation tests
	cd verifier && $(PY) -m pytest -q
web:              ## type-check and build the static site into web/dist
	cd web && npm run build
e2e:              ## browser tests incl. accessibility and phone layout (CHROMIUM_PATH optional)
	cd web && npx playwright test
single:           ## one self-contained HTML file that opens from disk
	cd web && SINGLE=1 npx vite build && ls -la dist-single/index.html
api:              ## verifier HTTP API on :8080 (docs at /docs)
	$(PY) -m uvicorn --app-dir verifier trustmesh.api:app --port 8080
clean:
	rm -rf build web/dist web/dist-single
