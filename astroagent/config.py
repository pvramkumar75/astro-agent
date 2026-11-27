"""Saved settings and API keys (encrypted with Windows DPAPI where available)."""
import base64
import json
import os
import sys

from . import paths


def _dpapi(data, protect):
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]

    buffer = ctypes.create_string_buffer(data, len(data))
    source = Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))
    result = Blob()
    function = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    if not function(ctypes.byref(source), None, None, None, None, 0, ctypes.byref(result)):
        raise OSError("Windows could not %s the saved key" % ("protect" if protect else "read"))
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(result.data)


def protect(secret):
    raw = secret.encode("utf-8")
    if sys.platform == "win32":
        return "dpapi:" + base64.b64encode(_dpapi(raw, True)).decode()
    return "file:" + base64.b64encode(raw).decode()


def reveal(stored):
    try:
        scheme, _, body = stored.partition(":")
        raw = base64.b64decode(body)
        if scheme == "dpapi":
            raw = _dpapi(raw, False)
        return raw.decode("utf-8")
    except Exception:
        return ""


def _file():
    return paths.home() / "settings.json"


def load():
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    data.setdefault("provider", "")
    data.setdefault("language", "English")
    data.setdefault("providers", {})
    return data


def save(data):
    target = _file()
    temp = target.with_suffix(".tmp")
    handle = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(handle, "w", encoding="utf-8") as out:
        json.dump(data, out, indent=2)
    os.replace(temp, target)


def update(provider, model=None, key=None, base_url=None, language=None, remove_key=False, active=True):
    data = load()
    if language:
        data["language"] = language
    if provider is not None:
        if active:
            data["provider"] = provider
        if provider:
            entry = data["providers"].setdefault(provider, {})
            if model is not None:
                entry["model"] = model.strip()
            if base_url is not None and provider == "custom":
                # A saved key must never follow a changed address
                if base_url.strip().rstrip("/") != entry.get("base_url", "") and not key:
                    entry.pop("key", None)
                entry["base_url"] = base_url.strip().rstrip("/")
            if key:
                entry["key"] = protect(key.strip())
            if remove_key:
                entry.pop("key", None)
    save(data)
