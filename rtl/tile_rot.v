// tile_rot.v - hardware root of trust / attestation verifier.
// For every enrolled tile it: draws a fresh 128-bit nonce, sends a CHALLENGE, collects 8 EVIDENCE flits, checks the measurement against
// the golden value and recomputes the MAC with the tile's key. Pass -> GRANT to the memory gate. Fail or timeout -> REVOKE (fail closed).
// After boot it serves commands: attest(tile) or revoke(tile). Nonce = SHA3-256(seed || counter || tile)[127:0] (simulation DRBG; a real
// chip would seed this from a TRNG, which this prototype does not have).
`include "noc_defs.vh"
module tile_rot #(parameter [3:0] ID = 4'h0, parameter [3:0] MEMID = 4'h2, parameter KEYFILE = "build/keys.hex", parameter GOLDFILE = "build/golden.hex",
                  parameter TIMEOUT = 20000) (
    input  wire clk, input wire rst,
    input  wire rx_valid, input wire [`FW-1:0] rx_flit, output wire rx_ready,
    output wire tx_valid, output wire [`FW-1:0] tx_flit, input wire tx_ready,
    input  wire cmd_valid, input wire [1:0] cmd_op, input wire [3:0] cmd_tgt     // op 0 = (re)attest, 1 = revoke
);
    reg [255:0] keys [0:15]; reg [255:0] gold [0:15]; reg [15:0] enroll; reg [63:0] seed;
    initial begin
        $readmemh(KEYFILE, keys); $readmemh(GOLDFILE, gold);
        enroll = 16'h0002; seed = 64'h5eed_0000_c0ff_ee01;
`ifndef SYNTHESIS
        if (!$value$plusargs("enroll=%h", enroll)) enroll = 16'h0002;
        if (!$value$plusargs("seed=%h", seed)) seed = 64'h5eed_0000_c0ff_ee01;
`endif
    end
    localparam R_NEXT = 4'd0, R_N_INIT = 4'd1, R_N_PUSH = 4'd2, R_N_FIN = 4'd3, R_N_WAIT = 4'd4, R_CHAL = 4'd5, R_WAIT = 4'd6,
               R_V_INIT = 4'd7, R_V_PUSH = 4'd8, R_V_FIN = 4'd9, R_V_WAIT = 4'd10, R_DECIDE = 4'd11, R_CTL = 4'd12, R_MON = 4'd13;
    reg [3:0] st, after_ctl; reg [4:0] tgt; reg scan; reg [11:0] idx; reg [31:0] ctr; reg [127:0] nonce; reg [255:0] meas, tag;
    reg [7:0] got; reg [31:0] tmo; reg [255:0] etag; reg [1:0] why; reg pass; reg txv; reg [`FW-1:0] txf;

    reg sha_init, sha_wv, sha_fin; reg [31:0] sha_w; wire sha_busy, sha_done; wire [255:0] dig;
    sha3_256 u_sha (.clk(clk), .rst(rst), .init(sha_init), .word_valid(sha_wv), .word(sha_w), .finish(sha_fin), .busy(sha_busy), .done(sha_done), .digest(dig));

    function [31:0] nword(input [11:0] i);
        case (i) 0: nword = seed[31:0]; 1: nword = seed[63:32]; 2: nword = ctr; default: nword = {28'd0, tgt[3:0]}; endcase
    endfunction
    function [31:0] vword(input [11:0] i);
        if (i < 8)        vword = keys[tgt[3:0]][32*i +: 32];
        else if (i < 12)  vword = nonce[32*(i-8) +: 32];
        else if (i == 12) vword = {28'd0, tgt[3:0]};
        else              vword = meas[32*(i-13) +: 32];
    endfunction
    always @* begin
        sha_init = 1'b0; sha_wv = 1'b0; sha_fin = 1'b0; sha_w = 32'd0;
        case (st)
            R_N_INIT, R_V_INIT: sha_init = 1'b1;
            R_N_PUSH: begin sha_wv = !sha_busy; sha_w = nword(idx); end
            R_V_PUSH: begin sha_wv = !sha_busy; sha_w = vword(idx); end
            R_N_FIN, R_V_FIN: sha_fin = !sha_busy;
            default: ;
        endcase
    end
    assign tx_valid = txv; assign tx_flit = txf; assign rx_ready = 1'b1;
    wire [3:0] rseq = rx_flit[83:80];
    wire evid_ok = rx_valid && `F_TYPE(rx_flit) == `T_EVID && `F_SRC(rx_flit) == tgt[3:0];

    task automatic send(input [`FW-1:0] f); begin txv <= 1'b1; txf <= f; end endtask

    always @(posedge clk) begin
        if (rst) begin st <= R_NEXT; tgt <= 5'd0; scan <= 1'b1; idx <= 0; ctr <= 0; txv <= 1'b0; got <= 0; tmo <= 0; nonce <= 0; meas <= 0; tag <= 0; end
        else begin
            if (txv && tx_ready) txv <= 1'b0;
            case (st)
                R_NEXT: begin   // find the next enrolled tile (scan mode) or finish boot
                    if (tgt > 5'd15) begin st <= R_MON; scan <= 1'b0; end
                    else if (enroll[tgt[3:0]]) st <= R_N_INIT;
                    else tgt <= tgt + 5'd1;
                end
                R_N_INIT: begin idx <= 0; st <= R_N_PUSH; end
                R_N_PUSH: if (!sha_busy) begin if (idx == 3) st <= R_N_FIN; else idx <= idx + 1; end
                R_N_FIN:  if (!sha_busy) st <= R_N_WAIT;
                R_N_WAIT: if (sha_done) begin nonce <= dig[127:0]; ctr <= ctr + 1; idx <= 0; st <= R_CHAL; end
                R_CHAL: if (!txv || tx_ready) begin
                    send(`MKFLIT(`T_CHAL, ID, tgt[3:0], idx[3:0], 16'd0, idx[0] ? nonce[127:64] : nonce[63:0]));
                    if (idx == 1) begin st <= R_WAIT; got <= 8'd0; tmo <= 32'd0;
`ifdef TRACE
                        $display("@T {\"t\":%0d,\"k\":\"rot\",\"ph\":\"challenge\",\"tgt\":%0d,\"nonce\":\"%h\"}", $time/10, tgt[3:0], nonce);
`endif
                    end else idx <= idx + 1;
                end
                R_WAIT: begin
                    tmo <= tmo + 1;
                    if (evid_ok) begin
                        if (rseq < 4'd4) meas[64*rseq[1:0] +: 64] <= `F_DATA(rx_flit);
                        else tag[64*(rseq-4'd4) +: 64] <= `F_DATA(rx_flit);
                        got[rseq[2:0]] <= 1'b1;
                    end
                    if (got == 8'hFF) begin st <= R_V_INIT;
`ifdef TRACE
                        $display("@T {\"t\":%0d,\"k\":\"rot\",\"ph\":\"evidence\",\"tgt\":%0d,\"m\":\"%h\",\"tag\":\"%h\"}", $time/10, tgt[3:0], meas, tag);
`endif
                    end else if (tmo >= TIMEOUT) begin pass <= 1'b0; why <= 2'd3; st <= R_DECIDE;
                    end
                end
                R_V_INIT: begin idx <= 0; st <= R_V_PUSH; end
                R_V_PUSH: if (!sha_busy) begin if (idx == 20) st <= R_V_FIN; else idx <= idx + 1; end
                R_V_FIN:  if (!sha_busy) st <= R_V_WAIT;
                R_V_WAIT: if (sha_done) begin
                    etag <= dig;
                    pass <= (meas == gold[tgt[3:0]]) && (dig == tag);
                    why  <= (meas != gold[tgt[3:0]]) ? 2'd1 : ((dig != tag) ? 2'd2 : 2'd0);   // 1 measurement mismatch, 2 bad MAC, 3 timeout
                    st <= R_DECIDE;
                end
                R_DECIDE: begin
                    if (!txv || tx_ready) begin
                        send(`MKFLIT(pass ? `T_GRANT : `T_REVOKE, ID, MEMID, 4'd0, {12'd0, tgt[3:0]}, 64'd0));
`ifdef TRACE
                        $display("@T {\"t\":%0d,\"k\":\"rot\",\"ph\":\"%0s\",\"tgt\":%0d,\"why\":%0d,\"expected_tag\":\"%h\"}", $time/10, pass ? "pass" : "fail", tgt[3:0], why, etag);
`endif
                        if (scan) begin tgt <= tgt + 5'd1; st <= R_NEXT; end else st <= R_MON;
                    end
                end
                R_MON: if (cmd_valid && (!txv || tx_ready)) begin
                    if (cmd_op == 2'd0) begin tgt <= {1'b0, cmd_tgt}; st <= R_N_INIT; scan <= 1'b0; end
                    else begin
                        send(`MKFLIT(`T_REVOKE, ID, MEMID, 4'd0, {12'd0, cmd_tgt}, 64'd0));
`ifdef TRACE
                        $display("@T {\"t\":%0d,\"k\":\"rot\",\"ph\":\"revoke_cmd\",\"tgt\":%0d}", $time/10, cmd_tgt);
`endif
                    end
                end
                default: st <= R_NEXT;
            endcase
        end
    end
endmodule
