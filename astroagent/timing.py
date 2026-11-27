"""Ruling planets, birth-time check and the timing of events."""
import math
from datetime import timedelta, timezone

from . import chart as charts
from . import dasha, ephem, houses, kp, predict

# Priority order from the toolkit's Ruling Planets sheet
_SLOTS = (("Lagna sub lord", "lagna", "sub_lord"), ("Lagna star lord", "lagna", "star_lord"),
          ("Moon star lord", "moon", "star_lord"), ("Lagna sign lord", "lagna", "sign_lord"),
          ("Moon sub lord", "moon", "sub_lord"), ("Moon sign lord", "moon", "sign_lord"))


def _sun_equatorial(jd):
    t = ephem.centuries_tt(jd)
    lam = math.radians(ephem.longitude("Su", jd)) + ephem.nutation(t)[0]
    eps = houses.true_obliquity(jd)
    ra = math.degrees(math.atan2(math.sin(lam) * math.cos(eps), math.cos(lam))) % 360
    return ra, math.asin(math.sin(eps) * math.sin(lam))


def sunrise(moment, lat, lon):
    """Sunrise (Julian day) on the local calendar date of an aware datetime."""
    jd = charts.to_julian(moment.replace(hour=6, minute=0, second=0).astimezone(timezone.utc))
    for _ in range(4):
        ra, dec = _sun_equatorial(jd)
        phi = math.radians(lat)
        cos_h = (math.sin(math.radians(-0.833)) - math.sin(phi) * math.sin(dec)) / (math.cos(phi) * math.cos(dec))
        if abs(cos_h) > 1:
            return jd
        target = (ra - math.degrees(math.acos(cos_h))) % 360
        local = (houses.sidereal_time(jd) + lon) % 360
        jd += ((target - local + 180) % 360 - 180) / 360.98565
    return jd


def day_lord(chart):
    """The weekday lord, with the day starting at sunrise."""
    moment = charts.from_julian(chart["jd"]).astimezone(charts.zone(chart["details"]["tz"]))
    lat, lon = float(chart["details"]["lat"]), float(chart["details"]["lon"])
    weekday = moment.weekday()
    if chart["jd"] < sunrise(moment, lat, lon):
        weekday = (weekday - 1) % 7
    return kp.WEEKDAY_LORDS[weekday]


def ruling_planets(now, birth=None):
    """Ruling planets for the moment chart, filtered by the retrograde rules."""
    lagna, moon = now["cusps"][0], now["planets"]["Mo"]
    source = {"lagna": lagna, "moon": moon}
    slots = [{"slot": label, "planet": source[where][field]} for label, where, field in _SLOTS]
    slots.append({"slot": "Day lord", "planet": day_lord(now)})
    ordered = []
    for s in slots:
        if s["planet"] not in [o["planet"] for o in ordered]:
            ordered.append({"planet": s["planet"], "via": s["slot"]})
    for base in list(ordered):
        data = now["planets"][base["planet"]]
        for link, key in (("conjunct", "conj"), ("opposed to", "opp")):
            for other in data[key]:
                if other not in [o["planet"] for o in ordered]:
                    ordered.append({"planet": other, "via": "%s %s" % (link, kp.NAMES[base["planet"]])})
    for item in ordered:
        p = item["planet"]
        star = now["planets"][p]["star_lord"]
        retro_now = predict.is_retro(now, p)
        item.update(accepted=True, reason="")
        if predict.is_retro(now, star):
            item.update(accepted=False, reason="in the star of retrograde %s" % kp.NAMES[star])
        elif retro_now and birth is not None and not predict.is_retro(birth, p):
            item.update(accepted=False, reason="retrograde now but direct at birth")
        elif retro_now:
            item["reason"] = "retrograde, but in a direct star"
    return {"slots": slots, "planets": ordered,
            "accepted": [i["planet"] for i in ordered if i["accepted"]],
            "moment": now["moment"], "place": now["details"].get("place", "")}


def birth_time_check(birth, now):
    """Toolkit BTR test: at least four ruling planets should match."""
    def seven(c):
        lagna, moon = c["cusps"][0], c["planets"]["Mo"]
        return [lagna["sign_lord"], lagna["star_lord"], lagna["sub_lord"],
                moon["sign_lord"], moon["star_lord"], moon["sub_lord"], day_lord(c)]

    a, b = seven(birth), seven(now)
    remaining = list(b)
    matched = []
    for p in a:
        if p in remaining:
            remaining.remove(p)
            matched.append(p)
    return {"birth": a, "now": b, "matched": matched, "passes": len(matched) >= 4}


def _segments(sign_lords, star_lords):
    """Zodiac stretches whose sign lord and star lord are both fruitful."""
    out = []
    for sign in range(12):
        if kp.SIGN_LORDS[sign] not in sign_lords:
            continue
        for star in range(27):
            if kp.DASHA_ORDER[star % 9] not in star_lords:
                continue
            lo = max(sign * 30.0, star * kp.STAR_SPAN)
            hi = min((sign + 1) * 30.0, (star + 1) * kp.STAR_SPAN)
            if hi - lo > 1e-6:
                out.append({"sign": sign, "star": star, "from": lo, "to": hi,
                            "sign_lord": kp.SIGN_LORDS[sign], "star_lord": kp.DASHA_ORDER[star % 9]})
    return out


def _inside(lon, segments):
    return next((s for s in segments if s["from"] <= lon % 360 < s["to"]), None)


def time_of_event(birth, now, book, matter, base=1, limit=5):
    """Work through the toolkit's Time of Event sheet for one matter."""
    rp = ruling_planets(now, birth)
    wanted = {predict.rotate(h, base) for h in matter["rule"]["houses"]}
    wanted.add(predict.rotate(matter["primary"], base))
    against = set() if predict.is_adverse(matter) else \
        {predict.rotate(h, base) for h in predict.negators(book, matter)} - wanted
    scores = {p: predict.planet_score(birth, p, wanted, against) for p in kp.PLANETS}
    fruitful = [p for p in rp["accepted"] if scores[p] > 0]
    result = {"matter": matter["name"], "houses": sorted(wanted), "ruling": rp, "fruitful": fruitful,
              "stars": [], "dates": [], "window": "", "running": []}
    tz = charts.zone(now["details"]["tz"])
    chain = dasha.running(birth, now["jd"], 3)
    result["running"] = [{"level": dasha.LEVEL_NAMES[i], "lord": p["lords"][-1],
                          "supports": scores[p["lords"][-1]] > 0,
                          "end": dasha.date_text(p["end"], tz)} for i, p in enumerate(chain)]
    if not fruitful:
        result["window"] = "No ruling planet currently signifies this matter. Try again at a later moment."
        return result
    segments = _segments(set(fruitful), set(fruitful)) or _segments(set(kp.PLANETS), set(fruitful))

    def rank(s):
        return -(scores[s["star_lord"]] * 2 + scores[s["sign_lord"]]
                 - fruitful.index(s["star_lord"]))

    segments.sort(key=rank)
    result["stars"] = [{"sign": kp.SIGNS[s["sign"]], "star": kp.STARS[s["star"]],
                        "star_lord": s["star_lord"], "from": kp.dms(s["from"] % 30),
                        "to": kp.dms(s["to"] - s["sign"] * 30)} for s in segments[:8]]
    moon_ok = now["planets"]["Mo"]["star_lord"] in fruitful
    sun_ok = now["planets"]["Su"]["star_lord"] in fruitful
    if moon_ok and sun_ok:
        window, days = "Within 24 hours, when the Lagna crosses the most fruitful star.", 2
    elif moon_ok:
        window, days = "Possibly within 30 days (with some doubt).", 30
    elif sun_ok:
        window, days = "Within 30 days.", 30
    else:
        window, days = "After 30 days and within one year.", 365
    mahadasha_ok = all(r["supports"] for r in result["running"][:2])
    result["window"] = window if mahadasha_ok else \
        window + " Note: the running Dasa and Bhukti do not both permit the event, so check the periods first."

    ayan_now = now["ayanamsa"]
    lat, lon = float(now["details"]["lat"]), float(now["details"]["lon"])
    best = segments[0]
    first_day = 31 if days == 365 else 0
    start = charts.from_julian(now["jd"]).astimezone(tz).replace(hour=0, minute=0, second=0, microsecond=0)
    for offset in range(first_day, days + 1):
        day = start + timedelta(days=offset)
        noon = charts.to_julian((day + timedelta(hours=12)).astimezone(timezone.utc))
        sun = (ephem.longitude("Su", noon) - ayan_now) % 360
        if days > 2 and kp.sub_chain(sun)[0] not in fruitful:
            continue
        moment = None
        for quarter in range(0, 96 * 15):
            when = day + timedelta(minutes=quarter)
            if when.minute % 4:
                continue
            jd = charts.to_julian(when.astimezone(timezone.utc))
            if jd <= now["jd"] or jd >= charts.to_julian((day + timedelta(days=1)).astimezone(timezone.utc)):
                continue
            if when.minute == 0 or moment is None:
                moon = (ephem.longitude("Mo", jd) - ayan_now) % 360
                if kp.sub_chain(moon)[0] not in fruitful:
                    continue
                moment = moon
            tropical = houses.ascendant((houses.sidereal_time(jd) + lon) % 360, lat, houses.true_obliquity(jd))
            lagna = (tropical - ayan_now) % 360
            if _inside(lagna, [best]):
                active = dasha.running(birth, jd, 3)
                if len(active) < 3:
                    break
                retro = [kp.NAMES[p] for p in fruitful
                         if p not in kp.NODES + ("Su", "Mo") and ephem.speed(p, jd) < 0
                         and not predict.is_retro(birth, p)]
                if retro:
                    break
                result["dates"].append({"when": when.strftime("%d %b %Y, %I:%M %p"),
                                        "lagna": "%s %s" % (kp.SIGNS[best["sign"]], kp.STARS[best["star"]]),
                                        "periods": [p["lords"][-1] for p in active],
                                        "supported": all(scores[p["lords"][-1]] > 0 for p in active[:2])})
                break
        if len(result["dates"]) >= limit:
            break
    return result
