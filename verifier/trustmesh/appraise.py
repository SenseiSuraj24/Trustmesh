"""Appraisal engine: turns hardware evidence into a signed, short-lived attestation token."""
from __future__ import annotations
import json, secrets, time
from dataclasses import dataclass, field
from . import manifest as mf, pqc, reference


@dataclass
class Evidence:
    tile: int
    nonce: bytes
    measurement: bytes
    tag: bytes


@dataclass
class Verdict:
    status: str                  # trusted | untrusted | unknown_tile | stale_nonce | bad_mac | revoked
    reasons: list[str]
    claims: dict = field(default_factory=dict)
    token: dict | None = None


class Verifier:
    TOKEN_TTL = 300

    def __init__(self, signing: pqc.SigKeyPair, manifest_body: dict, device_keys: dict[int, bytes], nonce_ttl: int = 60):
        self.signing, self.manifest, self.device_keys, self.nonce_ttl = signing, manifest_body, device_keys, nonce_ttl
        self._nonces: dict[bytes, tuple[int, float]] = {}
        self.revoked_tiles: set[int] = set(); self.revoked_measurements: set[str] = set()

    # --- challenge issuance (the remote-verifier path; the on-chip RoT draws its own nonces and forwards them with the evidence)
    def issue_nonce(self, tile: int, now: float | None = None) -> bytes:
        n = secrets.token_bytes(16); self._nonces[n] = (tile, time.time() if now is None else now); return n

    def accept_external_nonce(self, tile: int, nonce: bytes, now: float | None = None) -> None:
        self._nonces[nonce] = (tile, time.time() if now is None else now)

    def revoke_tile(self, tile: int): self.revoked_tiles.add(tile)
    def revoke_measurement(self, hexdigest: str): self.revoked_measurements.add(hexdigest)

    def appraise(self, ev: Evidence, now: float | None = None) -> Verdict:
        now = time.time() if now is None else now
        reasons: list[str] = []
        entry = self._nonces.pop(ev.nonce, None)           # single use: a replayed evidence bundle finds no nonce
        if entry is None or entry[0] != ev.tile or now - entry[1] > self.nonce_ttl:
            return Verdict("stale_nonce", ["nonce unknown, already used, for another tile, or expired (replay protection)"])
        key = self.device_keys.get(ev.tile); ref = self.manifest["tiles"].get(str(ev.tile))
        if key is None or ref is None:
            return Verdict("unknown_tile", [f"tile {ev.tile} is not enrolled"])
        if not reference.tags_equal(reference.mac_tag(key, ev.nonce, ev.tile, ev.measurement), ev.tag):
            return Verdict("bad_mac", ["MAC does not verify under the enrolled device key: evidence not produced by this device"])
        if ev.tile in self.revoked_tiles: return Verdict("revoked", ["tile revoked by operator"])
        m_hex = ev.measurement.hex()
        if m_hex in self.revoked_measurements: return Verdict("revoked", ["measurement is on the revocation list"])
        status = "trusted" if m_hex == ref["measurement"] else "untrusted"
        reasons.append("measurement matches the signed reference value" if status == "trusted"
                       else "measurement differs from the signed reference value: firmware image changed")
        claims = {"iss": "trustmesh-verifier", "sub": f"tile-{ev.tile}", "eat_nonce": ev.nonce.hex(), "iat": int(now), "exp": int(now) + self.TOKEN_TTL,
                  "status": status, "measurement": m_hex, "reference": ref["measurement"], "firmware": ref.get("firmware"),
                  "manifest_key_id": self.manifest["key_id"], "alg": pqc.SIG_ALG}
        body = mf.canonical(claims)
        return Verdict(status, reasons, claims, {"claims": claims, "signature": pqc.sign(self.signing.secret, body).hex()})


def verify_token(token: dict, public: bytes, now: float | None = None) -> dict:
    now = time.time() if now is None else now
    if not pqc.verify(public, mf.canonical(token["claims"]), bytes.fromhex(token["signature"])):
        raise ValueError("token signature invalid")
    if now > token["claims"]["exp"]:
        raise ValueError("token expired")
    return token["claims"]
