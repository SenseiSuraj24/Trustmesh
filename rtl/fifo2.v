// fifo2.v - 2-entry flit FIFO. push is accepted when !full (registered), pop removes the head.
module fifo2 #(parameter W = 96) (
    input  wire clk, input wire rst,
    input  wire push, input wire [W-1:0] din,
    output wire full,
    output wire valid, output wire [W-1:0] head,
    input  wire pop
);
    reg [W-1:0] m0, m1; reg [1:0] n;
    assign full = (n == 2'd2);
    assign valid = (n != 2'd0);
    assign head = m0;
    always @(posedge clk) begin
        if (rst) n <= 2'd0;
        else case ({push & ~full, pop & valid})
            2'b10: begin if (n == 2'd0) m0 <= din; else m1 <= din; n <= n + 2'd1; end
            2'b01: begin m0 <= m1; n <= n - 2'd1; end
            2'b11: begin if (n == 2'd1) m0 <= din; else begin m0 <= m1; m1 <= din; end end
            default: ;
        endcase
    end
endmodule
