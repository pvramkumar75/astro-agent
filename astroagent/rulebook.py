"""Turns the Prediction ToolKit workbook into the agent's built-in rule book."""
import gzip
import json
import re
from datetime import datetime
from pathlib import Path

from . import kp, paths, vault

BUILTIN = paths.PACKAGE / "data" / "rulebook.json.gz"
SEALED = paths.PACKAGE / "data" / "rulebook.sealed"

_PLANET_WORDS = {name.lower(): code for code, name in kp.NAMES.items() if code in kp.PLANETS}
_HOUSES = re.compile(r"^\s*((?:1[0-2]|[1-9])(?![\d])(?:\s*(?:,|&|\+|\band\b)\s*(?:1[0-2]|[1-9])(?![\d]))*)", re.I)

# Matters that are never turned into a personal prediction
_BLOCKED = re.compile(
    r"suicide|\brap(?:e|ed|ing)\b|eunuch|enunch|transgender|gender|miscarriage|abortion|"
    r"lowly|mind to commit|commit crime|criminal mind", re.I)
# Matters shown only in practitioner mode, because they need a trained reader
_PERSONAL = re.compile(r"illegal|sexual|premarital|live in partner|illicit|scandal|nuisance|smuggl|"
                       r"black-?mail|avoid predicting", re.I)
_PRACTITIONER = re.compile(
    r"\bdie[sd]?\b|\bdeath\b|danger to life|longevity|long life|ruined|insan|madness|\bmad\b|"
    r"retard|blind|\bdeaf\b|\bdumb\b|birth defect|special needs|mentally|imprison|\bjail\b|murder", re.I)


def sensitivity(*texts):
    joined = " ".join(str(t) for t in texts if t)
    if _BLOCKED.search(joined):
        return "blocked"
    if _PRACTITIONER.search(joined) or _PERSONAL.search(joined):
        return "practitioner"
    return None


def parse_condition(value):
    """Split a rule such as '3, 9, 12 + Mars' into houses, planets and a note."""
    text = re.sub(r"\s+", " ", str(value if value is not None else "")).strip()
    text = re.sub(r"^(?:1[0-2]|[1-9])\s*=\s*", "", text)
    if re.fullmatch(r"\d+\.0", text):
        text = text[:-2]
    match = _HOUSES.match(text)
    houses, rest = [], text
    if match:
        houses = sorted({int(n) for n in re.findall(r"\d+", match.group(1))})
        rest = text[match.end():]
    planets = []
    for word in re.findall(r"[A-Za-z]+", rest):
        code = _PLANET_WORDS.get(word.lower())
        if code and code not in planets:
            planets.append(code)
    note = rest.strip(" +,.&-")
    leftover = re.sub(r"(?i)\b(%s|and|or|with|influence|of|strong|fruitful|signs?)\b" % "|".join(_PLANET_WORDS), " ", note)
    return {"houses": houses, "planets": planets, "note": note,
            "conditional": bool(re.search(r"[A-Za-z0-9]{2,}", leftover)),
            "fruitful": "fruitful" in text.lower(), "text": text}


def _clean(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _number(value):
    text = _clean(value)
    return int(text) if text.isdigit() else None


def _planet(text):
    for word in re.findall(r"[A-Za-z]+", str(text).lower()):
        if word in _PLANET_WORDS:
            return _PLANET_WORDS[word]
        if word == "kethu":
            return "Ke"
    return None


# (star index, quarters covered) in the order used by the two star-wise sheets
def _star_rows():
    splits = {2: ((1,), (2, 3, 4)), 4: ((1, 2), (3, 4)), 6: ((1, 2, 3), (4,)),
              11: ((1,), (2, 3, 4)), 13: ((1, 2), (3, 4)), 15: ((1, 2, 3), (4,)),
              20: ((1,), (2, 3, 4)), 22: ((1, 2), (3, 4)), 24: ((1, 2, 3), (4,))}
    rows = []
    for star in range(27):
        for quarters in splits.get(star, ((1, 2, 3, 4),)):
            rows.append((star, quarters))
    return rows


def parse_workbook(source):
    """Read the toolkit (.xlsx path or file object) into a plain dictionary."""
    import openpyxl
    book = openpyxl.load_workbook(source, read_only=True, data_only=True)
    lookup = {name.strip().lower(): name for name in book.sheetnames}

    def rows(title):
        name = lookup.get(title.lower())
        if not name:
            return []
        return [[_clean(v) for v in row] for row in book[name].iter_rows(values_only=True)]

    def cell(row, i):
        return row[i] if i < len(row) else ""

    if "readyreckoner" not in lookup or "1500+rules" not in lookup:
        raise ValueError("This workbook is not the Prediction ToolKit: the "
                         "'ReadyReckoner' and '1500+Rules' sheets are required.")
    out = {"imported": datetime.now().isoformat(timespec="seconds")}

    matters = []
    for row in rows("ReadyReckoner")[1:]:
        category, name, primary, supporting = (cell(row, i) for i in range(4))
        if not name:
            continue
        cond = parse_condition(supporting)
        name = re.sub(r"\s*\(Mostly a [^)]*\)", "", name)
        matters.append({"id": "M%03d" % (len(matters) + 1), "category": category, "name": name,
                        "primary": _number(primary), "primary_text": primary, "rule": cond,
                        "sensitivity": sensitivity(name, supporting)})
    out["matters"] = matters

    job_rules = []
    for row in rows("JobRules")[1:]:
        number, event, primary, supporting = (cell(row, i) for i in range(4))
        if not event or not primary:
            continue
        job_rules.append({"id": "J%03d" % (len(job_rules) + 1),
                          "event": re.sub(r",?\s*(Smuggler|Kidnapper|Terrorist)", "", event),
                          "primary": _number(primary), "rule": parse_condition(supporting)})
    out["job_rules"] = job_rules

    cusp_rules = []
    for row in rows("1500+Rules")[1:]:
        number, house, connecting, promise = (cell(row, i) for i in range(4))
        house = _number(house)
        if not house or not promise:
            continue
        cond = parse_condition(connecting)
        cusp_rules.append({"id": "R%s" % (number or len(cusp_rules) + 1), "house": house,
                           "rule": cond, "promise": promise,
                           "sensitivity": sensitivity(promise, connecting)})
    out["cusp_rules"] = cusp_rules

    out["house_meaning"] = {str(_number(cell(r, 0))): cell(r, 1)
                            for r in rows("Houses Meaning")[1:] if _number(cell(r, 0))}
    placement = {}
    for row in rows("PlanetPositionSignification")[1:]:
        code, house = _planet(cell(row, 0)), _number(cell(row, 1))
        if code and house:
            placement.setdefault(code, {})[str(house)] = cell(row, 2)
    out["planet_in_house"] = placement
    out["planet_traits"] = {_planet(cell(r, 0)): {"nature": cell(r, 1), "traits": cell(r, 2)}
                            for r in rows("PlanetsCharacteristics")[1:] if _planet(cell(r, 0))}
    out["planet_health"] = {_planet(cell(r, 0)): cell(r, 1)
                            for r in rows("Health Impact by Planets") if _planet(cell(r, 0))}
    out["mindsets"] = {str(_number(cell(r, 0))): cell(r, 7)
                       for r in rows("249Mindsets") if _number(cell(r, 0))}

    for key, title, columns in (("star_professions", "Star-wise Professions", ("current", "classic")),
                                ("star_diseases", "StarwiseDiseases", ("parts", "diseases"))):
        table = [r for r in rows(title)[1:] if cell(r, 0)]
        out[key] = [{"star": star, "quarters": list(q), "label": cell(r, 0),
                     columns[0]: cell(r, 1), columns[1]: cell(r, 2)}
                    for (star, q), r in zip(_star_rows(), table)]

    education = {}
    for row in rows("HigherEducationStreams")[1:]:
        code, house = _planet(cell(row, 0)), _number(cell(row, 1))
        if code and house:
            education.setdefault(code, {})[str(house)] = cell(row, 2)
    out["higher_education"] = education

    looks, current = {}, None
    signs = {s.lower(): i for i, s in enumerate(kp.SIGNS)}
    for row in rows("Marriage Partner Looks"):
        head = cell(row, 0)
        if "7th csl" in head.lower():
            # The planet is named after the list of stars: "... Sun deposited in"
            found = re.findall(r"(?i)\b(%s)\b" % "|".join(_PLANET_WORDS), head)
            current = _PLANET_WORDS[found[-1].lower()] if found else None
        elif current and head.lower() in signs:
            looks.setdefault(current, {})[str(signs[head.lower()])] = cell(row, 1) or cell(row, 2)
    out["partner_looks"] = looks

    gems = {}
    gem_rows = rows("Gems Remedies")
    for row in gem_rows:
        label = cell(row, 0)
        code = _planet(label)
        if code and cell(row, 2).lower().startswith(("right ", "left ")):
            gems.setdefault(code, {}).update(stone=cell(row, 1), finger=cell(row, 2))
    for row in gem_rows:
        for code, data in gems.items():
            if cell(row, 0) == data["stone"] and cell(row, 1):
                data["traits"] = cell(row, 1)
    out["gems"] = gems
    out["gem_method"] = [cell(r, 1) for r in gem_rows[1:10] if cell(r, 1)]

    fortuna = {}
    house = 0
    for row in rows("Fortuna")[1:]:
        if cell(row, 1):
            house += 1
            fortuna[str(house)] = cell(row, 1)
    out["fortuna_house"] = fortuna

    numbers = rows("Numerology")
    birth, letters, compound = {}, {}, {}
    if numbers:
        headers = None
        for row in numbers:
            first = cell(row, 0)
            if first == "Birth Date":
                headers = row
            elif headers and _number(first) and cell(row, 1) and len(birth) < 9:
                birth[first] = {headers[i]: row[i] for i in range(1, len(headers)) if headers[i] and cell(row, i)}
            elif len(first) == 1 and first.isalpha() and _number(cell(row, 1)):
                letters[first.upper()] = _number(cell(row, 1))
            elif not first and _number(cell(row, 1)) and cell(row, 2) and _number(cell(row, 1)) >= 10:
                compound[cell(row, 1)] = cell(row, 2)
    out["numerology"] = {"birth": birth, "letters": letters, "compound": compound}

    vastu = {}
    for row in rows("Astro Planet Vastu")[1:]:
        code = _planet(cell(row, 0))
        if code:
            vastu[code] = {"direction": cell(row, 1), "benefic": cell(row, 2), "malefic": cell(row, 3)}
    out["vastu_planet"] = vastu

    remedy_rows = rows("Astro Vastu Remedies")
    out["vastu_remedies"] = [
        {"item": cell(r, 1), "effect": cell(r, 2), "direction": cell(r, 3), "placement": cell(r, 5),
         "planet": _planet(cell(r, 7)), "benefit": cell(r, 10)}
        for r in remedy_rows[1:] if cell(r, 1)]

    yantras = []
    for title in book.sheetnames:
        if "yantra" in title.lower():
            table = rows(title)
            notes = [cell(r, 0) for r in table[6:] if cell(r, 0)]
            yantras.append({"name": title.replace(" Yantra", "").strip(),
                            "grid": [r[:4] for r in table[1:6]], "notes": notes})
    out["yantras"] = yantras
    out["relationships"] = {str(_number(cell(r, 0))): cell(r, 1)
                            for r in rows("Relationship")[1:] if _number(cell(r, 0))}
    zodiac = rows("Zodiacs-Characteristics")
    out["zodiac"] = [{zodiac[0][i]: cell(r, i) for i in range(len(zodiac[0])) if zodiac[0][i]}
                     for r in zodiac[1:13]] if zodiac else []
    directions = rows("PlanetDirection")[1:]
    out["planet_direction"] = {_planet(cell(r, 0)): cell(r, 1) for r in directions if _planet(cell(r, 0))}
    book.close()
    out["counts"] = {"matters": len(matters), "cusp_rules": len(cusp_rules),
                     "job_rules": len(job_rules), "mindsets": len(out["mindsets"])}
    if not matters or not cusp_rules:
        raise ValueError("No rules could be read from this workbook.")
    return out


def pack(data):
    return gzip.compress(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9)


def unpack(blob):
    return json.loads(gzip.decompress(blob).decode("utf-8"))


_cache = {}


def user_file():
    return paths.home() / "rulebook.json.gz"


def load():
    """The user's own import wins over the rule book shipped with the app."""
    for source in (user_file(), BUILTIN):
        if source.exists():
            stamp = (str(source), source.stat().st_mtime_ns)
            if _cache.get("stamp") != stamp:
                _cache.update(stamp=stamp, data=unpack(source.read_bytes()),
                              origin="imported" if source == user_file() else "built-in")
            return _cache["data"]
    return None


def status():
    data = load()
    return {"loaded": bool(data), "origin": _cache.get("origin") if data else None,
            "counts": data.get("counts") if data else None,
            "locked": not data and SEALED.exists()}


def import_workbook(source):
    data = parse_workbook(source)
    user_file().write_bytes(pack(data))
    return data["counts"]


def unlock(passphrase, sealed=SEALED):
    blob = vault.open_sealed(Path(sealed).read_bytes(), passphrase)
    data = unpack(blob)
    user_file().write_bytes(blob)
    return data["counts"]
