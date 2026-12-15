// rv32i_core.v - small multi-cycle RV32I core (Harvard: instructions come only from IMEM).
// Supported: LUI AUIPC JAL JALR BEQ BNE BLT BGE BLTU BGEU LW SW and all register/immediate ALU ops. Not supported: byte/half
// accesses, FENCE, CSRs, ECALL (ECALL halts). 2 cycles per ALU instruction (FETCH, EXEC); loads/stores wait for mem_ready.
module rv32i_core (
    input  wire clk, input wire rst,
    output reg  [31:0] pc,          // fetch address; the tile registers imem[pc] so instr is valid in EXEC
    input  wire [31:0] instr,
    output reg  mem_req, output reg mem_we, output reg [31:0] mem_addr, output reg [31:0] mem_wdata,
    input  wire mem_ready, input wire [31:0] mem_rdata,
    output reg  halted
);
    reg [31:0] regs [0:31];
    reg [1:0] state; localparam S_FETCH = 2'd0, S_EXEC = 2'd1, S_MEM = 2'd2;
    reg [4:0] ld_rd;
    wire [6:0] opc = instr[6:0]; wire [4:0] rd = instr[11:7], rs1 = instr[19:15], rs2 = instr[24:20];
    wire [2:0] f3 = instr[14:12]; wire [6:0] f7 = instr[31:25];
    wire [31:0] imm_i = {{20{instr[31]}}, instr[31:20]};
    wire [31:0] imm_s = {{20{instr[31]}}, instr[31:25], instr[11:7]};
    wire [31:0] imm_b = {{19{instr[31]}}, instr[31], instr[7], instr[30:25], instr[11:8], 1'b0};
    wire [31:0] imm_u = {instr[31:12], 12'b0};
    wire [31:0] imm_j = {{11{instr[31]}}, instr[31], instr[19:12], instr[20], instr[30:21], 1'b0};
    wire [31:0] a = (rs1 == 5'd0) ? 32'd0 : regs[rs1];
    wire [31:0] b = (rs2 == 5'd0) ? 32'd0 : regs[rs2];
    wire [31:0] opb = (opc == 7'b0110011) ? b : imm_i;
    wire [4:0]  sh  = opb[4:0];
    reg  [31:0] alu;
    always @* begin
        case (f3)
            3'd0: alu = (opc == 7'b0110011 && f7[5]) ? a - opb : a + opb;
            3'd1: alu = a << sh;
            3'd2: alu = ($signed(a) < $signed(opb)) ? 32'd1 : 32'd0;
            3'd3: alu = (a < opb) ? 32'd1 : 32'd0;
            3'd4: alu = a ^ opb;
            3'd5: alu = f7[5] ? ($signed(a) >>> sh) : (a >> sh);
            3'd6: alu = a | opb;
            default: alu = a & opb;
        endcase
    end
    reg taken;
    always @* begin
        case (f3)
            3'd0: taken = (a == b);   3'd1: taken = (a != b);
            3'd4: taken = ($signed(a) < $signed(b));  3'd5: taken = !($signed(a) < $signed(b));
            3'd6: taken = (a < b);    default: taken = !(a < b);
        endcase
    end
    integer i;
    always @(posedge clk) begin
        if (rst) begin
            pc <= 32'd0; state <= S_FETCH; mem_req <= 1'b0; mem_we <= 1'b0; mem_addr <= 32'd0; mem_wdata <= 32'd0; halted <= 1'b0; ld_rd <= 5'd0;
            for (i = 0; i < 32; i = i + 1) regs[i] <= 32'd0;
        end else if (!halted) case (state)
            S_FETCH: state <= S_EXEC;
            S_EXEC: begin
                state <= S_FETCH; pc <= pc + 32'd4;
                case (opc)
                    7'b0110111: if (rd != 0) regs[rd] <= imm_u;
                    7'b0010111: if (rd != 0) regs[rd] <= pc + imm_u;
                    7'b1101111: begin if (rd != 0) regs[rd] <= pc + 32'd4; pc <= pc + imm_j; end
                    7'b1100111: begin if (rd != 0) regs[rd] <= pc + 32'd4; pc <= (a + imm_i) & 32'hFFFFFFFE; end
                    7'b1100011: if (taken) pc <= pc + imm_b;
                    7'b0000011: begin mem_req <= 1'b1; mem_we <= 1'b0; mem_addr <= a + imm_i; ld_rd <= rd; state <= S_MEM; pc <= pc; end
                    7'b0100011: begin mem_req <= 1'b1; mem_we <= 1'b1; mem_addr <= a + imm_s; mem_wdata <= b; state <= S_MEM; pc <= pc; end
                    7'b0010011, 7'b0110011: if (rd != 0) regs[rd] <= alu;
                    7'b1110011: begin halted <= 1'b1; pc <= pc; end
                    default: ;
                endcase
            end
            S_MEM: if (mem_ready) begin
                if (!mem_we && ld_rd != 0) regs[ld_rd] <= mem_rdata;
                mem_req <= 1'b0; pc <= pc + 32'd4; state <= S_FETCH;
            end
        endcase
    end
endmodule
