import hashlib, json, pathlib, sys
import pytest
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "verifier"))
from trustmesh import appraise, manifest as mf, pqc, reference

KEY = hashlib.sha3_256(b"k").digest(); M = hashlib.sha3_256(b"fw").digest()

@pytest.fixture(scope="module")
def setup():
    vendor, vk = pqc.SigKeyPair.generate(), pqc.SigKeyPair.generate()
    doc = mf.build("t", {1: {"name": "cpu_a", "firmware": "fw", "measurement": M.hex()}}, vendor, now=1000)
    body = mf.verify(doc, vendor.public, now=1001)
    return vendor, vk, doc, body

def fresh(setup):
    vendor, vk, doc, body = setup
    return appraise.Verifier(vk, body, {1: KEY}), vk

def evidence(v, m=M, key=KEY, tile=1, now=1002):
    n = v.issue_nonce(tile, now=now)
    return appraise.Evidence(tile, n, m, reference.mac_tag(key, n, tile, m))

def test_trusted_token_verifies(setup):
    v, vk = fresh(setup); r = v.appraise(evidence(v), now=1003)
    assert r.status == "trusted"; claims = appraise.verify_token(r.token, vk.public, now=1004); assert claims["sub"] == "tile-1"

def test_modified_firmware_is_untrusted(setup):
    v, _ = fresh(setup); other = hashlib.sha3_256(b"evil").digest()
    assert v.appraise(evidence(v, m=other), now=1003).status == "untrusted"

def test_replay_is_rejected(setup):
    v, _ = fresh(setup); ev = evidence(v)
    assert v.appraise(ev, now=1003).status == "trusted"; assert v.appraise(ev, now=1004).status == "stale_nonce"

def test_expired_nonce_is_rejected(setup):
    v, _ = fresh(setup); ev = evidence(v, now=1000)
    assert v.appraise(ev, now=1000 + 61).status == "stale_nonce"

def test_wrong_device_key_is_bad_mac(setup):
    v, _ = fresh(setup); assert v.appraise(evidence(v, key=hashlib.sha3_256(b"x").digest()), now=1003).status == "bad_mac"

def test_nonce_bound_to_tile(setup):
    v, _ = fresh(setup); n = v.issue_nonce(1, now=1002)
    ev = appraise.Evidence(2, n, M, reference.mac_tag(KEY, n, 2, M)); assert v.appraise(ev, now=1003).status == "stale_nonce"

def test_revocation(setup):
    v, _ = fresh(setup); v.revoke_tile(1); assert v.appraise(evidence(v), now=1003).status == "revoked"
    v2, _ = fresh(setup); v2.revoke_measurement(M.hex()); assert v2.appraise(evidence(v2), now=1003).status == "revoked"

def test_token_forgery_and_expiry(setup):
    v, vk = fresh(setup); tok = v.appraise(evidence(v), now=1003).token
    forged = json.loads(json.dumps(tok)); forged["claims"]["status"] = "trusted"; forged["claims"]["measurement"] = "00" * 32
    with pytest.raises(ValueError): appraise.verify_token(forged, vk.public, now=1004)
    with pytest.raises(ValueError): appraise.verify_token(tok, vk.public, now=1003 + 301)
    other = pqc.SigKeyPair.generate()
    with pytest.raises(ValueError): appraise.verify_token(tok, other.public, now=1004)

def test_manifest_tamper_and_expiry(setup):
    vendor, _, doc, _ = setup
    bad = json.loads(json.dumps(doc)); bad["body"]["tiles"]["1"]["measurement"] = "00" * 32
    with pytest.raises(mf.ManifestError): mf.verify(bad, vendor.public, now=1001)
    with pytest.raises(mf.ManifestError): mf.verify(doc, vendor.public, now=10**12)
    with pytest.raises(mf.ManifestError): mf.verify(doc, pqc.SigKeyPair.generate().public, now=1001)

def test_kem_key_wrap_roundtrip_and_tamper():
    ek, dk = pqc.kem_keygen(); blob = pqc.wrap_key(ek, KEY, b"tile-1")
    assert pqc.unwrap_key(dk, blob) == KEY
    blob["wrapped"] = "00" + blob["wrapped"][2:]
    with pytest.raises(ValueError): pqc.unwrap_key(dk, blob)
    ek2, dk2 = pqc.kem_keygen()
    with pytest.raises(ValueError): pqc.unwrap_key(dk2, pqc.wrap_key(ek, KEY, b"c"))

def test_api_end_to_end():
    from fastapi.testclient import TestClient
    from trustmesh.api import make_app
    prov = ROOT / "build" / "provision.json"
    if not prov.exists(): pytest.skip("run tools/provision.py first")
    app = make_app(prov); c = TestClient(app); info = json.loads(prov.read_text())["tiles"]["1"]
    n = bytes.fromhex(c.post("/v1/nonce/1").json()["nonce"])
    m = bytes.fromhex(info["measurement"]); tag = reference.mac_tag(bytes.fromhex(info["device_key"]), n, 1, m)
    r = c.post("/v1/appraise", json={"tile": 1, "nonce": n.hex(), "measurement": m.hex(), "tag": tag.hex()}).json()
    assert r["status"] == "trusted" and r["token"]["signature"]
    assert c.post("/v1/appraise", json={"tile": 1, "nonce": n.hex(), "measurement": m.hex(), "tag": tag.hex()}).json()["status"] == "stale_nonce"
    assert c.post("/v1/nonce/9").status_code == 404
