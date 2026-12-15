// noc_defs.vh - TrustMesh flit format (96 bits, one flit = one packet; no wormhole state, so XY routing is deadlock-free)
//  [95:92] type  [91:88] src  [87:84] dst  [83:80] seq  [79:64] aux  [63:0] data
// Node IDs are coordinate-encoded: id = {y[1:0], x[1:0]} on the 3x2 mesh.
`ifndef NOC_DEFS_VH
`define NOC_DEFS_VH
`define FW 96
`define T_NOP    4'd0
`define T_MEM_RD 4'd1   // aux = word address,  data unused
`define T_MEM_WR 4'd2   // aux = word address,  data[31:0] = value
`define T_MEM_RS 4'd3   // response: aux[0] = refused, data[31:0] = read value
`define T_CHAL   4'd4   // attestation challenge, seq 0/1 = nonce[63:0] / nonce[127:64]
`define T_EVID   4'd5   // attestation evidence,  seq 0..3 = measurement words, seq 4..7 = MAC tag words
`define T_GRANT  4'd6   // aux[3:0] = tile to authorize at the memory gate (control plane, RoT only)
`define T_REVOKE 4'd7   // aux[3:0] = tile to de-authorize
`define ID_ROT 4'h0
`define ID_CPUA 4'h1
`define ID_MEM 4'h2
`define ID_CPUB 4'h4
`define ID_SPARE 4'h5
`define ID_EXT 4'h6
`define F_TYPE(f) f[95:92]
`define F_SRC(f)  f[91:88]
`define F_DST(f)  f[87:84]
`define F_SEQ(f)  f[83:80]
`define F_AUX(f)  f[79:64]
`define F_DATA(f) f[63:0]
`define MKFLIT(t,s,d,q,a,v) {t, s, d, q, a, v}
`endif
