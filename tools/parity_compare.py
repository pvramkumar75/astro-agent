"""Run both engines and report every difference (numbers within a tiny tolerance)."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOL = 1e-6  # degrees / days


def run(cmd):
    out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit(out.stderr)
    return json.loads(out.stdout)


def norm(v):
    """Python tuples/sets vs JS arrays, int-keyed dicts vs string keys."""
    if isinstance(v, dict):
        return {str(k): norm(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [norm(x) for x in v]
    return v


diffs = []


def compare(a, b, where):
    if isinstance(a, float) or isinstance(b, float):
        if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and abs(a - b) <= TOL:
            return
        if a != b:
            diffs.append((where, a, b))
        return
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                diffs.append((where + "." + k, a.get(k, "<missing>"), b.get(k, "<missing>")))
            else:
                compare(a[k], b[k], where + "." + k)
        return
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            diffs.append((where + " (length)", len(a), len(b)))
        for i, (x, y) in enumerate(zip(a, b)):
            compare(x, y, "%s[%d]" % (where, i))
        return
    if a != b:
        diffs.append((where, a, b))


py = norm(run([sys.executable, "tools/parity_py.py"]))
js = norm(run(["node", "tools/parity_js.mjs"]))
compare(py, js, "")
print("cases:", ", ".join(k for k in py))
print("differences:", len(diffs))
for where, a, b in diffs[:60]:
    print("  %s\n     python: %s\n     js:     %s" % (where, str(a)[:200], str(b)[:200]))
