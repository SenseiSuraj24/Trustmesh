"""RTL <-> software co-simulation: run each scenario in the Verilog simulator and compare against the Python reference and verifier."""
import json, pathlib, shutil, subprocess, sys
import pytest
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "verifier")); sys.path.insert(0, str(ROOT / "tools"))
pytestmark = pytest.mark.skipif(shutil.which("iverilog") is None, reason="iverilog not installed")
import make_trace as mt

@pytest.fixture(scope="module")
def runs():
    V, vk, vendor, doc, prov = mt.build_verifier(); out = {}
    for name in ("normal", "tamper", "revoke", "forged"):
        ev = mt.run(name, mt.SCENARIOS[name]["cycles"]); out[name] = (ev, mt.attestations(ev, V, vk, prov), mt.uartmod.uart(ev))
    return out

def lines(u, t): return [s for _, s in u.get(t, [])]

def test_hardware_matches_software_reference(runs):
    for name, (_, att, _) in runs.items():
        assert att, name
        for a in att:
            assert a["sw_reference"]["mac_matches_hw"], f"{name}: RTL MAC differs from Python"
            assert a["agree"], f"{name}: hardware decision differs from verifier"
            assert a["verifier"]["replay_status"] == "stale_nonce"

def test_normal_grants_cpu_a_only(runs):
    ev, att, u = runs["normal"]
    assert att[0]["hw_decision"] == "pass" and att[0]["sw_reference"]["measurement_equals_golden"]
    assert lines(u, 1) == ["T1 DENIED", "T1 OK"]            # refused until attested, then accepted
    assert lines(u, 4) == ["T4 DENIED"]                       # never enrolled
    assert not any(e["k"] == "gate" and e["src"] == 4 and e["ok"] for e in ev)

def test_single_bit_flip_in_dormant_memory_fails_attestation(runs):
    ev, att, u = runs["tamper"]
    assert att[0]["hw_decision"] == "fail" and att[0]["why_code"] == 1 and not att[0]["sw_reference"]["measurement_equals_golden"]
    assert lines(u, 1) == ["T1 DENIED"]                       # the program itself runs fine; only the gate refuses it
    assert not any(e["k"] == "gate" and e["src"] == 1 and e["ok"] for e in ev)

def test_revoke_then_reattest(runs):
    ev, att, u = runs["revoke"]
    assert lines(u, 1) == ["T1 DENIED", "T1 OK", "T1 DENIED", "T1 OK"]
    assert [a["hw_decision"] for a in att] == ["pass", "pass"]
    assert att[0]["nonce"] != att[1]["nonce"]                  # fresh nonce per challenge

def test_forged_control_packet_and_direct_write_rejected(runs):
    ev, att, u = runs["forged"]
    drops = [e for e in ev if e["k"] == "ctl_drop"]; assert len(drops) == 1 and drops[0]["src"] == 6
    inj = [e for e in ev if e["k"] == "ext_inject"]; assert all(e["stamped_src"] == 6 for e in inj) and inj[0]["claimed_src"] == 0
    assert lines(u, 4) == ["T4 DENIED"]
    assert not any(e["k"] == "gate" and e["src"] == 6 and e["ok"] for e in ev)
    assert not any(e["k"] == "auth" and e["target"] == 4 for e in ev)
