#!/usr/bin/env python3
"""Run RTL scenarios, parse the packet-level trace, co-check against the software reference, appraise evidence with the PQ verifier,
and write web/public/data/<scenario>.json + web/public/data/index.json. Everything the website shows about a run comes from here."""
import json, pathlib, subprocess, sys, statistics, time
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "verifier")); sys.path.insert(0, str(ROOT / "tools"))
from trustmesh import appraise, manifest as mf, pqc, reference
import uart as uartmod

OUT = ROOT / "web" / "public" / "data"; OUT.mkdir(parents=True, exist_ok=True)
NOW = 1_800_000_000     # fixed demo clock so token timestamps are reproducible
NODES = {0: ("rot", "Root of trust", (0, 0)), 1: ("cpu_a", "CPU A", (1, 0)), 2: ("mem", "Shared memory", (2, 0)), 4: ("cpu_b", "CPU B", (0, 1)),
         5: ("spare", "Spare tile", (1, 1)), 6: ("ext", "Untrusted port", (2, 1))}
SLOT_ID = {0: 0, 1: 1, 2: 2, 3: 4, 4: 5, 5: 6}
TYPES = {0: "NOP", 1: "MEM_RD", 2: "MEM_WR", 3: "MEM_RESP", 4: "CHALLENGE", 5: "EVIDENCE", 6: "GRANT", 7: "REVOKE"}
SCENARIOS = {
    "normal": dict(title="Boot and attest", cycles=9000, summary="The root of trust challenges CPU A. CPU A measures its own firmware and proves it. Access to shared memory is then granted; CPU B was never enrolled and stays refused."),
    "tamper": dict(title="Tampered firmware", cycles=9000, summary="One bit of CPU A's instruction memory is flipped in a region the program never executes. The program still runs, but the measurement no longer matches and access is refused."),
    "revoke": dict(title="Revoke and re-attest", cycles=14000, summary="After CPU A has been granted access, the root of trust revokes it. The next request is refused. A fresh attestation restores access."),
    "forged": dict(title="Forged control packet", cycles=9000, summary="A device on the untrusted port pretends to be the root of trust and sends a GRANT for CPU B, then tries a direct write. The memory gate rejects both."),
}

def run(name, cycles):
    subprocess.run([str(ROOT / "build.sh")], check=True)
    out = subprocess.run(["vvp", str(ROOT / "build/tb_soc.vvp"), f"+scn={name}", f"+cycles={cycles}"], capture_output=True, text=True, check=True, cwd=ROOT).stdout
    return [json.loads(l[3:]) for l in out.splitlines() if l.startswith("@T ")]

def hexle(h): return reference.word_hex_to_bytes(h)

def build_verifier():
    prov = json.loads((ROOT / "build/provision.json").read_text())
    vendor, vk = pqc.SigKeyPair.generate(), pqc.SigKeyPair.generate()
    tiles = {int(k): {"name": v["name"], "firmware": v["firmware"], "measurement": v["measurement"]} for k, v in prov["tiles"].items()}
    doc = mf.build("trustmesh-vendor", tiles, vendor, now=NOW)
    body = mf.verify(doc, vendor.public, now=NOW)
    keys = {int(k): bytes.fromhex(v["device_key"]) for k, v in prov["tiles"].items()}
    return appraise.Verifier(vk, body, keys), vk, vendor, doc, prov

def attestations(ev, V, vk, prov):
    res = []; cur = {}
    for e in ev:
        if e["k"] != "rot": continue
        if e["ph"] == "challenge": cur = {"tile": e["tgt"], "t_challenge": e["t"], "nonce": e["nonce"]}
        elif e["ph"] == "evidence": cur.update(t_evidence=e["t"], measurement=e["m"], tag=e["tag"])
        elif e["ph"] in ("pass", "fail") and cur:
            cur.update(t_decision=e["t"], hw_decision=e["ph"], why_code=e["why"], hw_expected_tag=e["expected_tag"])
            m, tag, nonce, tile = hexle(cur["measurement"]), hexle(cur["tag"]), hexle(cur["nonce"]), cur["tile"]
            key = bytes.fromhex(prov["tiles"][str(tile)]["device_key"])
            sw_tag = reference.mac_tag(key, nonce, tile, m)
            ref_m = bytes.fromhex(prov["tiles"][str(tile)]["measurement"])
            cur["demo_device_key"] = key.hex()
            cur["golden_measurement"] = ref_m.hex()
            cur["sw_reference"] = {"mac_matches_hw": sw_tag == hexle(cur["hw_expected_tag"]), "evidence_tag_valid": sw_tag == tag, "measurement_equals_golden": m == ref_m}
            V.accept_external_nonce(tile, nonce, now=NOW)
            v = V.appraise(appraise.Evidence(tile, nonce, m, tag), now=NOW)
            cur["verifier"] = {"status": v.status, "reasons": v.reasons}
            if v.token:
                appraise.verify_token(v.token, vk.public, now=NOW)
                cur["verifier"]["token"] = {"claims": v.token["claims"], "signature": v.token["signature"], "signature_bytes": len(v.token["signature"]) // 2, "signed_message": mf.canonical(v.token["claims"]).decode(), "verified": True}
            # replay: the same evidence offered again must be rejected
            cur["verifier"]["replay_status"] = V.appraise(appraise.Evidence(tile, nonce, m, tag), now=NOW).status
            cur["agree"] = (cur["hw_decision"] == "pass") == (v.status == "trusted")
            cur["challenge_to_decision_cycles"] = cur["t_decision"] - cur["t_challenge"]
            res.append(cur); cur = {}
    return res

def latencies(ev):
    pend = {}; lat = {}
    for e in ev:
        if e["k"] == "inject" and e["ty"] in (1, 2) and e["src"] in (1, 4): pend[e["src"]] = e["t"]
        if e["k"] == "hop" and e["o"] == 0 and e["ty"] == 3 and e["dst"] in pend:
            auth = None
            lat.setdefault(e["dst"], []).append(e["t"] - pend.pop(e["dst"]))
    return {str(k): {"samples": len(v), "min": min(v), "median": statistics.median(v), "max": max(v)} for k, v in lat.items() if v}

def beats(name, ev, att, uart):
    b = []
    def add(t, title, text, focus, kind="info"): b.append({"t": t, "title": title, "text": text, "focus": focus, "kind": kind})
    first = {}
    for e in ev:
        key = (e["k"], e.get("ph"), e.get("op"))
        first.setdefault(key, e)
    add(0, "Power on", "All six tiles come out of reset. Both CPUs start running their firmware and immediately try to write to shared memory.", ["cpu_a", "cpu_b", "mem"])
    for e in ev:
        if e["k"] == "uart": continue
    for a in att:
        n = f"tile {a['tile']}"
        add(a["t_challenge"], "Challenge", f"The root of trust draws a fresh 128-bit nonce and sends it to CPU {'A' if a['tile']==1 else 'B'} as a challenge packet. A fresh nonce makes an old answer useless.", ["rot", "cpu_a" if a["tile"] == 1 else "cpu_b"])
        add(a["t_challenge"] + 3, "Measure", "The tile's attestation agent hashes all 2 KB of its instruction memory with SHA-3, then binds the result and the nonce together with its secret device key.", ["cpu_a" if a["tile"] == 1 else "cpu_b"])
        add(a["t_evidence"], "Evidence returns", "Eight packets carry the measurement and the authentication tag back across the mesh.", ["cpu_a" if a["tile"] == 1 else "cpu_b", "rot"])
        ok = a["hw_decision"] == "pass"
        reason = {0: "", 1: "The measurement differs from the stored golden value: the firmware image is not the one that was enrolled.", 2: "The authentication tag is wrong.", 3: "No answer arrived in time."}[a["why_code"]]
        add(a["t_decision"], "Verified: access granted" if ok else "Verification failed: access withheld",
            "The measurement matches the golden value and the tag verifies. The root of trust sends GRANT to the memory gate." if ok else reason + " The root of trust sends REVOKE to the memory gate, so the tile stays refused (fail closed).", ["rot", "mem"], "ok" if ok else "fail")
        v = a["verifier"]
        if "token" in v:
            add(a["t_decision"] + 1, "Signed token (software side)", f"The off-chip verifier independently re-derived the tag, appraised the measurement against a post-quantum signed manifest and issued an ML-DSA-65 signed token: status '{v['status']}'. Replaying the same evidence is rejected ({v['replay_status']}).", ["rot"], "pq")
    for e in ev:
        if e["k"] == "uart" and e["ch"] == 10: pass
    for t, lines in uart.items():
        for ts, s in lines:
            who = "cpu_a" if t == 1 else "cpu_b"
            add(ts, f"{s}", f"{'CPU A' if t==1 else 'CPU B'} reports over its UART: “{s}”. " + ("Its write to shared memory was accepted." if s.endswith("OK") else "Its write to shared memory was refused by the gate."), [who, "mem"], "ok" if s.endswith("OK") else "fail")
    for e in ev:
        if e["k"] == "tamper": add(e["t"], "Fault injected", f"One bit in byte {e['byte_offset']} of CPU A's instruction memory is flipped. That region is never executed, so the program is unaffected.", ["cpu_a"], "fail")
        if e["k"] == "rot" and e["ph"] == "revoke_cmd": add(e["t"], "Revocation", "The operator tells the root of trust to revoke CPU A.", ["rot", "mem"], "fail")
        if e["k"] == "auth" and e["op"] == "revoke" and name == "revoke" and e["t"] > 5000: add(e["t"], "Gate closed", "The memory gate clears CPU A's permission. Its next request will be refused.", ["mem", "cpu_a"], "fail")
        if e["k"] == "ext_inject": add(e["t"], "Forged packet", f"The untrusted port sends a packet claiming to come from node {e['claimed_src']}. The port's own hardware overwrites the source field with its real ID ({e['stamped_src']}).", ["ext"], "fail")
        if e["k"] == "ctl_drop": add(e["t"], "Forged GRANT dropped", "The memory gate only accepts GRANT and REVOKE from the root of trust. A control packet from any other source is discarded.", ["mem", "ext"], "ok")
        if e["k"] == "gate" and e["src"] == 6: add(e["t"], "Direct write refused", "The write from the untrusted port reaches the gate and is refused because that source was never authorized.", ["mem", "ext"], "ok")
    b.sort(key=lambda x: x["t"])
    # de-duplicate identical titles close together (steady-state repeats)
    out = []
    for x in b:
        if out and out[-1]["title"] == x["title"] and x["t"] - out[-1]["t"] < 50: continue
        out.append(x)
    return out

def main(names):
    V, vk, vendor, doc, prov = build_verifier(); index = []
    for name in names:
        spec = SCENARIOS[name]; t0 = time.time(); ev = run(name, spec["cycles"])
        att = attestations(ev, V, vk, prov); ua = uartmod.uart(ev); lat = latencies(ev)
        events = [e for e in ev if e["k"] in ("inject", "hop", "gate", "auth", "ctl_drop", "rot", "agent", "uart", "tamper", "ext_inject", "scenario", "end")]
        data = {"scenario": name, "title": spec["title"], "summary": spec["summary"], "cycles": spec["cycles"], "types": TYPES,
                "nodes": {str(k): {"key": v[0], "name": v[1], "x": v[2][0], "y": v[2][1]} for k, v in NODES.items()},
                "events": events, "uart": {str(k): [{"t": t, "text": s} for t, s in v] for k, v in ua.items()},
                "attestations": att, "latency": lat, "beats": beats(name, ev, att, ua),
                "manifest": {"issuer": doc["body"]["issuer"], "key_id": doc["body"]["key_id"], "alg": doc["body"]["alg"], "signature_bytes": len(doc["signature"]) // 2,
                             "body": doc["body"], "signature": doc["signature"], "signed_message": mf.canonical(doc["body"]).decode(), "vendor_public_key": vendor.public.hex()},
                "verifier_public_key": vk.public.hex()}
        (OUT / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")))
        index.append({"id": name, "title": spec["title"], "summary": spec["summary"], "cycles": spec["cycles"], "events": len(events),
                      "all_hw_sw_agree": all(a["agree"] and a["sw_reference"]["mac_matches_hw"] for a in att)})
        print(f"{name:8s} {len(events):5d} events, {len(att)} attestations, hw/sw agree={index[-1]['all_hw_sw_agree']}  ({time.time()-t0:.1f}s)")
    (OUT / "index.json").write_text(json.dumps({"scenarios": index, "verifier": {"alg": pqc.SIG_ALG, "kem": pqc.KEM_ALG, "verifier_key_id": vk.key_id(), "vendor_key_id": vendor.key_id()}}, indent=1))
    return index

if __name__ == "__main__":
    main(sys.argv[1:] or list(SCENARIOS))
