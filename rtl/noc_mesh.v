// noc_mesh.v - 3x2 mesh of routers. Tile i attaches to router i's local port (tile ids are {y,x}; ids 3 and 7 do not exist).
// Packets that XY-route off the mesh edge are dropped (out_ready tied high) so a bad destination cannot block a link.
`include "noc_defs.vh"
module noc_mesh (
    input  wire clk, input wire rst,
    input  wire [6*`FW-1:0] t_tx_flit, input wire [5:0] t_tx_valid, output wire [5:0] t_tx_ready,   // tile -> mesh, index = tile slot
    output wire [6*`FW-1:0] t_rx_flit, output wire [5:0] t_rx_valid, input  wire [5:0] t_rx_ready    // mesh -> tile
);
    // slot s = y*3+x ; node id = {y,x}
    wire [5*`FW-1:0] rin  [0:5]; wire [4:0] rinv [0:5]; wire [4:0] rinr [0:5];
    wire [5*`FW-1:0] rout [0:5]; wire [4:0] routv [0:5]; wire [4:0] routr [0:5];
    genvar s;
    generate for (s = 0; s < 6; s = s + 1) begin : R
        localparam X = s % 3, Y = s / 3;
        noc_router #(.X(X), .Y(Y)) r (.clk(clk), .rst(rst), .in_flit(rin[s]), .in_valid(rinv[s]), .in_ready(rinr[s]),
                                       .out_flit(rout[s]), .out_valid(routv[s]), .out_ready(routr[s]));
        // local port <-> tile
        assign rin[s][0*`FW +: `FW] = t_tx_flit[s*`FW +: `FW];
        assign rinv[s][0] = t_tx_valid[s];
        assign t_tx_ready[s] = rinr[s][0];
        assign t_rx_flit[s*`FW +: `FW] = rout[s][0*`FW +: `FW];
        assign t_rx_valid[s] = routv[s][0];
        assign routr[s][0] = t_rx_ready[s];
        // north (port 1) / south (port 3) neighbours
        if (Y > 0) begin
            assign rin[s][1*`FW +: `FW] = rout[s-3][3*`FW +: `FW];  assign rinv[s][1] = routv[s-3][3];  assign routr[s-3][3] = rinr[s][1];
        end else begin
            assign rin[s][1*`FW +: `FW] = {`FW{1'b0}};              assign rinv[s][1] = 1'b0;           
        end
        if (Y < 1) begin
            assign rin[s][3*`FW +: `FW] = rout[s+3][1*`FW +: `FW];  assign rinv[s][3] = routv[s+3][1];  assign routr[s+3][1] = rinr[s][3];
        end else begin
            assign rin[s][3*`FW +: `FW] = {`FW{1'b0}};              assign rinv[s][3] = 1'b0;
        end
        // east (port 2) / west (port 4) neighbours
        if (X < 2) begin
            assign rin[s][2*`FW +: `FW] = rout[s+1][4*`FW +: `FW];  assign rinv[s][2] = routv[s+1][4];  assign routr[s+1][4] = rinr[s][2];
        end else begin
            assign rin[s][2*`FW +: `FW] = {`FW{1'b0}};              assign rinv[s][2] = 1'b0;
        end
        if (X > 0) begin
            assign rin[s][4*`FW +: `FW] = rout[s-1][2*`FW +: `FW];  assign rinv[s][4] = routv[s-1][2];  assign routr[s-1][2] = rinr[s][4];
        end else begin
            assign rin[s][4*`FW +: `FW] = {`FW{1'b0}};              assign rinv[s][4] = 1'b0;
        end
        // edge outputs with no neighbour: discard
        if (Y == 0) assign routr[s][1] = 1'b1;
        if (Y == 1) assign routr[s][3] = 1'b1;
        if (X == 2) assign routr[s][2] = 1'b1;
        if (X == 0) assign routr[s][4] = 1'b1;
    end endgenerate

`ifdef TRACE
    // Packet-level trace: every flit that leaves a router output port (port 0 = delivered to the tile) and every injection.
    integer r, o;
    always @(posedge clk) if (!rst) begin
        for (r = 0; r < 6; r = r + 1) begin
            if (t_tx_valid[r] && t_tx_ready[r])
                $display("@T {\"t\":%0d,\"k\":\"inject\",\"r\":%0d,\"ty\":%0d,\"src\":%0d,\"dst\":%0d,\"seq\":%0d,\"aux\":%0d,\"data\":\"%h\"}", $time/10, r,
                    t_tx_flit[r*`FW+92 +: 4], t_tx_flit[r*`FW+88 +: 4], t_tx_flit[r*`FW+84 +: 4], t_tx_flit[r*`FW+80 +: 4], t_tx_flit[r*`FW+64 +: 16], t_tx_flit[r*`FW +: 64]);
            for (o = 0; o < 5; o = o + 1)
                if (routv[r][o] && routr[r][o])
                    $display("@T {\"t\":%0d,\"k\":\"hop\",\"r\":%0d,\"o\":%0d,\"ty\":%0d,\"src\":%0d,\"dst\":%0d,\"seq\":%0d,\"aux\":%0d,\"data\":\"%h\"}", $time/10, r, o,
                        rout[r][o*`FW+92 +: 4], rout[r][o*`FW+88 +: 4], rout[r][o*`FW+84 +: 4], rout[r][o*`FW+80 +: 4], rout[r][o*`FW+64 +: 16], rout[r][o*`FW +: 64]);
        end
    end
`endif
endmodule
