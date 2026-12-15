"""HTTP service around the verifier.   uvicorn trustmesh.api:app --port 8080"""
from __future__ import annotations
import json, pathlib
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from . import appraise, manifest as mf, pqc

ROOT = pathlib.Path(__file__).resolve().parents[2]


class EvidenceIn(BaseModel):
    tile: int
    nonce: str
    measurement: str
    tag: str


def make_app(provision_path: pathlib.Path | None = None) -> FastAPI:
    prov = json.loads((provision_path or ROOT / "build" / "provision.json").read_text())
    vendor, verifier_key = pqc.SigKeyPair.generate(), pqc.SigKeyPair.generate()
    tiles = {int(k): {"name": v["name"], "firmware": v["firmware"], "measurement": v["measurement"]} for k, v in prov["tiles"].items()}
    doc = mf.build("trustmesh-vendor", tiles, vendor)
    keys = {int(k): bytes.fromhex(v["device_key"]) for k, v in prov["tiles"].items()}
    v = appraise.Verifier(verifier_key, mf.verify(doc, vendor.public), keys)
    app = FastAPI(title="TrustMesh Verifier", version="0.1.0", description="Appraises hardware attestation evidence and issues ML-DSA-65 signed tokens.")

    @app.get("/v1/health")
    def health(): return {"ok": True, "alg": pqc.SIG_ALG, "enrolled": sorted(keys)}

    @app.get("/v1/keys")
    def keys_(): return {"verifier_key_id": verifier_key.key_id(), "verifier_public_key": verifier_key.public.hex(), "vendor_key_id": vendor.key_id(), "alg": pqc.SIG_ALG}

    @app.get("/v1/manifest")
    def manifest(): return doc

    @app.post("/v1/nonce/{tile}")
    def nonce(tile: int):
        if tile not in keys: raise HTTPException(404, "tile not enrolled")
        return {"tile": tile, "nonce": v.issue_nonce(tile).hex()}

    @app.post("/v1/appraise")
    def appraise_(e: EvidenceIn):
        try: ev = appraise.Evidence(e.tile, bytes.fromhex(e.nonce), bytes.fromhex(e.measurement), bytes.fromhex(e.tag))
        except ValueError: raise HTTPException(400, "hex decode error")
        r = v.appraise(ev); return {"status": r.status, "reasons": r.reasons, "token": r.token}

    @app.post("/v1/revoke/tile/{tile}")
    def revoke(tile: int): v.revoke_tile(tile); return {"revoked": tile}

    app.state.verifier = v; app.state.verifier_key = verifier_key
    return app


app = make_app() if (ROOT / "build" / "provision.json").exists() else None
