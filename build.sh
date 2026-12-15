#!/usr/bin/env bash
# Compile the SoC testbench with packet tracing.
set -e; cd "$(dirname "$0")"; mkdir -p build
python3 tools/provision.py >/dev/null
iverilog -g2012 -DTRACE -I rtl -o build/tb_soc.vvp tb/tb_soc.v rtl/soc_top.v rtl/noc_mesh.v rtl/noc_router.v rtl/fifo2.v rtl/tile_*.v rtl/rv32i_core.v rtl/attest_agent.v rtl/sha3_256.v rtl/keccak_round.v
