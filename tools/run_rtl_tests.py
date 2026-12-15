#!/usr/bin/env python3
"""Unit-level RTL checks: SHA3 vs hashlib, mesh scoreboard."""
import pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent; B = ROOT / "build"; B.mkdir(exist_ok=True)
rc = subprocess.call([sys.executable, str(ROOT / "tools/test_sha3.py")])
subprocess.run(["iverilog", "-g2012", "-I", str(ROOT / "rtl"), "-o", str(B / "tb_mesh.vvp"), str(ROOT / "tb/tb_mesh.v"), str(ROOT / "rtl/noc_mesh.v"), str(ROOT / "rtl/noc_router.v"), str(ROOT / "rtl/fifo2.v")], check=True)
out = subprocess.run(["vvp", str(B / "tb_mesh.vvp")], capture_output=True, text=True, check=True).stdout; print(out.strip().splitlines()[0]); print(out.strip().splitlines()[1])
sys.exit(rc or (0 if "MESH PASS" in out else 1))
