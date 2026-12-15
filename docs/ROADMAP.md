# Roadmap: from prototype to the strongest version

| Phase | Goal | Done when |
|---|---|---|
| 1 (done) | Verified simulation, verifier, explorer | `make all` green; site deployed |
| 2 | FPGA bring-up | Vivado P&R on Arty A7-100T reports Fmax/power/BRAM; UART capture from the board matches the simulation trace; site gets a "board" badge only after this |
| 3 | Formal properties | SymbiYosys proves: no memory access without GRANT; GRANT only from RoT source; no flit lost or duplicated in the router |
| 4 | Hardware hardening | TRNG model + re-attestation timer; multiple outstanding gate requests; attest every tile |
| 5 | Verifier in Rust or Go | liboqs-backed ML-DSA/ML-KEM, constant-time paths, container image, load test, OpenTelemetry |
| 6 | PQ in silicon | NTT accelerator and ML-DSA verify datapath with a cycle-accurate comparison to liboqs |
| 7 | Product polish | Verified-trace upload (drop your own VCD/JSON), shareable scenario links, recorded 90-second walkthrough |
