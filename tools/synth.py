#!/usr/bin/env python3
"""Synthesise each block with Yosys for Xilinx 7-series and write web/public/data/synth.json. Post-synthesis estimates, NOT place-and-route."""
import json, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ["rtl/keccak_round.v", "rtl/sha3_256.v", "rtl/fifo2.v", "rtl/noc_router.v", "rtl/noc_mesh.v", "rtl/rv32i_core.v", "rtl/attest_agent.v",
       "rtl/tile_cpu.v", "rtl/tile_mem.v", "rtl/tile_rot.v", "rtl/tile_ext.v", "rtl/soc_top.v"]
BLOCKS = [("keccak_round", "Keccak-f round (combinational)"), ("sha3_256", "SHA3-256 engine"), ("noc_router", "Mesh router (one of six)"), ("noc_mesh", "Whole mesh (6 routers)"),
          ("rv32i_core", "RV32I core"), ("attest_agent", "Attestation agent"), ("tile_cpu", "CPU tile (core + memories + NI + agent)"), ("tile_mem", "Memory tile + gate"),
          ("tile_rot", "Root of trust"), ("tile_ext", "Untrusted port"), ("soc_top", "Whole SoC")]
def run(top):
    script = f"read_verilog -sv -DSYNTHESIS -I rtl {' '.join(SRC)}; hierarchy -top {top}; synth_xilinx -family xc7 -flatten -top {top}; stat"
    out = subprocess.run(["yosys", "-q", "-p", script, "-l", "/dev/stdout"], capture_output=True, text=True, cwd=ROOT, timeout=900).stdout
    tail = out[out.rfind("Number of cells"):] if "Number of cells" in out else out[-3000:]
    def cnt(pat): return sum(int(x) for x in re.findall(r"^\s+(?:" + pat + r")\s+(\d+)\s*$", tail, re.M))
    lut = cnt(r"LUT[1-6]"); ff = cnt(r"FD\w+"); carry = cnt(r"CARRY4"); bram = cnt(r"RAMB\w+"); lutram = cnt(r"RAM\d+\w*|RAMD\w+|RAM32\w+|RAM64\w+")
    mux = cnt(r"MUXF\d")
    return {"lut": lut, "ff": ff, "carry4": carry, "bram": bram, "lutram": lutram, "muxf": mux}
res = {}
for top, label in BLOCKS:
    try: r = run(top)
    except Exception as e: r = {"error": str(e)}
    r["label"] = label; res[top] = r; print(f"{top:14s} {r}", flush=True)
(ROOT / "web/public/data").mkdir(parents=True, exist_ok=True)
(ROOT / "web/public/data/synth.json").write_text(json.dumps({"tool": "Yosys " + subprocess.run(["yosys", "-V"], capture_output=True, text=True).stdout.split()[1], "target": "Xilinx 7-series (synth_xilinx -family xc7), post-synthesis, not placed and routed", "blocks": res}, indent=1))
