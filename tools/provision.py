#!/usr/bin/env python3
"""Factory provisioning model: assemble firmware, derive per-device keys, compute golden measurements.
Outputs build/{fw_a,fw_b}.hex, build/keys.hex (fuse ROM), build/golden.hex (RoT reference values) and build/provision.json.
Demo keys are derived from a public seed: they are NOT secret. A real flow would generate them on-chip or in an HSM."""
import hashlib, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import asm
ROOT = pathlib.Path(__file__).resolve().parent.parent; B = ROOT / "build"; B.mkdir(exist_ok=True)
IMEM_WORDS = 512
TILES = {1: ("cpu_a", "fw_a"), 4: ("cpu_b", "fw_b")}

def measure(words):
    img = b"".join(w.to_bytes(4, "little") for w in words)
    return hashlib.sha3_256(img).digest()

def device_key(tile, seed=b"trustmesh-demo-provisioning-seed"):
    return hashlib.sha3_256(seed + bytes([tile])).digest()

def main():
    keys = [0] * 16; gold = [0] * 16; info = {"imem_words": IMEM_WORDS, "tiles": {}}
    for tile, (name, fw) in TILES.items():
        words = asm.assemble((ROOT / "sw" / f"{fw}.S").read_text())
        (B / f"{fw}.hex").write_text(asm.to_hex(words, IMEM_WORDS))
        m = measure(words + [0] * (IMEM_WORDS - len(words))); k = device_key(tile)
        keys[tile] = int.from_bytes(k, "little"); gold[tile] = int.from_bytes(m, "little")
        info["tiles"][str(tile)] = {"name": name, "firmware": fw, "instructions": len(words), "measurement": m.hex(), "device_key": k.hex()}
    (B / "keys.hex").write_text("\n".join(f"{v:064x}" for v in keys) + "\n")
    (B / "golden.hex").write_text("\n".join(f"{v:064x}" for v in gold) + "\n")
    (B / "provision.json").write_text(json.dumps(info, indent=2))
    for t, v in info["tiles"].items(): print(f"tile {t}: {v['instructions']} instr, measurement {v['measurement'][:16]}...")
if __name__ == "__main__": main()
