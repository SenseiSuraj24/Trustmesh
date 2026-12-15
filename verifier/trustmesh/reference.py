"""Software reference model of the hardware attestation datapath (golden model for co-simulation).

Hardware (rtl/attest_agent.v):
    M   = SHA3-256(IMEM image, all IMEM_WORDS words, little-endian, zero padded)
    tag = SHA3-256(key[32] || nonce[16] || id[4, little-endian] || M[32])
Both are byte-for-byte what the RTL computes; tests/test_cosim.py checks that on every simulated run.
"""
from __future__ import annotations
import hashlib, hmac

IMEM_WORDS = 512


def measure(words: list[int], imem_words: int = IMEM_WORDS) -> bytes:
    padded = list(words) + [0] * (imem_words - len(words))
    return hashlib.sha3_256(b"".join(w.to_bytes(4, "little") for w in padded)).digest()


def mac_tag(key: bytes, nonce: bytes, tile_id: int, measurement: bytes) -> bytes:
    assert len(key) == 32 and len(nonce) == 16 and len(measurement) == 32
    return hashlib.sha3_256(key + nonce + tile_id.to_bytes(4, "little") + measurement).digest()


def tags_equal(a: bytes, b: bytes) -> bool:
    return hmac.compare_digest(a, b)


def word_hex_to_bytes(h: str) -> bytes:
    """The RTL prints 256/128-bit values as big-endian hex of a little-endian-packed register; convert to the byte stream order."""
    return int(h, 16).to_bytes(len(h) // 2, "little")
