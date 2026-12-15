# Interview guide

Everything below is grounded in this repository. Read the code behind each answer before you use it; you should be able to open the file and show it.

## 30-second pitch
"I built an end-to-end hardware attestation prototype. A hardware root of trust on a RISC-V mesh challenges each core with a fresh nonce; the core
hashes its whole instruction memory with SHA-3 and proves it with a keyed MAC. Only then does a hardware gate let it touch shared memory. A
post-quantum verifier signs the result, and a website replays the actual simulation trace and lets you verify the cryptography in your browser. I wrote
the RTL, the verifier, the test and co-simulation harness, and the site, and I can tell you exactly what it does and does not prove."

## 5-minute demo script (use the live site)
1. **Boot and attest** (Explore): CPUs are refused first, then CPU A gets granted after 1,507 cycles. Point at the CHALLENGE and EVIDENCE packets.
2. **Tampered firmware:** one bit flipped in code that never runs; the program still prints, but the gate refuses it. "That is why I hash all of IMEM."
3. **Forged packet:** the attacker claims to be the root of trust; the port stamps its true ID and the gate drops it.
4. **Verify page:** recompute the MAC in the browser, flip a bit, watch it fail; edit a token claim, watch the ML-DSA signature fail.
5. **Results page:** show the badges. Then say what is *not* measured. Interviewers trust people who volunteer limits.

## Questions you should expect, with grounded answers
1. **Why SHA-3 and not SHA-2/HMAC?** SHA-3 has no length-extension weakness, so `H(key‖msg)` is a sound MAC and needs no HMAC double hash (`reference.py`, `attest_agent.v`).
2. **Where is the post-quantum part?** Software side: ML-DSA-65 signs manifests and tokens; ML-KEM-768 wraps device keys. The chip uses SHA-3 only. I did not implement ML-DSA/NTT in RTL and say so.
3. **Is the Python PQ library production-grade?** No: reference implementations, not constant-time. Production would use liboqs or a validated module.
4. **How do you know the RTL SHA-3 is right?** 14 message lengths against `hashlib`, including 132/136/140 and 268/272/276 (rate-block boundaries) (`tools/test_sha3.py`).
5. **How do you know the whole flow is right?** Co-simulation: the RTL's expected tag is recomputed in Python on every scenario and must match; hardware and verifier decisions must agree (`test_cosim.py`).
6. **Why enforce at the memory tile?** A compromised sender cannot bypass a check it does not perform (ADR-2).
7. **What stops software forging its source ID?** The NI stamps it in hardware; the untrusted port overwrites `src` (`tile_cpu.v`, `tile_ext.v`).
8. **Can the mesh deadlock?** Single-flit packets with XY routing and no resource cycles; 804-flit random all-to-all scoreboard delivered everything exactly once.
9. **What does attestation not cover?** Runtime memory, data-only attacks, physical attacks, side channels. It is boot/command-time measurement of code.
10. **How are nonces generated?** SHA3 counter DRBG with a constant seed in simulation. A real chip needs a TRNG. This is listed as not built.
11. **Walk me through a failure path.** Timeout (20,000 cycles), measurement mismatch, bad MAC each → REVOKE to the gate (fail closed); the tamper scenario shows mismatch.
12. **Biggest bug you hit?** Router synthesised at 38,090 LUT: `% 5` and variable-index muxes became dividers; rewrote as one-hot arbiter (2,222 LUT) and re-ran the scoreboard (ADR-7). Also a testbench race on `busy` (ADR-9).
13. **Why are your LUT numbers only estimates?** Yosys post-synthesis for 7-series, no place-and-route, so no Fmax or power. The site badges them that way.
14. **How would you take it to an FPGA?** Vivado P&R on an Arty A7, constrain a UART for the trace, run the four scenarios and compare against simulation (Roadmap phase 2).
15. **How would you scale it?** Multiple outstanding requests (the gate is one-at-a-time), per-tile golden tables, periodic re-attestation timer, virtual channels if packets become multi-flit.
16. **How is the website trustworthy?** It contains no typed results: data comes from `tools/make_trace.py`; Playwright asserts end states; the Verify page recomputes MAC and ML-DSA in your browser.
17. **What would you do differently?** Add formal properties (no access without a GRANT; GRANT only from the RoT) with SymbiYosys; move the verifier to Rust/Go with liboqs; add a TRNG model.

## Resume bullets (pick by target role)
**Hardware / ECE:**
- Designed and verified a 3×2 RISC-V network-on-chip SoC in Verilog with a hardware root of trust, SHA-3 attestation engine and per-source memory access gate; 804-flit random-traffic scoreboard and SHA-3 co-simulation against `hashlib` passing.
- Reduced two blocks by 2.8× (SHA-3 engine) and 17× (router) in post-synthesis LUTs by diagnosing barrel-shifter and divider inference with Yosys.
**Software / security:**
- Built a post-quantum attestation verifier (FastAPI, ML-DSA-65 signed manifests/tokens, ML-KEM-768 key wrapping, replay protection, revocation) with 16 automated tests including RTL↔Python co-simulation.
- Shipped an accessible interactive explorer (TypeScript, three.js) that replays real simulation traces and verifies SHA-3 and ML-DSA in the browser; 25 Playwright tests incl. axe WCAG AA in dark/light and phone layout.

## Things to be careful about
- Say "post-synthesis estimate", never "timing closure". Say "simulated", never "tested on silicon".
- Do not say the chip is post-quantum; say its proof is symmetric and the *verifier* uses PQ signatures.
- Be ready to open any file you mention. Run `make all` once on a clean machine before an interview.
