`timescale 1ns/1ps
`include "noc_defs.vh"
// SoC scenario testbench. +scn=normal|tamper|revoke|forged  +cycles=N  [+enroll=hex] [+tamper_word=K]
// All observable behaviour is emitted as "@T {json}" trace lines by the RTL monitors (see TRACE).
module tb_soc;
    reg clk = 0, rst = 1; always #5 clk = ~clk;
    reg cmd_valid = 0; reg [1:0] cmd_op = 0; reg [3:0] cmd_tgt = 0;
    reg inj_valid = 0; reg [`FW-1:0] inj_flit = 0; wire inj_ready;
    soc_top dut (.clk(clk), .rst(rst), .cmd_valid(cmd_valid), .cmd_op(cmd_op), .cmd_tgt(cmd_tgt), .inj_valid(inj_valid), .inj_flit(inj_flit), .inj_ready(inj_ready));

    reg [255:0] scn; integer cycles, tw; integer cyc = 0;
    always @(posedge clk) cyc <= cyc + 1;
    reg [8*16-1:0] name;
    task cmd(input [1:0] op, input [3:0] t); begin
        @(posedge clk); #1 cmd_valid = 1; cmd_op = op; cmd_tgt = t; @(posedge clk); #1 cmd_valid = 0; end endtask
    task inject(input [`FW-1:0] f); begin
        @(posedge clk); #1 inj_valid = 1; inj_flit = f; @(posedge clk); #1 inj_valid = 0; end endtask
    reg [31:0] x;
    integer t_rev, t_att, t_inj;
    initial begin
        if (!$value$plusargs("scn=%s", name)) name = "normal";
        if (!$value$plusargs("cycles=%d", cycles)) cycles = 14000;
        if (!$value$plusargs("tamper_word=%d", tw)) tw = 200;
        if (!$value$plusargs("rev_at=%d", t_rev)) t_rev = 6000;
        if (!$value$plusargs("att_at=%d", t_att)) t_att = 9000;
        if (!$value$plusargs("inj_at=%d", t_inj)) t_inj = 6000;
        $display("@T {\"t\":0,\"k\":\"scenario\",\"name\":\"%0s\",\"cycles\":%0d}", name, cycles);
        repeat (6) @(posedge clk); #1 rst = 0;
        // after $readmemh has run: optionally flip one bit of CPU A's instruction memory in the dormant region (beyond the first 64 bytes)
        if (name == "tamper") begin x = dut.u_cpu_a.imem[tw]; dut.u_cpu_a.imem[tw] = x ^ 32'h0000_0001;
            $display("@T {\"t\":%0d,\"k\":\"tamper\",\"tile\":1,\"word\":%0d,\"byte_offset\":%0d}", cyc, tw, tw*4); end
        if (name == "revoke") begin
            while (cyc < t_rev) @(posedge clk); cmd(2'd1, `ID_CPUA);
            while (cyc < t_att) @(posedge clk); cmd(2'd0, `ID_CPUA);
        end
        if (name == "forged") begin
            while (cyc < t_inj) @(posedge clk);
            // attacker at the untrusted port claims to be the root of trust and "grants" CPU B access to memory
            inject(`MKFLIT(`T_GRANT, `ID_ROT, `ID_MEM, 4'd0, {12'd0, `ID_CPUB}, 64'd0));
            repeat (300) @(posedge clk);
            // and tries a direct write to protected memory
            inject(`MKFLIT(`T_MEM_WR, `ID_CPUA, `ID_MEM, 4'd0, 16'd7, 64'hDEAD_BEEF));
        end
        while (cyc < cycles) @(posedge clk);
        $display("@T {\"t\":%0d,\"k\":\"end\"}", cyc);
        $finish;
    end
endmodule
