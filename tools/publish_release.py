"""Publish a release that the installer and the in-app "Update now" button install.

  python tools/publish_release.py            # build ZIP, check, checksum, create GitHub release v<VERSION>
  python tools/publish_release.py --dry-run  # build and checksum only

Steps: bump __version__ in astroagent/__init__.py, commit and push, then run this.
The ZIP is made from committed files only (git archive), so the ToolKit and the
rules built from it can never be included. Needs the GitHub CLI (gh) signed in.
"""
import hashlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from astroagent import __version__  # noqa: E402

PRIVATE = re.compile(r"\.(xlsx|xls|pdf|jpe?g|png)$|rulebook\.json|\.env$|settings\.json$", re.I)


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def main():
    dry = "--dry-run" in sys.argv
    tag = "v" + __version__
    if not dry:
        if git("status", "--porcelain").strip():
            sys.exit("Uncommitted changes - commit and push before publishing.")
        git("fetch", "-q", "origin")
        if git("rev-parse", "HEAD").strip() != git("rev-parse", "origin/main").strip():
            sys.exit("The current commit is not on GitHub yet - run: git push")
        if tag in git("tag", "--list", tag):
            sys.exit("%s already exists - bump __version__ in astroagent/__init__.py first." % tag)
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    zip_path = dist / ("AstroAgent_%s.zip" % tag)
    subprocess.run(["git", "archive", "--format=zip", "--prefix=AstroAgent/", "-o", str(zip_path), "HEAD"],
                   cwd=ROOT, check=True)
    with zipfile.ZipFile(zip_path) as archive:
        leaked = [n for n in archive.namelist() if PRIVATE.search(n)]
    if leaked:
        zip_path.unlink()
        sys.exit("Refused: private files would be published: %s" % ", ".join(leaked))
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest().upper()
    sums = dist / "SHA256SUMS.txt"
    sums.write_text("%s  %s\n" % (digest, zip_path.name), encoding="ascii")
    print("Built %s  SHA-256 %s" % (zip_path.name, digest))
    if dry:
        return
    notes = ("Astro Agent %s\n\nInstall or update (Windows PowerShell):\n\n```powershell\n"
             "irm https://raw.githubusercontent.com/pvramkumar75/astro-agent/main/install.ps1 | iex\n```\n\n"
             "Already installed? Press **Update now** in the agent, or run `astroagent update`." % tag)
    subprocess.run(["gh", "release", "create", tag, str(zip_path), str(sums), "--title", "Astro Agent " + tag,
                    "--notes", notes, "--target", "main"], cwd=ROOT, check=True)
    print("Published", tag)


if __name__ == "__main__":
    main()
