"""Build the phone/laptop app and publish it to GitHub Pages (branch gh-pages).

  python tools/publish_app.py

Steps: raise __version__ in astroagent/__init__.py when you change the app (installed copies
then show "Update now"), commit and push, then run this. Only the built site is pushed to
gh-pages: it contains the LOCKED rule book, never the plain one.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from astroagent import __version__  # noqa: E402

REMOTE = "https://github.com/pvramkumar75/astro-agent.git"


def run(*args, cwd):
    subprocess.run(args, cwd=cwd, check=True)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        site = Path(tmp) / "site"
        run(sys.executable, str(ROOT / "tools" / "build_webapp.py"), str(site), cwd=ROOT)
        # publish the files byte for byte: no line-ending conversion (it corrupts binary data pieces)
        (site / ".gitattributes").write_text("* -text\n")
        run("git", "init", "-q", "-b", "gh-pages", cwd=site)
        run("git", "config", "core.autocrlf", "false", cwd=site)
        name = subprocess.run(["git", "config", "user.name"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        email = subprocess.run(["git", "config", "user.email"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        run("git", "config", "user.name", name or "astro-agent", cwd=site)
        run("git", "config", "user.email", email or "astro-agent@users.noreply.github.com", cwd=site)
        run("git", "add", "-A", cwd=site)
        run("git", "commit", "-q", "-m", "Astro Agent app %s" % __version__, cwd=site)
        run("git", "push", "-q", "--force", REMOTE, "gh-pages", cwd=site)
    print("Published app %s to the gh-pages branch." % __version__)
    print("It appears at https://pvramkumar75.github.io/astro-agent/ within a minute or two.")


if __name__ == "__main__":
    main()
