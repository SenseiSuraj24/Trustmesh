#!/usr/bin/env python3
"""Co-simulate the Verilog SHA3-256 core against Python's hashlib across rate-block boundaries."""
import hashlib, subprocess, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
B = ROOT / "build"; B.mkdir(exist_ok=True)
subprocess.run(["iverilog", "-g2012", "-o", str(B / "tb_sha3.vvp"), str(ROOT / "tb/tb_sha3.v"),
                str(ROOT / "rtl/sha3_256.v"), str(ROOT / "rtl/keccak_round.v")], check=True)
lens = [0, 4, 8, 64, 128, 132, 136, 140, 268, 272, 276, 408, 1024, 2048]
bad = 0
for n in lens:
    out = subprocess.run(["vvp", str(B / "tb_sha3.vvp"), f"+len={n}"], capture_output=True, text=True, check=True).stdout
    line = [l for l in out.splitlines() if l.startswith("DIGEST")][0].split()
    msg = bytes(((i * 7 + 3) & 0xFF) for i in range(n))
    exp = hashlib.sha3_256(msg).hexdigest()
    ok = line[1] == exp
    bad += not ok
    print(f"len={n:5d}  {'PASS' if ok else 'FAIL'}  {line[2]}")
print("SHA3 co-sim:", "ALL PASS" if not bad else f"{bad} FAILED")
sys.exit(1 if bad else 0)
