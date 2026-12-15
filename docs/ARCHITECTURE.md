# Architecture

## Topology
3×2 mesh, node id = `{y[1:0], x[1:0]}`.

| Node | id | (x,y) | Role |
|---|---:|---|---|
| Root of trust | 0 | (0,0) | challenge, verify, GRANT / REVOKE |
| CPU A | 1 | (1,0) | RV32I, enrolled, attestation agent |
| Shared memory | 2 | (2,0) | 256×32-bit RAM behind the access gate |
| CPU B | 4 | (0,1) | RV32I, not enrolled |
| Spare | 5 | (1,1) | router only |
| Untrusted port | 6 | (2,1) | injection point, stamps its own source ID |

## Packet (one 96-bit flit; one flit = one packet)
`[95:92] type | [91:88] src | [87:84] dst | [83:80] seq | [79:64] aux | [63:0] data`

Types: 1 MEM_RD, 2 MEM_WR, 3 MEM_RESP, 4 CHALLENGE (2 packets), 5 EVIDENCE (8 packets), 6 GRANT, 7 REVOKE.
Single-flit packets mean no wormhole state, so XY routing is deadlock-free by construction. Packets routed off the mesh edge are discarded so a bad
destination cannot block a link.

## Router
5 ports (local, N, E, S, W), a 2-entry input FIFO per port, XY route computation, one-hot round-robin arbitration per output, AND-OR output mux.
Forwarding takes one cycle per hop when uncontended (measured: 5-cycle round trip over 1 hop, 9 over 3).

## Attestation
```
M   = SHA3-256( IMEM[0 .. 2047] )                                   all 512 words, little-endian
tag = SHA3-256( key[32] || nonce[16] || id[4, LE] || M[32] )         prefix MAC (SHA-3 has no length-extension weakness)
```
- Agent (`attest_agent.v`): on CHALLENGE → hash IMEM (about 1,400 cycles) → MAC (about 50) → 8 EVIDENCE packets.
- Root of trust (`tile_rot.v`): nonce = SHA3-256(seed ‖ counter ‖ tile)[127:0] → CHALLENGE → collect 8 EVIDENCE (20,000-cycle timeout) →
  compare M with golden, recompute tag → GRANT or REVOKE to the gate. After boot: `attest(tile)` and `revoke(tile)` commands.
- Gate (`tile_mem.v`): `auth[src]` per source ID; MEM_RD/WR from an unauthorised source gets a refusal response; GRANT/REVOKE honoured only if `src == RoT`.

## CPU tile
RV32I multi-cycle (`rv32i_core.v`), Harvard (instructions only from IMEM). Map: `0x0000_0000` DMEM (64 words) · `0x1000_0000` UART_TX,
`+4` cycle counter, `+8` tile id, `+C` last-error · `0x2000_0000` shared memory over the NoC. The NI stamps the tile's own ID into every packet.

## Software side
`reference.py` (golden model of the datapath) · `manifest.py` (ML-DSA-65 signed reference values) · `appraise.py` (single-use nonces, MAC check,
manifest compare, revocation, signed token) · `pqc.py` (ML-DSA-65, ML-KEM-768 KEM-DEM key wrap) · `api.py` (FastAPI).

## Trace pipeline
RTL `$display` monitors print one JSON line per injection, per router-output transfer, per gate decision, per RoT/agent phase and per UART byte.
`tools/make_trace.py` parses them, reconstructs each packet's path, cross-checks against the Python model, appraises with the verifier,
and writes `web/public/data/<scenario>.json`. The website contains no hand-typed results.
