"""Hard-code the toolkit rules into the app.

  python tools/build_rulebook.py "Prediction ToolKit.xlsx"            -> built into the app
  python tools/build_rulebook.py "Prediction ToolKit.xlsx" --seal     -> passphrase protected

The plain file (astroagent/data/rulebook.json.gz) is ignored by git so that
course material is not published by accident.
"""
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from astroagent import rulebook, vault  # noqa: E402


def main(argv):
    if not argv:
        raise SystemExit(__doc__)
    data = rulebook.parse_workbook(argv[0])
    blob = rulebook.pack(data)
    if "--seal" in argv:
        phrase = os.environ.get("ASTROAGENT_PASSPHRASE") or getpass.getpass("Passphrase for friends: ")
        if sum(ch.isalnum() for ch in phrase) < 16:
            raise SystemExit("Use a passphrase of at least 16 characters.")
        rulebook.SEALED.write_bytes(vault.seal(blob, phrase))
        print("Wrote", rulebook.SEALED)
    else:
        rulebook.BUILTIN.write_bytes(blob)
        print("Wrote", rulebook.BUILTIN)
    print(data["counts"])


if __name__ == "__main__":
    main(sys.argv[1:])
