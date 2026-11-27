"""Passphrase protection for a bundled rule book (standard library only).

PBKDF2-SHA256 derives two keys.  The data is encrypted with an HMAC-SHA256
counter-mode key stream and authenticated with HMAC-SHA256 (encrypt-then-MAC).
"""
import hashlib
import hmac
import os

MAGIC = b"AVLT1"
ROUNDS = 600_000


def _keys(passphrase, salt):
    # forgive capital letters, spaces and dashes: "ABCD EFGH" == "abcd-efgh"
    phrase = "".join(ch for ch in passphrase.lower() if ch.isalnum())
    raw = hashlib.pbkdf2_hmac("sha256", phrase.encode("utf-8"), salt, ROUNDS, 64)
    return raw[:32], raw[32:]


def _stream(key, data):
    out = bytearray(len(data))
    base = hmac.new(key, digestmod=hashlib.sha256)
    for block in range(0, len(data), 32):
        h = base.copy()
        h.update((block // 32).to_bytes(8, "big"))
        pad = h.digest()
        chunk = data[block:block + 32]
        out[block:block + len(chunk)] = (int.from_bytes(chunk, "big")
                                         ^ int.from_bytes(pad[:len(chunk)], "big")).to_bytes(len(chunk), "big")
    return bytes(out)


def seal(data, passphrase):
    salt = os.urandom(16)
    enc_key, mac_key = _keys(passphrase, salt)
    body = MAGIC + salt + _stream(enc_key, data)
    return body + hmac.new(mac_key, body, hashlib.sha256).digest()


def open_sealed(blob, passphrase):
    if blob[:5] != MAGIC or len(blob) < 53:
        raise ValueError("The protected rule book file is damaged.")
    body, tag = blob[:-32], blob[-32:]
    enc_key, mac_key = _keys(passphrase, body[5:21])
    if not hmac.compare_digest(tag, hmac.new(mac_key, body, hashlib.sha256).digest()):
        raise ValueError("Wrong passphrase. Check it with the person who shared Astro Agent with you.")
    return _stream(enc_key, body[21:])
