// tile_cpu.v - compute tile: RV32I core + IMEM + scratch DMEM + MMIO + network interface + attestation agent.
// Address map: 0x0000_0000 DMEM (64 words) | 0x1000_0000 UART_TX(w) 0x04 CYCLES(r) 0x08 TILE_ID(r) 0x0C LAST_ERR(r) | 0x2000_0000 shared memory via NoC.
// The NI stamps this tile's ID into every flit it sends; software cannot choose its source address.
`include "noc_defs.vh"
module tile_cpu #(parameter [3:0] ID = 4'h1, parameter FWFILE = "build/fw_a.hex", parameter IMEM_WORDS = 512, parameter KEYFILE = "build/keys.hex") (
    input  wire clk, input wire rst,
    input  wire rx_valid, input wire [`FW-1:0] rx_flit, output wire rx_ready,
    output wire tx_valid, output wire [`FW-1:0] tx_flit, input wire tx_ready
);
    localparam AW = $clog2(IMEM_WORDS);
    reg [31:0] imem [0:IMEM_WORDS-1];
    integer ii; initial begin for (ii = 0; ii < IMEM_WORDS; ii = ii + 1) imem[ii] = 32'd0; $readmemh(FWFILE, imem); end

    wire [31:0] pc; reg [31:0] instr_q;
    always @(posedge clk) instr_q <= imem[pc[AW+1:2]];
    wire [AW-1:0] ib_addr; reg [31:0] ib_q; always @(posedge clk) ib_q <= imem[ib_addr];

    wire mem_req, mem_we, halted; wire [31:0] mem_addr, mem_wdata; reg mem_ready; reg [31:0] mem_rdata;
    rv32i_core u_core (.clk(clk), .rst(rst), .pc(pc), .instr(instr_q), .mem_req(mem_req), .mem_we(mem_we), .mem_addr(mem_addr),
                       .mem_wdata(mem_wdata), .mem_ready(mem_ready), .mem_rdata(mem_rdata), .halted(halted));

    // ---- local DMEM + MMIO
    reg [31:0] dmem [0:63]; reg [31:0] cycles; reg last_err; reg [31:0] ni_rdata;
    wire sel_dmem = (mem_addr[31:28] == 4'h0), sel_mmio = (mem_addr[31:28] == 4'h1), sel_noc = (mem_addr[31:28] == 4'h2);
    reg [1:0] nst; // 0 idle 1 send 2 wait 3 done
    always @* begin
        mem_ready = 1'b0; mem_rdata = 32'd0;
        if (sel_noc) begin mem_ready = (nst == 2'd3); mem_rdata = ni_rdata; end
        else if (mem_req) begin
            mem_ready = 1'b1;
            if (sel_dmem) mem_rdata = dmem[mem_addr[7:2]];
            else if (sel_mmio) case (mem_addr[3:2]) 2'd1: mem_rdata = cycles; 2'd2: mem_rdata = {28'd0, ID}; 2'd3: mem_rdata = {31'd0, last_err}; default: mem_rdata = 32'd0; endcase
        end
    end
    always @(posedge clk) begin
        if (rst) cycles <= 32'd0; else cycles <= cycles + 32'd1;
        if (mem_req && mem_we && sel_dmem && !rst) dmem[mem_addr[7:2]] <= mem_wdata;
        if (mem_req && mem_we && sel_mmio && mem_addr[3:2] == 2'd0 && !rst) begin
`ifdef TRACE
            $display("@T {\"t\":%0d,\"k\":\"uart\",\"tile\":%0d,\"ch\":%0d}", $time/10, ID, mem_wdata[7:0]);
`endif
        end
    end

    // ---- network interface for the shared-memory window
    reg [`FW-1:0] nflit; wire ni_tx_ready;
    always @(posedge clk) begin
        if (rst) begin nst <= 2'd0; last_err <= 1'b0; ni_rdata <= 32'd0; end
        else case (nst)
            2'd0: if (mem_req && sel_noc) begin
                nflit <= `MKFLIT(mem_we ? `T_MEM_WR : `T_MEM_RD, ID, `ID_MEM, 4'd0, {8'd0, mem_addr[9:2]}, {32'd0, mem_wdata}); nst <= 2'd1;
            end
            2'd1: if (ni_tx_ready) nst <= 2'd2;
            2'd2: if (rx_valid && `F_TYPE(rx_flit) == `T_MEM_RS && `F_SRC(rx_flit) == `ID_MEM) begin
                ni_rdata <= rx_flit[31:0]; last_err <= rx_flit[64]; nst <= 2'd3;
            end
            2'd3: nst <= 2'd0;
        endcase
    end
    assign rx_ready = 1'b1;

    // ---- attestation agent shares the tile's single injection port (agent has priority)
    wire ag_tx_valid, ag_tx_ready_unused; wire [`FW-1:0] ag_tx_flit;
    wire ch_valid = rx_valid && `F_TYPE(rx_flit) == `T_CHAL && `F_SRC(rx_flit) == `ID_ROT;
    attest_agent #(.ID(ID), .IMEM_WORDS(IMEM_WORDS), .KEYFILE(KEYFILE)) u_agent (.clk(clk), .rst(rst), .ch_valid(ch_valid), .ch_flit(rx_flit),
        .ib_addr(ib_addr), .ib_data(ib_q), .tx_valid(ag_tx_valid), .tx_flit(ag_tx_flit), .tx_ready(tx_ready));
    assign ni_tx_ready = tx_ready && !ag_tx_valid;
    assign tx_valid = ag_tx_valid | (nst == 2'd1);
    assign tx_flit  = ag_tx_valid ? ag_tx_flit : nflit;
endmodule
