#!/bin/sh
# Astro Agent installer for macOS and Linux.
# Run:  curl -fsSL https://raw.githubusercontent.com/pvramkumar75/astro-agent/main/install.sh | sh
set -eu
REPO="pvramkumar75/astro-agent"
BRANCH="main"
HOME_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/astroagent"
APP="$HOME_DIR/app"
VENV="$HOME_DIR/venv"

say() { printf '  %s\n' "$*"; }

find_python() {
  for c in python3.14 python3.13 python3.12 python3.11 python3.10 python3 python; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys, venv; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
      echo "$c"; return 0
    fi
  done
  for c in /Library/Frameworks/Python.framework/Versions/Current/bin/python3 /usr/local/bin/python3 /opt/homebrew/bin/python3; do
    if [ -x "$c" ] && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then echo "$c"; return 0; fi
  done
  return 1
}

install_python() {
  say "Python 3.10 or newer was not found. Installing the latest Python..."
  case "$(uname -s)" in
    Darwin)
      version=$(curl -fsSL https://www.python.org/downloads/macos/ | sed -n 's/.*Latest Python 3 Release - Python \(3\.[0-9]*\.[0-9]*\).*/\1/p' | head -n 1)
      [ -n "$version" ] || { say "Could not find the latest Python version."; exit 1; }
      pkg="/tmp/python-$version-macos11.pkg"
      curl -fsSL "https://www.python.org/ftp/python/$version/python-$version-macos11.pkg" -o "$pkg"
      pkgutil --check-signature "$pkg" | grep -q "Python Software Foundation" || { say "Installer signature check failed."; exit 1; }
      say "Your Mac password is needed to install Python $version."
      sudo installer -pkg "$pkg" -target /
      rm -f "$pkg" ;;
    Linux)
      if command -v apt-get >/dev/null; then sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-pip
      elif command -v dnf >/dev/null; then sudo dnf install -y python3 python3-pip
      elif command -v pacman >/dev/null; then sudo pacman -S --noconfirm python python-pip
      elif command -v zypper >/dev/null; then sudo zypper install -y python3 python3-pip
      else say "Please install Python 3.10+ with your package manager and run this again."; exit 1; fi ;;
    *) say "Unsupported system."; exit 1 ;;
  esac
}

printf '\n  ✦ Astro Agent installer ✦\n\n'
PY=$(find_python) || { install_python; PY=$(find_python) || { say "Python could not be started."; exit 1; }; }
say "Using $($PY --version)"

mkdir -p "$HOME_DIR"
tmp=$(mktemp -d)
api=$(curl -fsSL -H "User-Agent: astroagent-installer" "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null || true)
zip_url=$(printf '%s' "$api" | grep -o '"browser_download_url": *"[^"]*AstroAgent_v[^"]*\.zip"' | sed 's/.*"\(https[^"]*\)"/\1/' | head -n 1)
sum_url=$(printf '%s' "$api" | grep -o '"browser_download_url": *"[^"]*SHA256SUMS\.txt"' | sed 's/.*"\(https[^"]*\)"/\1/' | head -n 1)
if [ -n "$zip_url" ] && [ -n "$sum_url" ]; then
  name=$(basename "$zip_url")
  say "Downloading Astro Agent ($name)..."
  curl -fsSL "$zip_url" -o "$tmp/$name"
  expected=$(curl -fsSL "$sum_url" | grep "$name" | awk '{print $1}' | tr 'A-F' 'a-f')
  if command -v sha256sum >/dev/null; then actual=$(sha256sum "$tmp/$name" | awk '{print $1}')
  else actual=$(shasum -a 256 "$tmp/$name" | awk '{print $1}'); fi
  [ -n "$expected" ] && [ "$expected" = "$actual" ] || { say "Checksum mismatch - the download was refused."; rm -rf "$tmp"; exit 1; }
  say "Checksum verified."
  (cd "$tmp" && "$PY" -c "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall('.')" "$name" && rm -f "$name")
else
  say "Downloading Astro Agent (latest code)..."
  curl -fsSL "https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz" | tar -xz -C "$tmp"
fi
pkill -f "$VENV/bin/python -m astroagent" 2>/dev/null || true
if [ -f "$APP/astroagent/data/rulebook.json.gz" ]; then cp "$APP/astroagent/data/rulebook.json.gz" "$tmp/rulebook.json.gz"; fi
rm -rf "$APP"
src=$(find "$tmp" -mindepth 1 -maxdepth 1 -type d | head -n 1)
mv "$src" "$APP"
if [ -f "$tmp/rulebook.json.gz" ]; then mv "$tmp/rulebook.json.gz" "$APP/astroagent/data/"; fi
rm -rf "$tmp"

say "Preparing a private Python environment..."
[ -x "$VENV/bin/python" ] || "$PY" -m venv "$VENV"
"$VENV/bin/python" -m pip install --upgrade pip --quiet --disable-pip-version-check
"$VENV/bin/python" -m pip install -r "$APP/requirements.txt" --quiet --disable-pip-version-check

mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/astroagent" <<EOF
#!/bin/sh
cd "$APP" && exec "$VENV/bin/python" -m astroagent "\$@"
EOF
chmod +x "$HOME/.local/bin/astroagent"

printf '\n  ✓ Astro Agent is installed. Start it any time with:  ~/.local/bin/astroagent\n'
printf '    On first start, load the Prediction ToolKit .xlsx in Settings.\n\n'
exec "$HOME/.local/bin/astroagent"
