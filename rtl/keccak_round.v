// keccak_round.v - one round of Keccak-f[1600] (combinational).
// Lane (x,y) lives at a[64*(x+5*y) +: 64]; byte k of the message stream maps to a[8*k +: 8] (little-endian lanes).
module keccak_round (
    input  wire [1599:0] a,
    input  wire [63:0]   rc,
    output reg  [1599:0] o
);
    function [63:0] rotl(input [63:0] v, input integer n);
        rotl = (n == 0) ? v : ((v << n) | (v >> (64 - n)));
    endfunction

    // rho offsets, indexed [x + 5*y]
    function integer rho(input integer i);
        case (i)
            0: rho = 0;   1: rho = 1;   2: rho = 62;  3: rho = 28;  4: rho = 27;
            5: rho = 36;  6: rho = 44;  7: rho = 6;   8: rho = 55;  9: rho = 20;
            10: rho = 3;  11: rho = 10; 12: rho = 43; 13: rho = 25; 14: rho = 39;
            15: rho = 41; 16: rho = 45; 17: rho = 15; 18: rho = 21; 19: rho = 8;
            20: rho = 18; 21: rho = 2;  22: rho = 61; 23: rho = 56; default: rho = 14;
        endcase
    endfunction

    integer x, y;
    reg [63:0] A  [0:24];
    reg [63:0] C  [0:4];
    reg [63:0] D  [0:4];
    reg [63:0] B  [0:24];
    always @* begin
        for (x = 0; x < 25; x = x + 1) A[x] = a[64*x +: 64];
        // theta
        for (x = 0; x < 5; x = x + 1) C[x] = A[x] ^ A[x+5] ^ A[x+10] ^ A[x+15] ^ A[x+20];
        for (x = 0; x < 5; x = x + 1) D[x] = C[(x+4)%5] ^ rotl(C[(x+1)%5], 1);
        // rho + pi (+ theta xor): B[y + 5*((2x+3y)%5)] = rotl(A[x,y]^D[x], rho)
        for (x = 0; x < 5; x = x + 1)
            for (y = 0; y < 5; y = y + 1)
                B[y + 5*((2*x + 3*y) % 5)] = rotl(A[x + 5*y] ^ D[x], rho(x + 5*y));
        // chi + iota
        for (y = 0; y < 5; y = y + 1)
            for (x = 0; x < 5; x = x + 1)
                o[64*(x + 5*y) +: 64] = B[x + 5*y] ^ ((~B[((x+1)%5) + 5*y]) & B[((x+2)%5) + 5*y]);
        o[63:0] = o[63:0] ^ rc;
    end
endmodule
