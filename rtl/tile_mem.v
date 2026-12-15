// tile_mem.v - shared memory tile with a hardware access gate (policy enforcement point).
// Data plane: MEM_RD / MEM_WR are served only if auth[src] is set, otherwise answered with a refusal. The source ID is the one the
// sender's NI stamped, so it cannot be chosen by software. Control plane: GRANT / REVOKE are honoured only from the root of trust.
`include "noc_defs.vh"
module tile_mem #(parameter [3:0] ID = 4'h2, parameter [3:0] ROT = 4'h0) (
    input  wire clk, input wire rst,
    input  wire rx_valid, input wire [`FW-1:0] rx_flit, output wire rx_ready,
    output wire tx_valid, output wire [`FW-1:0] tx_flit, input wire tx_ready
);
    reg [31:0] ram [0:255]; reg [15:0] auth; reg txv; reg [`FW-1:0] txf;
    integer i; initial for (i = 0; i < 256; i = i + 1) ram[i] = 32'd0;
    assign tx_valid = txv; assign tx_flit = txf;
    assign rx_ready = !txv || tx_ready;
    wire [3:0] ty = `F_TYPE(rx_flit), src = `F_SRC(rx_flit); wire [7:0] ad = rx_flit[71:64];
    wire ok = auth[src];
    always @(posedge clk) begin
        if (rst) begin auth <= 16'd0; txv <= 1'b0; end
        else begin
            if (txv && tx_ready) txv <= 1'b0;
            if (rx_valid && rx_ready) begin
                case (ty)
                    `T_MEM_RD, `T_MEM_WR: begin
                        if (ok && ty == `T_MEM_WR) ram[ad] <= rx_flit[31:0];
                        txv <= 1'b1;
                        txf <= `MKFLIT(`T_MEM_RS, ID, src, 4'd0, {15'd0, !ok}, {32'd0, (ok && ty == `T_MEM_RD) ? ram[ad] : 32'd0});
`ifdef TRACE
                        $display("@T {\"t\":%0d,\"k\":\"gate\",\"tile\":%0d,\"src\":%0d,\"op\":\"%0s\",\"addr\":%0d,\"ok\":%0d,\"data\":\"%h\"}", $time/10, ID, src,
                                 ty == `T_MEM_WR ? "wr" : "rd", ad, ok, rx_flit[31:0]);
`endif
                    end
                    `T_GRANT, `T_REVOKE: begin
                        if (src == ROT) begin
                            auth[rx_flit[67:64]] <= (ty == `T_GRANT);
`ifdef TRACE
                            $display("@T {\"t\":%0d,\"k\":\"auth\",\"tile\":%0d,\"target\":%0d,\"op\":\"%0s\"}", $time/10, ID, rx_flit[67:64], ty == `T_GRANT ? "grant" : "revoke");
`endif
                        end else begin
`ifdef TRACE
                            $display("@T {\"t\":%0d,\"k\":\"ctl_drop\",\"tile\":%0d,\"src\":%0d,\"op\":\"%0s\",\"target\":%0d}", $time/10, ID, src, ty == `T_GRANT ? "grant" : "revoke", rx_flit[67:64]);
`endif
                        end
                    end
                    default: ;
                endcase
            end
        end
    end
endmodule
