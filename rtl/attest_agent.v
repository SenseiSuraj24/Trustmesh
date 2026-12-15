// attest_agent.v - per-tile attestation agent ("measurement engine + MAC").
// On a CHALLENGE (128-bit nonce) it hashes the whole instruction memory with SHA3-256 -> measurement M, then computes
//   tag = SHA3-256( key[256] || nonce[128] || id[32] || M[256] )     (SHA-3 is not length-extendable, so a prefix MAC is sound)
// and returns M (4 flits) and tag (4 flits) as EVIDENCE. The key is a per-device secret ("fuse"), loaded from KEYFILE in simulation.
`include "noc_defs.vh"
module attest_agent #(parameter [3:0] ID = 4'h1, parameter IMEM_WORDS = 512, parameter KEYFILE = "build/keys.hex") (
    input  wire clk, input wire rst,
    input  wire ch_valid, input wire [`FW-1:0] ch_flit,
    output wire [$clog2(IMEM_WORDS)-1:0] ib_addr, input wire [31:0] ib_data,
    output wire tx_valid, output wire [`FW-1:0] tx_flit, input wire tx_ready
);
    reg [255:0] keys [0:15]; reg [255:0] key;
    initial begin $readmemh(KEYFILE, keys); key = keys[ID]; end

    localparam A_IDLE = 4'd0, A_M_INIT = 4'd1, A_M_REQ = 4'd2, A_M_PUSH = 4'd3, A_M_FIN = 4'd4, A_M_WAIT = 4'd5,
               A_T_INIT = 4'd6, A_T_PUSH = 4'd7, A_T_FIN = 4'd8, A_T_WAIT = 4'd9, A_SEND = 4'd10;
    reg [3:0] st; reg [11:0] idx; reg [127:0] nonce; reg [255:0] meas, tag;

    reg sha_init, sha_wv, sha_fin; reg [31:0] sha_w; wire sha_busy, sha_done; wire [255:0] dig;
    sha3_256 u_sha (.clk(clk), .rst(rst), .init(sha_init), .word_valid(sha_wv), .word(sha_w), .finish(sha_fin),
                    .busy(sha_busy), .done(sha_done), .digest(dig));

    assign ib_addr = idx[$clog2(IMEM_WORDS)-1:0];
    function [31:0] tword(input [11:0] i);
        if (i < 8)       tword = key[32*i +: 32];
        else if (i < 12) tword = nonce[32*(i-8) +: 32];
        else if (i == 12) tword = {28'd0, ID};
        else             tword = meas[32*(i-13) +: 32];
    endfunction

    always @* begin
        sha_init = 1'b0; sha_wv = 1'b0; sha_fin = 1'b0; sha_w = 32'd0;
        case (st)
            A_M_INIT: sha_init = 1'b1;
            A_M_PUSH: begin sha_wv = !sha_busy; sha_w = ib_data; end
            A_M_FIN:  sha_fin = !sha_busy;
            A_T_INIT: sha_init = 1'b1;
            A_T_PUSH: begin sha_wv = !sha_busy; sha_w = tword(idx); end
            A_T_FIN:  sha_fin = !sha_busy;
            default: ;
        endcase
    end

    assign tx_valid = (st == A_SEND);
    assign tx_flit  = `MKFLIT(`T_EVID, ID, `ID_ROT, idx[3:0], 16'd0, (idx < 4) ? meas[64*idx[1:0] +: 64] : tag[64*(idx[2:0]-3'd4) +: 64]);

    always @(posedge clk) begin
        if (rst) begin st <= A_IDLE; idx <= 0; nonce <= 0; meas <= 0; tag <= 0; end
        else case (st)
            A_IDLE: if (ch_valid && `F_TYPE(ch_flit) == `T_CHAL) begin
                if (`F_SEQ(ch_flit) == 4'd0) nonce[63:0] <= `F_DATA(ch_flit);
                else begin nonce[127:64] <= `F_DATA(ch_flit); st <= A_M_INIT;
`ifdef TRACE
                    $display("@T {\"t\":%0d,\"k\":\"agent\",\"tile\":%0d,\"ph\":\"measure_start\"}", $time/10, ID);
`endif
                end
            end
            A_M_INIT: begin idx <= 0; st <= A_M_REQ; end
            A_M_REQ:  st <= A_M_PUSH;
            A_M_PUSH: if (!sha_busy) begin
                if (idx == IMEM_WORDS - 1) begin st <= A_M_FIN; end else begin idx <= idx + 1; st <= A_M_REQ; end
            end
            A_M_FIN:  if (!sha_busy) st <= A_M_WAIT;
            A_M_WAIT: if (sha_done) begin meas <= dig; st <= A_T_INIT;
`ifdef TRACE
                $display("@T {\"t\":%0d,\"k\":\"agent\",\"tile\":%0d,\"ph\":\"measure_done\",\"m\":\"%h\"}", $time/10, ID, dig);
`endif
            end
            A_T_INIT: begin idx <= 0; st <= A_T_PUSH; end
            A_T_PUSH: if (!sha_busy) begin if (idx == 20) st <= A_T_FIN; else idx <= idx + 1; end
            A_T_FIN:  if (!sha_busy) st <= A_T_WAIT;
            A_T_WAIT: if (sha_done) begin tag <= dig; idx <= 0; st <= A_SEND;
`ifdef TRACE
                $display("@T {\"t\":%0d,\"k\":\"agent\",\"tile\":%0d,\"ph\":\"tag_done\",\"tag\":\"%h\"}", $time/10, ID, dig);
`endif
            end
            A_SEND: if (tx_ready) begin if (idx == 7) st <= A_IDLE; else idx <= idx + 1; end
            default: st <= A_IDLE;
        endcase
    end
endmodule
