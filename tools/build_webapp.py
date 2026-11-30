"""Assemble the installable app into a folder ready to publish (default: ./site).

  python tools/build_webapp.py [output_folder]

Adds the planet data, the LOCKED rule book and the city list to webapp/, and stamps the version.
The plain rule book is never copied: only astroagent/data/rulebook.sealed goes in.
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from astroagent import __version__  # noqa: E402


def places(dest):
    import geonamescache
    gc = geonamescache.GeonamesCache(min_city_population=500)
    countries = {code: c["name"] for code, c in gc.get_countries().items()}
    chosen = [c for c in gc.get_cities().values()
              if c["population"] >= 15000 or (c["countrycode"] == "IN" and c["population"] >= 1000)]
    zones = sorted({c["timezone"] for c in chosen})
    rows = []
    for c in sorted(chosen, key=lambda c: -c["population"]):
        alt = c.get("alternatenames") or []
        if isinstance(alt, str):
            alt = alt.split(",")
        # proper alternative spellings for bigger places (Vizag, Bangalore, Trivandrum, Bombay ...);
        # lower-case entries in GeoNames are machine transliterations and are skipped
        alt = sorted({a for a in alt if a.isascii() and a[:1].isupper() and 3 < len(a) < 30
                      and a.lower() != c["name"].lower()})[:15] \
            if c["population"] >= 50000 or c["countrycode"] == "IN" else []
        row = [c["name"], c["countrycode"], round(float(c["latitude"]), 4), round(float(c["longitude"]), 4),
               zones.index(c["timezone"]), c["population"]]
        if alt:
            row.append(alt)
        rows.append(row)
    used = {r[1] for r in rows}
    data = {"tz": zones, "countries": {k: v for k, v in countries.items() if k in used}, "c": rows}
    dest.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(rows)


def main(out):
    out = Path(out).resolve()
    if out == ROOT or ROOT in out.parents and out.name in ("astroagent", "webapp", "tools"):
        raise SystemExit("Refusing to build into a source folder.")
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / "webapp", out, ignore=shutil.ignore_patterns("package.json", "data"))
    (out / "data").mkdir()
    # the planet data goes out in 1 MB pieces: each downloads (and retries) on its own,
    # which survives the dropped connections common on phones
    blob = (ROOT / "astroagent" / "data" / "de440_1900_2100.bin").read_bytes()
    piece = 1 << 20
    parts = []
    (out / "data" / "eph").mkdir()
    for i in range(0, len(blob), piece):
        name = "eph/%02d.bin" % (i // piece)
        (out / "data" / name).write_bytes(blob[i:i + piece])
        parts.append(name)
    import hashlib
    (out / "data" / "eph.json").write_text(json.dumps({"size": len(blob), "parts": parts,
                                                        "sha256": hashlib.sha256(blob).hexdigest()}), encoding="utf-8")
    sealed = ROOT / "astroagent" / "data" / "rulebook.sealed"
    if not sealed.exists():
        raise SystemExit("astroagent/data/rulebook.sealed is missing (build it with tools/build_rulebook.py --seal).")
    shutil.copy2(sealed, out / "data")
    count = places(out / "data" / "places.json")
    for name in ("js/services.js", "sw.js"):
        path = out / name
        text = path.read_text(encoding="utf-8").replace("__VERSION__", __version__)
        text = text.replace('"data/de440_1900_2100.bin"', ", ".join('"data/%s"' % p for p in ["eph.json"] + parts))
        path.write_text(text, encoding="utf-8")
    # Stamp the version into every URL the app loads, so a browser's ordinary web cache can never
    # hand an old file to a new version (GitHub Pages lets browsers keep files for 10 minutes).
    v = "?v=" + __version__
    stamps = {
        "index.html": [('src="app.js"', 'src="app.js%s"' % v), ('href="app.css"', 'href="app.css%s"' % v)],
        "app.js": [('from "./js/services.js"', 'from "./js/services.js%s"' % v),
                   ('import("./js/systems.js")', 'import("./js/systems.js%s")' % v)],
        "js/systems.js": [('from "./classical.js"', 'from "./classical.js%s"' % v), ('from "./icons.js"', 'from "./icons.js%s"' % v)],
        "js/services.js": [('from "./astro.js"', 'from "./astro.js%s"' % v), ('from "./engine.js"', 'from "./engine.js%s"' % v),
                           ('from "./panchang.js"', 'from "./panchang.js%s"' % v),
                           ("`../data/${name}`", "`../data/${name}%s`" % v), ('"../report.css"', '"../report.css%s"' % v)],
        "js/engine.js": [('from "./astro.js"', 'from "./astro.js%s"' % v)],
        "js/panchang.js": [('from "./astro.js"', 'from "./astro.js%s"' % v)],
    }
    for name, pairs in stamps.items():
        path = out / name
        text = path.read_text(encoding="utf-8")
        for old, new in pairs:
            if old not in text:
                raise SystemExit("build_webapp: cannot stamp %s in %s" % (old, name))
            text = text.replace(old, new)
        path.write_text(text, encoding="utf-8")
    (out / "version.json").write_text(json.dumps({"version": __version__}), encoding="utf-8")
    (out / ".nojekyll").write_text("")
    leaked = [p for p in out.rglob("*") if p.name in ("rulebook.json.gz", "settings.json") or p.suffix in (".xlsx", ".xls")]
    if leaked:
        raise SystemExit("Refused: private files in the build: %s" % leaked)
    print("Built app %s into %s (%d places)" % (__version__, out, count))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT / "site")
