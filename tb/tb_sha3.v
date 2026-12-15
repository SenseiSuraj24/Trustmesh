`timescale 1ns/1ps
// Self-driven SHA3-256 test: messages are bytes (i*7+3)&0xff, length from +len=N (multiple of 4). Prints the digest as hex.
module tb_sha3;
    reg clk = 0, rst = 1, init = 0, wv = 0, fin = 0; reg [31:0] w = 0;
    wire busy, done; wire [255:0] dig;
    sha3_256 dut (.clk(clk), .rst(rst), .init(init), .word_valid(wv), .word(w), .finish(fin), .busy(busy), .done(done), .digest(dig));
    always #5 clk = ~clk;
    integer len, i, k; reg [31:0] ww; integer cyc = 0;
    always @(posedge clk) cyc <= cyc + 1;
    integer c0;
    initial begin
        if (!$value$plusargs("len=%d", len)) len = 0;
        repeat (3) @(posedge clk); rst <= 0; @(posedge clk);
        init <= 1; @(posedge clk); init <= 0; c0 = cyc;
        for (i = 0; i < len/4; i = i + 1) begin #1;
            while (busy) begin @(posedge clk); #1; end
            ww = 0; for (k = 0; k < 4; k = k + 1) ww = ww | ((((i*4+k)*7+3) & 8'hff) << (8*k));
            w <= ww; wv <= 1; @(posedge clk); #1 wv <= 0;
        end
        while (busy) begin @(posedge clk); #1; end
        #1 fin <= 1; @(posedge clk); #1 fin <= 0;
        while (!done) @(posedge clk);
        // print byte 0 first
        $write("DIGEST ");
        for (k = 0; k < 32; k = k + 1) $write("%02x", dig[8*k +: 8]);
        $write(" cycles=%0d\n", cyc - c0);
        $finish;
    end
endmodule
