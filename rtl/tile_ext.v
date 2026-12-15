// tile_ext.v - untrusted external port. A testbench injects arbitrary flits (including ones that CLAIM to come from the root of trust).
// Ingress sanitisation: the port's NI overwrites the source field with this port's own ID, as a physical link would.
`include "noc_defs.vh"
module tile_ext #(parameter [3:0] ID = 4'h6) (
    input  wire clk, input wire rst,
    input  wire rx_valid, input wire [`FW-1:0] rx_flit, output wire rx_ready,
    output wire tx_valid, output wire [`FW-1:0] tx_flit, input wire tx_ready,
    input  wire inj_valid, input wire [`FW-1:0] inj_flit, output wire inj_ready
);
    reg txv; reg [`FW-1:0] txf;
    assign inj_ready = !txv || tx_ready;
    assign tx_valid = txv; assign tx_flit = txf; assign rx_ready = 1'b1;
    always @(posedge clk) begin
        if (rst) txv <= 1'b0;
        else begin
            if (txv && tx_ready) txv <= 1'b0;
            if (inj_valid && inj_ready) begin
                txv <= 1'b1; txf <= {inj_flit[95:92], ID, inj_flit[87:0]};
`ifdef TRACE
                $display("@T {\"t\":%0d,\"k\":\"ext_inject\",\"claimed_src\":%0d,\"stamped_src\":%0d,\"ty\":%0d,\"dst\":%0d}", $time/10, inj_flit[91:88], ID, inj_flit[95:92], inj_flit[87:84]);
`endif
            end
        end
    end
endmodule
