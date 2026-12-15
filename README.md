# TrustMesh

A verified, end-to-end prototype of **hardware attestation on a RISC-V network-on-chip**, with a **post-quantum software verifier** and an
interactive explorer that replays *real simulation traces*.

A hardware root of trust challenges each processor tile with a fresh nonce. The tile hashes its entire instruction memory with SHA-3, binds the
hash to the nonce with a keyed MAC, and returns the evidence across the mesh. If it verifies, the root of trust tells a hardware access gate to
permit that tile to use shared memory; otherwise the gate stays shut (fail closed). An off-chip verifier independently re-derives the result,
checks it against an ML-DSA-signed reference manifest, and issues a signed attestation token. The website replays every packet and lets your
browser re-check the cryptography itself.

```
 off-chip (Python)                          on-chip (Verilog, simulated with Icarus, synthesised with Yosys)
 ┌──────────────────────────┐              ┌───────────────────────────────────────────────┐
 │ vendor key ──signs──▶ RIM │  evidence    │  RoT(0,0)   CPU A(1,0)   Memory+gate(2,0)     │
 │ verifier: nonce, appraise │◀────────────│  CPU B(0,1) spare(1,1)   untrusted port(2,1)   │
 │ ML-DSA-65 token           │              │  3×2 XY mesh · 96-bit single-flit packets      │
 │ ML-KEM-768 key wrap       │              └───────────────────────────────────────────────┘
 └──────────────────────────┘
```

## Quick start

Needs Python 3.11+, Node 20+, [Icarus Verilog](https://steveicarus.github.io/iverilog/) and [Yosys](https://yosyshq.net/yosys/).

```bash
make setup          # python + node dependencies
make all            # provision → RTL tests → traces → synthesis → facts → pytest → site build → browser tests
```

Or step by step:

```bash
make provision rtl-test      # firmware, keys, SHA3 vs hashlib, mesh scoreboard
make traces                  # 4 scenarios, RTL ↔ Python co-check, writes web/public/data/*.json
make verifier-test           # 16 tests incl. RTL↔software co-simulation
cd web && npm run dev        # explorer on http://localhost:5173
make single                  # one self-contained HTML file in web/dist-single/
make api                     # verifier HTTP API on :8080 (OpenAPI docs at /docs)
make sim SCN=tamper          # raw packet trace of a scenario
```

## What is verified, and how

| Claim | Evidence |
|---|---|
| SHA3-256 RTL is correct | Matches Python `hashlib` on 14 message lengths including every 136-byte rate-block boundary (`tools/test_sha3.py`) |
| The mesh delivers every packet once, intact, to the right tile | Random all-to-all scoreboard: 804 flits, 0 errors (`tb/tb_mesh.v`) |
| Hardware and software agree | On every scenario the RTL's MAC is recomputed in Python and must match bit for bit; decisions must agree (`verifier/tests/test_cosim.py`) |
| A 1-bit change in code that never runs is caught | `tamper` scenario: byte 800 of 2 KB flipped; measurement mismatch; access refused while the program still runs |
| Revocation and re-attestation work | `revoke` scenario: UART shows `DENIED → OK → DENIED → OK` |
| Forged control packets are dropped | `forged` scenario: GRANT claiming to be from the root of trust is stamped with the real source and dropped at the gate |
| Verifier rejects replay, forgery, expiry, wrong key, tampered manifest, revoked tile | `verifier/tests/test_verifier.py` |
| The site shows what the toolchain produced | Playwright asserts the end state of each scenario, the in-browser MAC and ML-DSA checks, keyboard use, axe accessibility (dark and light) and phone layout |

## Results (post-synthesis, Yosys, Xilinx 7-series; not place-and-route)

| Block | LUT | FF |
|---|---:|---:|
| SHA3-256 engine | 4,724 | 1,621 |
| Router (one of six) | 2,222 | 979 |
| Whole mesh | 10,739 | 3,955 |
| RV32I core | 1,566 | 1,099 |
| Root of trust | 8,789 | 2,447 |
| **Whole SoC** | **29,722** | **10,387** |

Challenge → decision: **1,507 cycles**. Memory round trip: **5 cycles** (1 hop), **9 cycles** (3 hops).
Two blocks were first synthesised at ≈13 k and ≈38 k LUTs and rewritten; see `docs/DECISIONS.md` (ADR-6, ADR-7).

## Honest scope

Built: everything above. **Not built:** ML-KEM/ML-DSA/NTT in hardware (the chip's proof is symmetric SHA-3; PQ crypto is software only),
a hardware TRNG (nonces come from a SHA-3 counter generator), place-and-route / Fmax / power, a board run, formal proof, a physical
chip-to-verifier link, side-channel or physical-attack resistance. The Python PQ libraries are reference implementations, not constant-time.
Demo device keys derive from a public seed and are not secret. Details: `docs/THREAT_MODEL.md`.

## Layout

| Path | What |
|---|---|
| `rtl/` | Verilog: Keccak round, SHA3 engine, router, mesh, RV32I core, attestation agent, tiles, SoC top |
| `tb/` | Testbenches: SHA3, mesh scoreboard, SoC scenarios |
| `sw/`, `tools/asm.py` | Firmware sources and a small RV32I assembler (no toolchain needed) |
| `tools/` | Provisioning, trace pipeline, synthesis, facts, test runners |
| `verifier/trustmesh/` | Reference model, ML-DSA manifest, appraisal, tokens, ML-KEM key wrap, FastAPI service |
| `web/` | Vite + TypeScript explorer (2D SVG and lazy-loaded three.js 3D views, in-browser crypto) |
| `docs/` | Architecture, threat model, decision records, interview guide, roadmap |

## Credits

The idea of presenting a hardware prototype as a linked 2D/3D explorer with evidence labels was inspired by the public
`arnav1609/Pqattest_Website` project. No code, text, data or images from it are used here: the RTL, verifier, trace pipeline,
site and every figure are new and produced by this repository's own toolchain.
