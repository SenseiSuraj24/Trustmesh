// soc_top.v - TrustMesh SoC: 3x2 mesh, slots {0:RoT(0,0) 1:CPU A(1,0) 2:Memory(2,0) 3:CPU B(0,1) 4:Spare(1,1) 5:Untrusted port(2,1)}.
`include "noc_defs.vh"
module soc_top #(parameter FW_A = "build/fw_a.hex", parameter FW_B = "build/fw_b.hex", parameter IMEM_WORDS = 512) (
    input  wire clk, input wire rst,
    input  wire cmd_valid, input wire [1:0] cmd_op, input wire [3:0] cmd_tgt,
    input  wire inj_valid, input wire [`FW-1:0] inj_flit, output wire inj_ready
);
    wire [6*`FW-1:0] txf, rxf; wire [5:0] txv, txr, rxv, rxr;
    noc_mesh u_mesh (.clk(clk), .rst(rst), .t_tx_flit(txf), .t_tx_valid(txv), .t_tx_ready(txr), .t_rx_flit(rxf), .t_rx_valid(rxv), .t_rx_ready(rxr));
    tile_rot  #(.ID(`ID_ROT), .MEMID(`ID_MEM)) u_rot (.clk(clk), .rst(rst), .rx_valid(rxv[0]), .rx_flit(rxf[0*`FW +: `FW]), .rx_ready(rxr[0]),
        .tx_valid(txv[0]), .tx_flit(txf[0*`FW +: `FW]), .tx_ready(txr[0]), .cmd_valid(cmd_valid), .cmd_op(cmd_op), .cmd_tgt(cmd_tgt));
    tile_cpu  #(.ID(`ID_CPUA), .FWFILE(FW_A), .IMEM_WORDS(IMEM_WORDS)) u_cpu_a (.clk(clk), .rst(rst), .rx_valid(rxv[1]), .rx_flit(rxf[1*`FW +: `FW]), .rx_ready(rxr[1]),
        .tx_valid(txv[1]), .tx_flit(txf[1*`FW +: `FW]), .tx_ready(txr[1]));
    tile_mem  #(.ID(`ID_MEM), .ROT(`ID_ROT)) u_mem (.clk(clk), .rst(rst), .rx_valid(rxv[2]), .rx_flit(rxf[2*`FW +: `FW]), .rx_ready(rxr[2]),
        .tx_valid(txv[2]), .tx_flit(txf[2*`FW +: `FW]), .tx_ready(txr[2]));
    tile_cpu  #(.ID(`ID_CPUB), .FWFILE(FW_B), .IMEM_WORDS(IMEM_WORDS)) u_cpu_b (.clk(clk), .rst(rst), .rx_valid(rxv[3]), .rx_flit(rxf[3*`FW +: `FW]), .rx_ready(rxr[3]),
        .tx_valid(txv[3]), .tx_flit(txf[3*`FW +: `FW]), .tx_ready(txr[3]));
    // slot 4: spare tile, router only (sinks anything sent to it)
    assign rxr[4] = 1'b1; assign txv[4] = 1'b0; assign txf[4*`FW +: `FW] = {`FW{1'b0}};
    tile_ext  #(.ID(`ID_EXT)) u_ext (.clk(clk), .rst(rst), .rx_valid(rxv[5]), .rx_flit(rxf[5*`FW +: `FW]), .rx_ready(rxr[5]),
        .tx_valid(txv[5]), .tx_flit(txf[5*`FW +: `FW]), .tx_ready(txr[5]), .inj_valid(inj_valid), .inj_flit(inj_flit), .inj_ready(inj_ready));
endmodule
