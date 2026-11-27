"""Tells the user when a newer Astro Agent release exists, and installs it on request.

One anonymous request to GitHub's public releases page every few hours; nothing about the
user or this computer is sent.  Setting: update_check (on by default).
"""
import json
import re
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

from . import __version__, config

REPO = "pvramkumar75/astro-agent"
LATEST = "https://api.github.com/repos/%s/releases/latest" % REPO
INSTALLER = "https://raw.githubusercontent.com/%s/main/install.ps1" % REPO
EVERY = 6 * 3600
ROOT = Path(__file__).resolve().parents[1]

_state = {"available": None, "checked": 0.0}
_lock = threading.Lock()


def parts(version):
    return tuple(int(x) for x in re.findall(r"\d+", version or "")[:3]) or (0,)


def newer(tag, current=__version__):
    return parts(tag) > parts(current)


def enabled():
    return config.load().get("update_check", True)


def developer_copy():
    """A git checkout is updated with git, never overwritten by the installer."""
    return (ROOT / ".git").exists()


def check(force=False):
    """Ask GitHub for the latest release (cached for six hours unless forced)."""
    with _lock:
        if not force and time.time() - _state["checked"] < EVERY:
            return _state["available"]
        _state["checked"] = time.time()
    try:
        request = urllib.request.Request(LATEST, headers={"User-Agent": "astroagent-update-check",
                                                          "Accept": "application/vnd.github+json"})
        from .ai import _context
        with urllib.request.urlopen(request, timeout=15, context=_context()) as response:
            data = json.loads(response.read())
        tag = str(data.get("tag_name") or "")
        found = {"version": tag.lstrip("v"), "url": str(data.get("html_url") or ""),
                 "notes": str(data.get("body") or "")[:600]} if newer(tag) else None
        with _lock:
            _state["available"] = found
    except Exception:
        pass  # offline or rate limited: keep the last answer
    return _state["available"]


def status():
    return {"current": __version__, "available": _state["available"] if enabled() else None,
            "enabled": enabled(), "developer": developer_copy()}


def start_background():
    def loop():
        time.sleep(15)
        while True:
            if enabled():
                check()
            time.sleep(600)

    threading.Thread(target=loop, daemon=True).start()


def update_command():
    if sys.platform == "win32":
        return ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
                "$env:ASTROAGENT_UPDATING='1'; irm '%s' | iex; Read-Host 'Press Enter to close'" % INSTALLER]
    return ["sh", "-c", "curl -fsSL https://raw.githubusercontent.com/%s/main/install.sh | sh" % REPO]


def run_update():
    """Open the installer in its own window (the user pressed Update now)."""
    if developer_copy():
        raise ValueError("This is the developer copy (a git folder). Update it with:  git pull")
    flags = getattr(subprocess, "CREATE_NEW_CONSOLE", 0)
    subprocess.Popen(update_command(), cwd=str(Path.home()), creationflags=flags)
