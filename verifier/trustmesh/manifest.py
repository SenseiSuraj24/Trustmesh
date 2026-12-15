"""Signed reference-integrity manifest (golden measurements), the supply-chain input to appraisal."""
from __future__ import annotations
import json, time
from . import pqc


def canonical(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()


def build(issuer: str, tiles: dict[int, dict], keypair: pqc.SigKeyPair, ttl_s: int = 365 * 86400, now: int | None = None) -> dict:
    now = int(time.time()) if now is None else now
    body = {"version": 1, "issuer": issuer, "key_id": keypair.key_id(), "alg": pqc.SIG_ALG, "iat": now, "not_after": now + ttl_s,
            "tiles": {str(k): v for k, v in tiles.items()}}
    return {"body": body, "signature": pqc.sign(keypair.secret, canonical(body)).hex()}


class ManifestError(Exception):
    pass


def verify(doc: dict, public: bytes, now: int | None = None) -> dict:
    now = int(time.time()) if now is None else now
    body = doc["body"]
    if not pqc.verify(public, canonical(body), bytes.fromhex(doc["signature"])):
        raise ManifestError("manifest signature invalid")
    if now > body["not_after"]:
        raise ManifestError("manifest expired")
    return body
