"""KP chart construction: cusps, planets, significations, aspects, strength."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from . import ephem, houses, kp

SUN_ORB = 6 + 40 / 60.0
ORB = 3 + 20 / 60.0
IMPROVING = (1, 2, 3, 6, 10, 11)
ASPECTS = (0, 30, 45, 60, 90, 120, 135, 150, 180)
ASPECT_NATURE = {0: "Malefic", 30: "Benefic", 45: "Malefic", 60: "Benefic", 90: "Malefic",
                 120: "Benefic", 135: "Malefic", 150: "", 180: "Malefic"}
J2000_UTC = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)


def orb(planet):
    return SUN_ORB if planet == "Su" else ORB


def to_julian(moment):
    return ephem.J2000 + (moment - J2000_UTC).total_seconds() / 86400.0


def from_julian(jd):
    return J2000_UTC + timedelta(days=jd - ephem.J2000)


def zone(tz):
    """tz is an IANA name ('Asia/Kolkata') or a fixed offset ('+05:30')."""
    text = str(tz or "").strip()
    if text and text[0] in "+-":
        sign = -1 if text[0] == "-" else 1
        hh, _, mm = text[1:].partition(":")
        return timezone(sign * timedelta(hours=int(hh), minutes=int(mm or 0)))
    try:
        return ZoneInfo(text)
    except Exception:
        raise ValueError("Unknown time zone: %r. Use a name like Asia/Kolkata or an offset like +05:30." % tz)


def parse_moment(date, time, tz):
    parts = [int(p) for p in str(time).split(":")]
    while len(parts) < 3:
        parts.append(0)
    y, m, d = (int(p) for p in str(date).split("-"))
    return datetime(y, m, d, parts[0], parts[1], parts[2], tzinfo=zone(tz))


def separation(a, b):
    return abs((a - b + 180) % 360 - 180)


def house_of(lon, cusps, planet_orb):
    """House a point gives results for.

    The point belongs to the last cusp behind it, unless the next cusp lies in
    the same sign and within the orb.  A cusp in the next sign never counts.
    """
    current = min(range(12), key=lambda i: (lon - cusps[i]) % 360)
    following = (current + 1) % 12
    ahead = (cusps[following] - lon) % 360
    if ahead <= planet_orb and int(cusps[following] / 30) == int(lon / 30):
        return following + 1
    return current + 1


def _wall_between(a, b, cusps):
    gap = (b - a + 180) % 360 - 180
    lo = a if gap >= 0 else b
    return any(0 < (c - lo) % 360 < abs(gap) for c in cusps)


def build(details):
    """Build a complete KP chart from a dictionary of birth / query details."""
    kind = details.get("kind") or "birth"
    moment = parse_moment(details["date"], details["time"], details["tz"])
    if not 1900 <= moment.year <= 2099:
        raise ValueError("Dates from 1900 to 2099 are supported.")
    lat, lon = float(details["lat"]), float(details["lon"])
    if not (-90 < lat < 90 and -180 <= lon <= 180):
        raise ValueError("Latitude or longitude is out of range.")
    jd = to_julian(moment.astimezone(timezone.utc))
    ayan = kp.ayanamsa(jd)
    t = ephem.centuries_tt(jd)
    dpsi = ephem.nutation(t)[0] * 180 / 3.141592653589793

    horary_number = None
    if kind == "horary":
        horary_number = int(details.get("horary_number") or 0)
        if not 1 <= horary_number <= 249:
            raise ValueError("A KP horary number must be between 1 and 249.")
        start = kp.horary_table()[horary_number - 1]["from"] + 2e-5
        eps = houses.true_obliquity(jd)
        ramc = houses.ramc_for_ascendant((start + ayan + dpsi) % 360, lat, eps)
        tropical, note = houses.cusps_from_ramc(ramc, lat, eps)
    else:
        tropical, note = houses.tropical_cusps(jd, lat, lon)
    cusp_lons = [(c - dpsi - ayan) % 360 for c in tropical]

    positions = {}
    for p in kp.PLANETS + kp.OUTER:
        if p == "Ra":
            positions[p] = (ephem.mean_node(jd) - ayan) % 360
        elif p == "Ke":
            positions[p] = (positions["Ra"] + 180) % 360
        else:
            positions[p] = (ephem.longitude(p, jd) - ayan) % 360

    planets = {}
    for p in kp.PLANETS + kp.OUTER:
        info = kp.describe(positions[p])
        info["retro"] = p not in kp.NODES + ("Su", "Mo") and ephem.speed(p, jd) < 0
        info["house"] = house_of(positions[p], cusp_lons, orb(p))
        info["name"] = kp.NAMES[p]
        planets[p] = info

    cusps = []
    for i, value in enumerate(cusp_lons):
        info = kp.describe(value)
        info["house"] = i + 1
        cusps.append(info)

    fortuna = kp.describe(cusp_lons[0] + positions["Mo"] - positions["Su"])
    fortuna["house"] = house_of(fortuna["lon"], cusp_lons, ORB)

    chart = {"details": dict(details, kind=kind), "moment": moment.isoformat(), "jd": jd,
             "ayanamsa": ayan, "horary_number": horary_number, "note": note,
             "planets": planets, "cusps": cusps, "fortuna": fortuna}
    _analyse(chart, cusp_lons)
    return chart


def _analyse(chart, cusps):
    planets = chart["planets"]
    for p in kp.PLANETS:
        planets[p]["owns"] = [i + 1 for i, c in enumerate(chart["cusps"]) if c["sign_lord"] == p]

    for p in kp.PLANETS:
        me = planets[p]
        conj, opp = [], []
        for q in kp.PLANETS:
            if q == p:
                continue
            other = planets[q]["lon"]
            if (int(me["lon"] / 30) == int(other / 30) and separation(me["lon"], other) <= orb(q)
                    and not _wall_between(me["lon"], other, cusps)):
                conj.append(q)
            mirrored = (other + 180) % 360
            if (int(me["lon"] / 30) == int(mirrored / 30) and separation(me["lon"], mirrored) <= orb(q)
                    and not _wall_between(me["lon"], mirrored, cusps)):
                opp.append(q)
        me["conj"], me["opp"] = conj, opp

    # Rahu and Ketu always oppose; a planet with one node opposes the other
    for node, partner in (("Ra", "Ke"), ("Ke", "Ra")):
        if partner not in planets[node]["opp"]:
            planets[node]["opp"].append(partner)
        for q in planets[partner]["conj"]:
            if q != node and q not in planets[node]["opp"]:
                planets[node]["opp"].append(q)
    for p in kp.PLANETS:
        for node, partner in (("Ra", "Ke"), ("Ke", "Ra")):
            if p not in kp.NODES and node in planets[p]["conj"] and partner not in planets[p]["opp"]:
                planets[p]["opp"].append(partner)

    def dep_own(names):
        dep = sorted({planets[n]["house"] for n in names})
        own = sorted({h for n in names for h in planets[n]["owns"]})
        return {"planets": list(names), "dep": dep, "own": own}

    for p in kp.PLANETS:
        me = planets[p]
        table = {"star": dep_own([me["star_lord"]]), "sub": dep_own([me["sub_lord"]]),
                 "conj": dep_own(me["conj"]), "opp": dep_own(me["opp"]), "self": dep_own([p])}
        me["signification"] = table
        levels = {}
        outer = [table[k] for k in ("star", "sub", "conj", "opp")]
        for h in range(1, 13):
            if any(h in part["dep"] for part in outer):
                levels[h] = 1
            elif h == me["house"]:
                levels[h] = 2
            elif any(h in part["own"] for part in outer):
                levels[h] = 3
            elif h in me["owns"]:
                levels[h] = 4
        me["levels"] = levels
        star = planets[me["star_lord"]]
        me["abcd"] = {"A": [star["house"]], "B": [me["house"]], "C": star["owns"], "D": me["owns"]}
        me["nature"] = "Benefic" if planets[me["sub_lord"]]["house"] in IMPROVING else "Malefic"
        me["tenants"] = [q for q in kp.PLANETS if planets[q]["star_lord"] == p]
        me["untenanted"] = not me["tenants"]
        if p in kp.NODES:
            agents = [q for q in me["conj"] + me["opp"] if q not in kp.NODES]
            agents += [me["star_lord"], me["sign_lord"]]
            me["agents"] = [q for i, q in enumerate(agents) if q != p and q not in agents[:i]]

    chart["house_abcd"] = []
    for h in range(1, 13):
        occupants = [p for p in kp.PLANETS if planets[p]["house"] == h]
        owner = chart["cusps"][h - 1]["sign_lord"]
        chart["house_abcd"].append({
            "house": h,
            "A": [p for p in kp.PLANETS if planets[p]["star_lord"] in occupants],
            "B": occupants,
            "C": [p for p in kp.PLANETS if planets[p]["star_lord"] == owner],
            "D": [owner]})

    chart["aspects"] = {
        p: {str(a): [q for q in kp.PLANETS if q != p
                     and abs(separation(planets[p]["lon"], planets[q]["lon"]) - a) <= orb(q)]
            for a in ASPECTS}
        for p in kp.PLANETS}

    # Strongest planet: count of houses touched, weighted Star > Sub > Conj > Opp > Deposit
    weights = {"star": 5, "sub": 4, "conj": 3, "opp": 2, "self": 1}
    ranking = []
    for p in kp.PLANETS:
        table = planets[p]["signification"]
        active = [k for k in weights if table[k]["planets"]]
        score = sum(weights[k] * len(set(table[k]["dep"] + table[k]["own"])) for k in active)
        ranking.append({"planet": p, "score": score, "channels": len(active)})
    ranking.sort(key=lambda r: (-r["channels"], -r["score"]))
    chart["strength"] = ranking

    # Houses that cause trouble for the ascendant's modality
    lagna = chart["cusps"][0]["sign"]
    badhaka = 11 if lagna in kp.MOVABLE else 9 if lagna in kp.FIXED else 7
    chart["maraka_houses"] = [2, 7]
    chart["badhaka_house"] = badhaka
