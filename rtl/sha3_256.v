// sha3_256.v - streaming SHA3-256 sponge, 32-bit word input, one Keccak round per clock (24 cycles / 136-byte block).
// Message length must be a multiple of 4 bytes. Usage: pulse init; present words with word_valid while !busy; pulse finish;
// wait for done; read digest. digest[7:0] is the first output byte (FIPS 202 byte order).
module sha3_256 (
    input  wire         clk,
    input  wire         rst,
    input  wire         init,
    input  wire         word_valid,
    input  wire [31:0]  word,
    input  wire         finish,
    output reg          busy,
    output reg          done,
    output wire [255:0] digest
);
    reg [1599:0] st;
    reg [5:0]    pos;      // word position in the 34-word rate block
    reg [4:0]    rnd;
    reg          fin;
    integer      k;

    function [63:0] rconst(input [4:0] i);
        case (i)
            0: rconst = 64'h0000000000000001; 1: rconst = 64'h0000000000008082; 2: rconst = 64'h800000000000808A;
            3: rconst = 64'h8000000080008000; 4: rconst = 64'h000000000000808B; 5: rconst = 64'h0000000080000001;
            6: rconst = 64'h8000000080008081; 7: rconst = 64'h8000000000008009; 8: rconst = 64'h000000000000008A;
            9: rconst = 64'h0000000000000088; 10: rconst = 64'h0000000080008009; 11: rconst = 64'h000000008000000A;
            12: rconst = 64'h000000008000808B; 13: rconst = 64'h800000000000008B; 14: rconst = 64'h8000000000008089;
            15: rconst = 64'h8000000000008003; 16: rconst = 64'h8000000000008002; 17: rconst = 64'h8000000000000080;
            18: rconst = 64'h000000000000800A; 19: rconst = 64'h800000008000000A; 20: rconst = 64'h8000000080008081;
            21: rconst = 64'h8000000000008080; 22: rconst = 64'h0000000080000001; default: rconst = 64'h8000000080008008;
        endcase
    endfunction

    wire [1599:0] nxt;
    keccak_round u_round (.a(st), .rc(rconst(rnd)), .o(nxt));
    assign digest = st[255:0];

    always @(posedge clk) begin
        done <= 1'b0;
        if (rst) begin
            st <= 1600'd0; pos <= 6'd0; rnd <= 5'd0; busy <= 1'b0; fin <= 1'b0;
        end else if (busy) begin
            st <= nxt;
            if (rnd == 5'd23) begin
                busy <= 1'b0; rnd <= 5'd0;
                if (fin) begin done <= 1'b1; fin <= 1'b0; end
            end else rnd <= rnd + 5'd1;
        end else if (init) begin
            st <= 1600'd0; pos <= 6'd0; fin <= 1'b0;
        end else if (word_valid) begin
            // one enable per rate word (constant indices: no 1600-bit barrel shifter)
            for (k = 0; k < 34; k = k + 1) if (pos == k) st[32*k +: 32] <= st[32*k +: 32] ^ word;
            if (pos == 6'd33) begin pos <= 6'd0; busy <= 1'b1; rnd <= 5'd0; end
            else pos <= pos + 6'd1;
        end else if (finish) begin
            // SHA-3 domain/pad: 0x06 at the next byte, 0x80 at the last rate byte (byte 3 of word 33)
            for (k = 0; k < 34; k = k + 1) if (pos == k) st[32*k +: 8] <= st[32*k +: 8] ^ 8'h06;
            st[33*32 + 24 +: 8] <= st[33*32 + 24 +: 8] ^ 8'h80;
            // both xors can hit one byte only if pos==33 and byte index differ (0 vs 3), so they never collide
            busy <= 1'b1; fin <= 1'b1; rnd <= 5'd0; pos <= 6'd0;
        end
    end
endmodule
