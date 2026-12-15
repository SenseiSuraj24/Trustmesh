// noc_router.v - 5-port (L,N,E,S,W) input-buffered router, dimension-ordered XY routing, round-robin output arbitration.
// Port order: 0 local, 1 north (y-1), 2 east (x+1), 3 south (y+1), 4 west (x-1).
`include "noc_defs.vh"
module noc_router #(parameter X = 0, parameter Y = 0) (
    input  wire clk, input wire rst,
    input  wire [5*`FW-1:0] in_flit,  input wire [4:0] in_valid,  output wire [4:0] in_ready,
    output reg  [5*`FW-1:0] out_flit, output reg [4:0] out_valid, input  wire [4:0] out_ready
);
    wire [4:0] hv, full;
    wire [`FW-1:0] hf [0:4];
    reg  [4:0] pop;
    genvar g;
    generate for (g = 0; g < 5; g = g + 1) begin : IN
        fifo2 #(.W(`FW)) q (.clk(clk), .rst(rst), .push(in_valid[g]), .din(in_flit[g*`FW +: `FW]), .full(full[g]),
                            .valid(hv[g]), .head(hf[g]), .pop(pop[g]));
        assign in_ready[g] = ~full[g];
    end endgenerate

    // XY route computation: x first, then y
    reg [4:0] want [0:4];
    integer p, o, k;
    reg [1:0] dx, dy;
    always @* begin
        for (p = 0; p < 5; p = p + 1) begin
            dx = hf[p][85:84]; dy = hf[p][87:86];     // dst = {y[1:0], x[1:0]}
            if      (dx > X) want[p] = 5'b00100;       // east
            else if (dx < X) want[p] = 5'b10000;       // west
            else if (dy > Y) want[p] = 5'b01000;       // south
            else if (dy < Y) want[p] = 5'b00010;       // north
            else             want[p] = 5'b00001;       // local
        end
    end

    // Round-robin arbitration with one-hot grants and an AND-OR output mux (no dividers, no variable-index muxes on the 96-bit datapath).
    function [4:0] arb(input [4:0] req, input [2:0] ptr);
        reg [9:0] r2, g2; reg f; integer i;
        begin
            r2 = {req, req}; g2 = 10'd0; f = 1'b0;
            for (i = 0; i < 5; i = i + 1) if (!f && r2[ptr + i]) begin f = 1'b1; g2[ptr + i] = 1'b1; end
            arb = g2[4:0] | g2[9:5];
        end
    endfunction

    reg [2:0] rr [0:4];
    reg [4:0] sel [0:4];          // sel[o] = one-hot input granted to output o
    reg [4:0] req;
    always @* begin
        pop = 5'b0;
        for (o = 0; o < 5; o = o + 1) begin
            for (p = 0; p < 5; p = p + 1) req[p] = hv[p] & want[p][o];
            sel[o] = arb(req, rr[o]);
            out_valid[o] = |sel[o];
            out_flit[o*`FW +: `FW] = {`FW{1'b0}};
            for (p = 0; p < 5; p = p + 1) begin
                if (sel[o][p]) out_flit[o*`FW +: `FW] = out_flit[o*`FW +: `FW] | hf[p];
                if (sel[o][p] && out_ready[o]) pop[p] = 1'b1;
            end
        end
    end
    always @(posedge clk) begin
        if (rst) for (o = 0; o < 5; o = o + 1) rr[o] <= 3'd0;
        else for (o = 0; o < 5; o = o + 1)
            if (out_valid[o] && out_ready[o])
                rr[o] <= sel[o][0] ? 3'd1 : sel[o][1] ? 3'd2 : sel[o][2] ? 3'd3 : sel[o][3] ? 3'd4 : 3'd0;
    end
endmodule
