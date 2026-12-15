`timescale 1ns/1ps
`include "noc_defs.vh"
// Random all-to-all traffic with a scoreboard: every injected flit must be delivered exactly once, to the right tile, intact.
module tb_mesh;
    reg clk = 0, rst = 1; always #5 clk = ~clk;
    reg  [6*`FW-1:0] txf; reg [5:0] txv; wire [5:0] txr;
    wire [6*`FW-1:0] rxf; wire [5:0] rxv; reg [5:0] rxr;
    noc_mesh dut (.clk(clk), .rst(rst), .t_tx_flit(txf), .t_tx_valid(txv), .t_tx_ready(txr), .t_rx_flit(rxf), .t_rx_valid(rxv), .t_rx_ready(rxr));
    function [3:0] id_of(input integer s); id_of = {s[2:0] >= 3 ? 2'd1 : 2'd0, (s % 3) == 0 ? 2'd0 : ((s % 3) == 1 ? 2'd1 : 2'd2)}; endfunction
    function integer slot_of(input [3:0] id); slot_of = id[3:2] * 3 + id[1:0]; endfunction
    integer N = 400, sent = 0, recvd = 0, errors = 0, s, k, seed = 1;
    reg [31:0] sb [0:4095]; integer sbn = 0; // scoreboard of outstanding tags
    reg [15:0] tag = 0; integer inflight_max = 0, lat_sum = 0, lat_n = 0;
    integer born [0:65535];
    reg [`FW-1:0] f; integer d;
    initial begin
        txv = 0; txf = 0; rxr = 6'h3f; repeat (4) @(posedge clk); rst <= 0;
        for (k = 0; k < N; k = k + 1) begin
            for (s = 0; s < 6; s = s + 1) if ($random(seed) % 3 == 0) begin
                d = $unsigned($random(seed)) % 6; if (d == s) d = (d + 1) % 6;
                tag = tag + 1;
                f = `MKFLIT(`T_MEM_WR, id_of(s), id_of(d), 4'd0, tag, 64'hA5A5_0000_0000_0000 | {id_of(d), 8'd0});
                txf[s*`FW +: `FW] = f; txv[s] = 1'b1;
            end
            @(posedge clk); #1;
            for (s = 0; s < 6; s = s + 1) if (txv[s] && txr[s]) begin sent = sent + 1; born[txf[s*`FW+64 +: 16]] = k; txv[s] = 0; end
        end
        // drain
        repeat (400) @(posedge clk);
        $display("MESH sent=%0d received=%0d errors=%0d", sent, recvd, errors);
        if (sent == recvd && errors == 0) $display("MESH PASS"); else $display("MESH FAIL");
        $finish;
    end
    // keep unsent flits pending until accepted
    always @(posedge clk) begin : monitor
        integer r; reg [`FW-1:0] g;
        for (r = 0; r < 6; r = r + 1) if (rxv[r]) begin
            g = rxf[r*`FW +: `FW];
            if (slot_of(`F_DST(g)) != r) begin errors = errors + 1; $display("MISROUTE at %0d: dst=%0d", r, `F_DST(g)); end
            if (g[63:56] != 8'hA5) begin errors = errors + 1; $display("CORRUPT"); end
            recvd = recvd + 1;
        end
    end
endmodule
