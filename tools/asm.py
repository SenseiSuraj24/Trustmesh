#!/usr/bin/env python3
"""Minimal RV32I assembler for the TrustMesh firmware (no external toolchain needed).
Supports labels, the RV32I base ops used by the firmware, pseudo-ops li/mv/nop/j/ret/beqz/bnez, and `print "text"`
which expands to `li t6,ch ; sw t6,0(s0)` per character (s0 must hold the UART base)."""
import re, sys

REG = {f"x{i}": i for i in range(32)}
REG.update({"zero": 0, "ra": 1, "sp": 2, "gp": 3, "tp": 4, "t0": 5, "t1": 6, "t2": 7, "s0": 8, "fp": 8, "s1": 9})
REG.update({f"a{i}": 10 + i for i in range(8)})
REG.update({f"s{i}": 16 + i for i in range(2, 12)})
REG.update({f"t{i}": 25 + i for i in range(3, 7)})

R_OPS = {"add": (0, 0), "sub": (0, 0x20), "sll": (1, 0), "slt": (2, 0), "sltu": (3, 0), "xor": (4, 0), "srl": (5, 0), "sra": (5, 0x20), "or": (6, 0), "and": (7, 0)}
I_OPS = {"addi": 0, "slti": 2, "sltiu": 3, "xori": 4, "ori": 6, "andi": 7}
SH_OPS = {"slli": (1, 0), "srli": (5, 0), "srai": (5, 0x20)}
B_OPS = {"beq": 0, "bne": 1, "blt": 4, "bge": 5, "bltu": 6, "bgeu": 7}

def reg(s):
    try: return REG[s.strip()]
    except KeyError: raise SystemExit(f"asm: bad register {s!r}")

def num(s, labels=None, pc=0):
    s = s.strip()
    if labels is not None and s in labels: return labels[s] - pc
    return int(s, 0)

def enc_r(f7, rs2, rs1, f3, rd, op): return (f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op
def enc_i(imm, rs1, f3, rd, op): return ((imm & 0xFFF) << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op
def enc_s(imm, rs2, rs1, f3, op): return (((imm >> 5) & 0x7F) << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | ((imm & 0x1F) << 7) | op
def enc_b(imm, rs2, rs1, f3):
    return (((imm >> 12) & 1) << 31) | (((imm >> 5) & 0x3F) << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (((imm >> 1) & 0xF) << 8) | (((imm >> 11) & 1) << 7) | 0x63
def enc_u(imm, rd, op): return ((imm & 0xFFFFF) << 12) | (rd << 7) | op
def enc_j(imm, rd): return (((imm >> 20) & 1) << 31) | (((imm >> 1) & 0x3FF) << 21) | (((imm >> 11) & 1) << 20) | (((imm >> 12) & 0xFF) << 12) | (rd << 7) | 0x6F

def expand(lines):
    out = []
    for raw in lines:
        line = raw.split("#")[0].strip()
        if not line: continue
        while ":" in line.split('"')[0]:
            lab, line = line.split(":", 1); out.append(("label", lab.strip())); line = line.strip()
        if not line: continue
        m = re.match(r'print\s+"(.*)"$', line)
        if m:
            text = bytes(m.group(1), "utf-8").decode("unicode_escape")
            for ch in text: out += [("ins", f"addi t6, zero, {ord(ch)}"), ("ins", "sw t6, 0(s0)")]
            continue
        op, _, rest = line.partition(" ")
        args = [a.strip() for a in rest.split(",")] if rest.strip() else []
        if op == "li":
            v = int(args[1], 0) & 0xFFFFFFFF; sv = v - (1 << 32) if v & 0x80000000 else v
            if -2048 <= sv < 2048: out.append(("ins", f"addi {args[0]}, zero, {sv}"))
            else:
                hi = (v + 0x800) >> 12 & 0xFFFFF; lo = v - ((hi << 12) & 0xFFFFFFFF); lo = (lo + (1 << 32)) % (1 << 32)
                lo = lo - (1 << 32) if lo & 0x80000000 else lo
                out += [("ins", f"lui {args[0]}, {hi}"), ("ins", f"addi {args[0]}, {args[0]}, {lo}")]
        elif op == "mv": out.append(("ins", f"addi {args[0]}, {args[1]}, 0"))
        elif op == "nop": out.append(("ins", "addi zero, zero, 0"))
        elif op == "j": out.append(("ins", f"jal zero, {args[0]}"))
        elif op == "ret": out.append(("ins", "jalr zero, ra, 0"))
        elif op == "beqz": out.append(("ins", f"beq {args[0]}, zero, {args[1]}"))
        elif op == "bnez": out.append(("ins", f"bne {args[0]}, zero, {args[1]}"))
        elif op == ".word": out.append(("word", args[0]))
        else: out.append(("ins", line))
    return out

def assemble(text):
    items = expand(text.splitlines()); labels = {}; pc = 0
    for kind, v in items:
        if kind == "label": labels[v] = pc
        else: pc += 4
    words = []; pc = 0
    for kind, v in items:
        if kind == "label": continue
        if kind == "word": words.append(int(v, 0) & 0xFFFFFFFF); pc += 4; continue
        op, _, rest = v.partition(" "); a = [x.strip() for x in rest.split(",")]
        if op in R_OPS: f3, f7 = R_OPS[op]; w = enc_r(f7, reg(a[2]), reg(a[1]), f3, reg(a[0]), 0x33)
        elif op in I_OPS: w = enc_i(num(a[2]), reg(a[1]), I_OPS[op], reg(a[0]), 0x13)
        elif op in SH_OPS: f3, f7 = SH_OPS[op]; w = enc_i((f7 << 5) | (num(a[2]) & 31), reg(a[1]), f3, reg(a[0]), 0x13)
        elif op == "lw": m = re.match(r"(.*)\((\w+)\)", a[1]); w = enc_i(num(m.group(1)), reg(m.group(2)), 2, reg(a[0]), 0x03)
        elif op == "sw": m = re.match(r"(.*)\((\w+)\)", a[1]); w = enc_s(num(m.group(1)), reg(a[0]), reg(m.group(2)), 2, 0x23)
        elif op in B_OPS: w = enc_b(num(a[2], labels, pc), reg(a[1]), reg(a[0]), B_OPS[op])
        elif op == "jal": w = enc_j(num(a[1], labels, pc), reg(a[0]))
        elif op == "jalr": w = enc_i(num(a[2]), reg(a[1]), 0, reg(a[0]), 0x67)
        elif op == "lui": w = enc_u(num(a[1]), reg(a[0]), 0x37)
        elif op == "auipc": w = enc_u(num(a[1]), reg(a[0]), 0x17)
        elif op == "ecall": w = 0x73
        else: raise SystemExit(f"asm: unknown instruction {v!r}")
        words.append(w & 0xFFFFFFFF); pc += 4
    return words

def to_hex(words, total):
    if len(words) > total: raise SystemExit(f"firmware ({len(words)} words) does not fit in {total} words")
    return "\n".join(f"{w:08x}" for w in words + [0] * (total - len(words))) + "\n"

if __name__ == "__main__":
    src, dst, total = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 512
    ws = assemble(open(src).read()); open(dst, "w").write(to_hex(ws, total)); print(f"{src}: {len(ws)} instructions -> {dst}")
