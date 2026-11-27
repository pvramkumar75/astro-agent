"""Where the agent keeps the user's own files."""
import os
import sys
from pathlib import Path

PACKAGE = Path(__file__).parent


def home():
    custom = os.environ.get("ASTROAGENT_HOME")
    if custom:
        base = Path(custom)
    elif sys.platform == "win32":
        base = Path(os.environ.get("APPDATA", Path.home())) / "AstroAgent"
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support" / "AstroAgent"
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "astroagent"
    base.mkdir(parents=True, exist_ok=True)
    return base


def reports():
    folder = home() / "reports"
    folder.mkdir(exist_ok=True)
    return folder
