"""Profile, remedies, numerology, Fortuna, Punarpoo and other toolkit studies."""
from datetime import timedelta, timezone

from . import chart as charts
from . import ephem, kp, predict


def punarpoo(chart):
    """Punarpoo dosha (Saturn - Moon) and its cancellations."""
    p = chart["planets"]
    sat, moon, sun = p["Sa"], p["Mo"], p["Su"]
    gap = charts.separation(sat["lon"], moon["lon"])
    same_sign = sat["sign"] == moon["sign"] and sat["house"] == moon["house"]
    formed = []
    if "Mo" in (sat["star_lord"], sat["sub_lord"]):
        formed.append("Saturn is in the Moon's star or sub")
    if "Sa" in (moon["star_lord"], moon["sub_lord"]):
        formed.append("Moon is in Saturn's star or sub")
    if gap <= charts.ORB and same_sign:
        formed.append("Saturn and Moon are conjunct")
    if abs(gap - 180) <= charts.ORB:
        formed.append("Saturn and Moon oppose each other")
    cancelled = []
    if formed:
        for other, name in (("Sa", "Saturn"), ("Mo", "Moon")):
            if other in (sun["star_lord"], sun["sub_lord"]):
                cancelled.append("Sun is in %s's star or sub" % name)
            if "Su" in (p[other]["star_lord"], p[other]["sub_lord"]):
                cancelled.append("%s is in the Sun's star or sub" % name)
            d = charts.separation(sun["lon"], p[other]["lon"])
            if d <= charts.SUN_ORB and sun["sign"] == p[other]["sign"]:
                cancelled.append("Sun is conjunct %s" % name)
            if abs(d - 180) <= charts.SUN_ORB:
                cancelled.append("Sun opposes %s" % name)
        host = sun["star_lord"]
        if host not in ("Sa", "Mo") and any(host in p[x]["conj"] for x in ("Sa", "Mo")):
            cancelled.append("The Sun's star lord is close to the Moon or Saturn")
        near = [q for x in ("Sa", "Mo") for q in p[x]["conj"] if p[q]["star_lord"] == "Su"]
        if near:
            cancelled.append("A planet near the Moon or Saturn is in the Sun's star")
    active = bool(formed) and not cancelled
    if active:
        summary = ("Punarpoo dosha is present: the toolkit reads marriage as likely after age 33, "
                   "provided the 7th cusp sub lord promises it.")
    elif formed:
        summary = "Punarpoo dosha forms but is cancelled."
    else:
        summary = "No Punarpoo dosha."
    return {"present": active, "formed": formed, "cancelled": cancelled, "summary": summary}


def _star_row(table, point):
    for row in table:
        if row["star"] == point["star"] and point["pada"] in row["quarters"]:
            return row
    return None


def profile(chart, book):
    planets, cusps = chart["planets"], chart["cusps"]
    lagna, moon = cusps[0], planets["Mo"]
    third = cusps[2]["sub_lord"]
    number = kp.horary_number_of(planets[third]["lon"])
    strongest = chart["strength"][0]["planet"]

    def placement(code):
        return {"planet": code, "house": planets[code]["house"],
                "text": book["planet_in_house"].get(code, {}).get(str(planets[code]["house"]), "")}

    return {
        "lagna": {"sign": lagna["sign_name"], "star": lagna["star_name"], "sub_lord": lagna["sub_lord"],
                  "zodiac": book["zodiac"][lagna["sign"]] if book["zodiac"] else {}},
        "temperament": {"planet": lagna["sub_lord"], **book["planet_traits"].get(lagna["sub_lord"], {})},
        "moon": {"sign": moon["sign_name"], "star": moon["star_name"], "pada": moon["pada"]},
        "mindset": {"planet": third, "number": number, "text": book["mindsets"].get(str(number), "")},
        "strongest": {"planet": strongest,
                      "houses": sorted(planets[strongest]["levels"])},
        "placements": [placement(c) for c in kp.PLANETS if book["planet_in_house"].get(c)],
    }


def career(chart, book):
    chain = predict.cusp_chain(chart, 10)
    csl = chart["planets"][chain["csl"]]
    direct = set(chain["dep"] + chain["own"])
    matches = []
    for rule in book["job_rules"]:
        if rule["primary"] != 10 or not rule["event"].lower().startswith("nature of job"):
            continue
        wanted = set(rule["rule"]["houses"])
        if wanted and wanted <= direct:
            matches.append({"id": rule["id"], "text": rule["event"].split(":", 1)[-1].strip(),
                            "decides": bool(wanted & set(chain["dep"]))})
    matches.sort(key=lambda m: not m["decides"])
    kind = {0: "movable", 1: "fixed", 2: "common"}[chart["cusps"][9]["sign"] % 3]
    row = _star_row(book["star_professions"], csl)
    return {"csl": chain["csl"], "nature": matches, "mobility": kind,
            "star": row["label"] if row else "", "star_professions": row["current"] if row else ""}


def education(chart, book):
    chain = predict.cusp_chain(chart, 9)
    house = chart["planets"][chain["sl"]]["house"]
    return {"csl": chain["csl"], "sl": chain["sl"], "house": house,
            "streams": book["higher_education"].get(chain["sl"], {}).get(str(house), "")}


def partner(chart, book):
    chain = predict.cusp_chain(chart, 7)
    sign = chart["planets"][chain["sl"]]["sign"]
    return {"csl": chain["csl"], "sl": chain["sl"], "sign": kp.SIGNS[sign],
            "description": book["partner_looks"].get(chain["sl"], {}).get(str(sign), "")}


def health(chart, book):
    chain = predict.cusp_chain(chart, 6)
    point = chart["planets"][chain["csl"]]
    row = _star_row(book["star_diseases"], point)
    watch = []
    for code in (chain["csl"], chain["sl"]):
        if code not in [w["planet"] for w in watch]:
            watch.append({"planet": code, "areas": book["planet_health"].get(code, "")})
    return {"csl": chain["csl"], "sl": chain["sl"], "star": row["label"] if row else "",
            "body_parts": row["parts"] if row else "", "tendencies": row["diseases"] if row else "",
            "planets": watch}


def longevity(chart):
    """Practitioner mode only: the toolkit's three-band longevity indicator."""
    sub = chart["cusps"][0]["sub_lord"]
    sl = chart["planets"][sub]["star_lord"]
    signified = predict.houses_of(chart, sl)
    maraka = bool(signified & set(chart["maraka_houses"]))
    badhaka = chart["badhaka_house"] in signified
    band = "Short band (under 33 years)" if maraka and badhaka else \
        "Middle band (33 to 66 years)" if maraka or badhaka else "Long band (above 66 years)"
    return {"sub_lord": sub, "star_lord": sl, "maraka": maraka, "badhaka": badhaka, "band": band,
            "care": "This is a coarse textbook indicator, never a statement about when anyone will die. "
                    "Weigh the whole chart and never use it to alarm someone."}


def fortuna(chart, book, from_jd, days=60):
    point = chart["fortuna"]
    lord = point["star_lord"]
    stars = {i for i in range(27) if kp.DASHA_ORDER[i % 9] == lord}
    tz = charts.zone(chart["details"]["tz"])
    start = charts.from_julian(from_jd).astimezone(tz).replace(hour=12, minute=0, second=0, microsecond=0)
    upcoming = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        jd = charts.to_julian(day.astimezone(timezone.utc))
        ayan = kp.ayanamsa(jd)
        sun = int(((ephem.longitude("Su", jd) - ayan) % 360) / kp.STAR_SPAN)
        moon = int(((ephem.longitude("Mo", jd) - ayan) % 360) / kp.STAR_SPAN)
        own = point["star"]
        rating = 0
        if sun == own and moon == own:
            rating = 5
        elif sun == own and moon in stars:
            rating = 4
        elif moon == own and sun in stars:
            rating = 3
        elif sun in stars and moon in stars:
            rating = 2
        elif moon == own:
            rating = 1
        if rating:
            upcoming.append({"date": day.strftime("%d %b %Y"), "stars": rating})
    return {"sign": point["sign_name"], "degree": kp.dms(point["deg"]), "house": point["house"],
            "star": point["star_name"], "star_lord": lord,
            "advice": book["fortuna_house"].get(str(point["house"]), ""), "days": upcoming}


def _benefic(chart, planet):
    """Sub lord supports 1, 2, 3, 10, 11 and the ABCD table avoids 6, 8, 12."""
    data = chart["planets"][planet]
    abcd = {h for part in data["abcd"].values() for h in part}
    return bool(predict.houses_of(chart, data["sub_lord"]) & {1, 2, 3, 10, 11}) and not abcd & {6, 8, 12}


def remedies(birth, query, book):
    natal = [p for p in kp.PLANETS if _benefic(birth, p)]
    horary = []
    for house in (1, 11):
        csl = query["cusps"][house - 1]["sub_lord"]
        if _benefic(query, csl) and csl not in horary:
            horary.append(csl)
    chosen = [p for p in horary if p in natal]
    gems = [{"planet": p, **book["gems"].get(p, {})} for p in chosen]
    weak = [p for p in kp.PLANETS if birth["planets"][p]["nature"] == "Malefic"]
    support = natal or [birth["strength"][0]["planet"]]
    vastu = []
    for p in support[:3]:
        info = book["vastu_planet"].get(p, {})
        items = [r for r in book["vastu_remedies"] if r["planet"] == p][:3]
        if info or items:
            vastu.append({"planet": p, "direction": info.get("direction", ""), "items": items})
    return {"natal_benefics": natal, "horary_benefics": horary, "gems": gems,
            "gem_note": "" if gems else
            "No planet passed both the birth-chart and question-chart tests, so the toolkit "
            "method does not recommend a gemstone from this moment.",
            "malefic": weak, "vastu": vastu, "yantras": book["yantras"]}


def _digit_root(n):
    while n > 9:
        n = sum(int(d) for d in str(n))
    return n


def numerology(name, date, book):
    table = book["numerology"]
    y, m, d = (int(x) for x in date.split("-"))
    birth = _digit_root(d)
    destiny = _digit_root(sum(int(c) for c in "%02d%02d%04d" % (d, m, y)))
    total = sum(table["letters"].get(c, 0) for c in (name or "").upper())
    compound = total
    while compound > 52:
        compound = sum(int(c) for c in str(compound))
    return {"birth_number": birth, "destiny_number": destiny,
            "birth": table["birth"].get(str(birth), {}), "destiny": table["birth"].get(str(destiny), {}),
            "name_total": total, "name_number": _digit_root(total) if total else 0,
            "compound": compound, "compound_text": table["compound"].get(str(compound), "")}


def untenanted(chart):
    out = []
    for p in kp.PLANETS:
        data = chart["planets"][p]
        if data["untenanted"]:
            out.append({"planet": p,
                        "in_sub": [q for q in kp.PLANETS if chart["planets"][q]["sub_lord"] == p],
                        "conjunct": data["conj"], "opposed": data["opp"], "nature": data["nature"]})
    return out


def quantum(query, expected):
    """Quantum astrology: share of an expected quantity from the question time."""
    moon = query["planets"]["Mo"]
    lord = query["planets"][moon["star_lord"]]
    percent = min(100.0, (moon["deg"] + lord["deg"]) / 60.0 * 100.0)
    return {"percent": round(percent, 2), "expected": expected,
            "indicated": round(expected * percent / 100.0, 2)}
