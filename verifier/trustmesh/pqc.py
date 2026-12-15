"""Post-quantum primitives (NIST FIPS 203 / 204) used on the software side of TrustMesh.

ML-DSA-65 signs reference-measurement manifests and attestation tokens. ML-KEM-768 wraps device keys during provisioning.
Implementation note: this uses pure-Python reference libraries (dilithium-py, kyber-py). They are correct but NOT constant-time and
not hardened; a production verifier would call liboqs or a vendor-validated module. The hardware datapath itself is symmetric
(SHA-3); the repository does not implement ML-KEM / ML-DSA / NTT in RTL.
"""
from __future__ import annotations
import hashlib
from dataclasses import dataclass
from dilithium_py.ml_dsa import ML_DSA_65
from kyber_py.ml_kem import ML_KEM_768

SIG_ALG = "ML-DSA-65"
KEM_ALG = "ML-KEM-768"


@dataclass(frozen=True)
class SigKeyPair:
    public: bytes
    secret: bytes

    @staticmethod
    def generate() -> "SigKeyPair":
        pk, sk = ML_DSA_65.keygen()
        return SigKeyPair(pk, sk)

    def key_id(self) -> str:
        return hashlib.sha3_256(self.public).hexdigest()[:16]


def sign(secret: bytes, message: bytes) -> bytes:
    return ML_DSA_65.sign(secret, message)


def verify(public: bytes, message: bytes, signature: bytes) -> bool:
    try:
        return bool(ML_DSA_65.verify(public, message, signature))
    except Exception:
        return False


def kem_keygen() -> tuple[bytes, bytes]:
    return ML_KEM_768.keygen()


def _stream(secret: bytes, context: bytes, n: int) -> bytes:
    return hashlib.shake_256(b"TrustMesh/wrap/v1" + context + secret).digest(n)


def wrap_key(recipient_ek: bytes, device_key: bytes, context: bytes) -> dict:
    """KEM-DEM: ML-KEM-768 encapsulation, then the device key is masked with SHAKE-256(shared secret) and authenticated."""
    shared, ct = ML_KEM_768.encaps(recipient_ek)
    masked = bytes(a ^ b for a, b in zip(device_key, _stream(shared, context, len(device_key))))
    mac = hashlib.sha3_256(b"mac" + shared + context + masked).digest()
    return {"kem": KEM_ALG, "ct": ct.hex(), "wrapped": masked.hex(), "mac": mac.hex(), "context": context.hex()}


def unwrap_key(recipient_dk: bytes, blob: dict) -> bytes:
    ctx = bytes.fromhex(blob["context"]); masked = bytes.fromhex(blob["wrapped"])
    shared = ML_KEM_768.decaps(recipient_dk, bytes.fromhex(blob["ct"]))
    if hashlib.sha3_256(b"mac" + shared + ctx + masked).digest().hex() != blob["mac"]:
        raise ValueError("wrapped key failed authentication")
    return bytes(a ^ b for a, b in zip(masked, _stream(shared, ctx, len(masked))))
