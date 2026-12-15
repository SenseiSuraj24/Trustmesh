# Threat model

**Assets:** confidentiality and integrity of shared memory; correctness of the permission table; integrity of the attestation key and golden values.
**Trust anchor:** the root-of-trust tile (pure hardware FSM + SHA3 engine + fuse ROM, modelled as ROM in simulation) and the memory gate.
**Attacker (in scope):** software on any CPU tile (including modified firmware), and any device on the untrusted port that can inject arbitrary packets.

| # | Threat | Defence | Evidence | Residual risk |
|---|---|---|---|---|
| T1 | Firmware modified (anywhere in IMEM, executed or not) | Measurement covers all 2 KB; must equal the golden value | `tamper` scenario; `test_single_bit_flip_in_dormant_memory…` | Data-only attacks and runtime memory corruption are not measured (no runtime attestation) |
| T2 | Replay of old evidence | MAC binds a single-use 128-bit nonce; verifier pops nonce on first use | `test_replay_is_rejected`; per-attestation replay check in traces | On-chip RoT nonces come from a counter DRBG with a constant seed in this prototype; a real chip needs a TRNG |
| T3 | Forged GRANT/REVOKE | Gate accepts control packets only from the RoT's source ID; the untrusted port overwrites `src` with its own ID | `forged` scenario; `ctl_drop` event | Assumes physical links cannot be spoofed (no physical-attack model) |
| T4 | Software impersonates another tile | Source ID is stamped by the NI hardware, not software-visible | NI in `tile_cpu.v` | Assumes the NI and mesh are correct (no formal proof) |
| T5 | Missing / wrong / late evidence | Fail closed: timeout or mismatch ⇒ REVOKE, never GRANT | RoT FSM paths | Availability: an attacker who can drop packets can deny service |
| T6 | Stolen or substituted device key | Per-device key; MAC verified by RoT and verifier; manifest signed with ML-DSA | `test_wrong_device_key_is_bad_mac` | Demo keys derive from a public seed. Real provisioning must generate keys in a secure environment |
| T7 | Forged token or manifest | ML-DSA-65 signatures, expiry, key id | `test_token_forgery_and_expiry`, `test_manifest_tamper_and_expiry`; verified again in the browser | Python PQ libraries are not constant-time or hardened |
| T8 | Harvest-now-decrypt-later / future quantum adversary | Chip proof is symmetric (SHA-3, 256-bit); public-key parts use FIPS 203/204 | design | ML-KEM/ML-DSA not in hardware |

**Out of scope:** physical attacks, fault injection, side channels, supply-chain compromise of the RTL or toolchain, denial of service, multi-requester
admission (the gate serves one request at a time), and any claim of certification.
