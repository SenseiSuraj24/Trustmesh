#!/usr/bin/env python3
"""Collect measured project facts (test counts, sizes, latencies) into web/public/data/facts.json. Nothing here is typed in by hand:
each value is parsed from a command's output or a generated file, so the website can only show what the toolchain actually produced."""
import json, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
def sh(cmd, **kw): return subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT, **kw)
facts = {}
sha = sh([sys.executable, "tools/test_sha3.py"]).stdout
facts["sha3_vectors"] = len(re.findall(r"^len=\s*\d+\s+PASS", sha, re.M)); facts["sha3_all_pass"] = "ALL PASS" in sha
rtl = sh([sys.executable, "tools/run_rtl_tests.py"]).stdout
m = re.search(r"MESH sent=(\d+) received=(\d+) errors=(\d+)", rtl); facts["mesh_flits"] = int(m.group(1)); facts["mesh_errors"] = int(m.group(3)); facts["mesh_pass"] = "MESH PASS" in rtl
col = sh([sys.executable, "-m", "pytest", "--collect-only", "-q", "verifier"]).stdout
n = re.search(r"(\d+) tests? collected", col); facts["pytest_count"] = int(n.group(1)) if n else None
run = sh([sys.executable, "-m", "pytest", "-q", "verifier"]); facts["pytest_pass"] = run.returncode == 0
facts["rtl_files"] = len(list((ROOT / "rtl").glob("*.v"))); facts["rtl_lines"] = sum(len(p.read_text().splitlines()) for p in (ROOT / "rtl").glob("*.v"))
facts["tb_lines"] = sum(len(p.read_text().splitlines()) for p in (ROOT / "tb").glob("*.v"))
facts["python_lines"] = sum(len(p.read_text().splitlines()) for p in list((ROOT / "verifier/trustmesh").glob("*.py")) + list((ROOT / "tools").glob("*.py")))
prov = json.loads((ROOT / "build/provision.json").read_text()); facts["imem_bytes"] = prov["imem_words"] * 4; facts["firmware_instructions"] = prov["tiles"]["1"]["instructions"]
idx = json.loads((ROOT / "web/public/data/index.json").read_text()); facts["scenarios"] = len(idx["scenarios"]); facts["all_hw_sw_agree"] = all(s["all_hw_sw_agree"] for s in idx["scenarios"])
(ROOT / "web/public/data/facts.json").write_text(json.dumps(facts, indent=1)); print(json.dumps(facts, indent=1))
