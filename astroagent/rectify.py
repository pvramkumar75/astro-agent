"""Birth-time rectification from life events (the toolkit's "BTR using Life Events").

For every candidate minute around the recorded time the chart is cast again, and each
known event is tested two ways:
  1. Promise  - the event's cusp sub lord, through its star lord, must connect to the
                event's houses (deposition counts most, ownership next, conjunction /
                opposition least).
  2. Period   - the Dasa, Bhukti and Antara lords running on the event date must
                signify the same houses.
Minutes that give the same twelve cusp sub lords form a band; bands are ranked by how
well they explain all the events together.
"""
from datetime import datetime, timedelta

from . import chart as charts
from . import dasha, kp, predict

# kind: (label, primary cusp, houses) - houses from the Ready Reckoner and Job Rules sheets
EVENTS = {
    "marriage": ("Marriage", 7, (2, 7, 11)),
    "child": ("Birth of a child", 5, (2, 5, 11)),
    "job": ("Got a job (first or new)", 6, (2, 6, 10, 11)),
    "promotion": ("Promotion or salary rise", 6, (2, 6, 10, 11)),
    "job_change": ("Change of job", 6, (5, 9)),
    "job_loss": ("Loss of job", 6, (5, 8, 12)),
    "business": ("Started a business or partnership", 7, (2, 7, 10, 11)),
    "house": ("Bought or built a house", 4, (2, 4, 11)),
    "vehicle": ("Bought a vehicle", 4, (4, 9, 10, 11)),
    "property_sale": ("Sold a property", 4, (3, 5, 10)),
    "education": ("Degree or higher studies", 9, (4, 9, 11)),
    "foreign": ("Foreign travel or move abroad", 12, (3, 9, 12)),
    "illness": ("Serious illness or hospital stay", 6, (1, 6, 8, 12)),
    "accident": ("Accident or surgery", 8, (1, 8, 12)),
    "separation": ("Separation or divorce", 7, (1, 6, 10)),
    "wealth": ("Wealthy, financially sound", 2, (2, 6, 11)),
    "health": ("Good health, active", 1, (1, 5, 11)),
    "father": ("Loss of father", 9, (3, 8, 10)),
    "mother": ("Loss of mother", 4, (3, 5, 10)),
}
WEIGHTS = {"Dasa": 0.2, "Bhukti": 0.4, "Antara": 0.4}


def event_date(text):
    """Accept YYYY-MM-DD, YYYY-MM (middle of the month) or YYYY (middle of the year).
    An empty date means "true for this person, date unknown"."""
    text = str(text or "").strip()
    if not text:
        return None
    if len(text) == 4 and text.isdigit():
        return datetime(int(text), 7, 1)
    for fmt, day in (("%Y-%m-%d", None), ("%Y-%m", 15)):
        try:
            value = datetime.strptime(text, fmt)
            return value.replace(day=day) if day else value
        except ValueError:
            continue
    raise ValueError("Use a date like 2003, 2003-05 or 2003-05-21, or leave it empty.")


def _promise(c, primary, houses):
    chain = predict.cusp_chain(c, primary)
    dep, own = set(chain["dep"]), set(chain["own"]) | (set(chain["agency"]) - set(chain["dep"]))
    branch = set(chain["branch_houses"])
    score = 0.0
    for h in houses:
        score += 3 if h in dep else 2 if h in own else 1 if h in branch else 0
    if chain["sl_retro"]:
        score *= 0.5
    return min(1.0, score / (2.0 * len(houses))), chain


def _period(c, jd, houses):
    lords = dasha.running(c, jd, 3)
    total, found = 0.0, []
    for level, period in zip(("Dasa", "Bhukti", "Antara"), lords):
        lord = period["lords"][-1]
        levels = c["planets"][lord]["levels"]
        best = min((int(levels[h]) for h in houses if h in levels), default=None)
        part = {1: 1.0, 2: 0.85, 3: 0.6, 4: 0.35}.get(best, 0.0)
        if predict.retro_gate(c, lord):
            part *= 0.5
        total += WEIGHTS[level] * part
        found.append({"level": level, "lord": lord, "signifies": best is not None})
    return total, found


def rectify(details, events, window=30, step=1.0):
    if not events:
        raise ValueError("Add at least three life events or facts.")
    if len(events) > 20:
        raise ValueError("Up to 20 events can be used.")
    window = max(2, min(int(window or 30), 120))
    step = 0.5 if float(step or 1) < 1 else 1.0
    tz = charts.zone(details["tz"])
    recorded = charts.parse_moment(details["date"], details["time"], details["tz"])
    tests = []
    for e in events:
        kind = e.get("kind")
        if kind not in EVENTS:
            raise ValueError("Unknown event type: %s" % kind)
        when = event_date(e.get("date"))
        if when is not None:
            when = when.replace(tzinfo=tz)
            if when <= recorded:
                raise ValueError("Every event must be after the birth date.")
        label, primary, houses = EVENTS[kind]
        tests.append({"kind": kind, "label": e.get("note") or label,
                      "date": when.strftime("%b %Y") if when else "no date",
                      "jd": charts.to_julian(when) if when else None, "primary": primary, "houses": houses})

    candidates = []
    steps = int(window / step)
    for n in range(-steps, steps + 1):
        moment = recorded + timedelta(minutes=n * step)
        c = charts.build(dict(details, date=moment.strftime("%Y-%m-%d"), time=moment.strftime("%H:%M:%S"),
                              kind="birth"))
        rows, score = [], 0.0
        for t in tests:
            promise, chain = _promise(c, t["primary"], t["houses"])
            if t["jd"] is None:  # a fact without a date: only the promise can be tested
                period, lords = None, []
                fit = promise
            else:
                period, lords = _period(c, t["jd"], t["houses"])
                fit = 0.6 * promise + 0.4 * period
            score += fit
            rows.append({"event": t["label"], "date": t["date"], "fit": round(fit, 2),
                         "promise": round(promise, 2), "period": None if period is None else round(period, 2),
                         "csl": chain["csl"], "sl": chain["sl"], "cusp": t["primary"],
                         "lords": lords})
        candidates.append({"time": moment.strftime("%H:%M:%S"), "date": moment.strftime("%Y-%m-%d"),
                           "offset": n * step, "score": round(score / len(tests), 3),
                           "lagna": "%s %s" % (c["cusps"][0]["sign_name"], kp.dms(c["cusps"][0]["deg"])),
                           "subs": [x["sub_lord"] for x in c["cusps"]], "events": rows})

    used = sorted({t["primary"] for t in tests} | {1})
    bands = []
    for cand in candidates:
        # minutes with the same Lagna sign and the same sub lords on the cusps the events use
        key = (cand["lagna"].split()[0], tuple(cand["subs"][h - 1] for h in used))
        if bands and bands[-1]["key"] == key:
            band = bands[-1]
            band["to"] = cand["time"]
            band["members"].append(cand)
        else:
            bands.append({"key": key, "from": cand["time"], "to": cand["time"], "members": [cand]})
    out = []
    for band in bands:
        best = max(band["members"], key=lambda m: (m["score"], -abs(m["offset"])))
        middle = band["members"][len(band["members"]) // 2]
        out.append({"from": band["from"], "to": band["to"], "score": best["score"],
                    "suggested": middle["time"], "date": middle["date"], "lagna": middle["lagna"],
                    "subs": middle["subs"], "events": middle["events"],
                    "contains_recorded": any(m["offset"] == 0 for m in band["members"])})
    ranked = sorted(out, key=lambda b: -b["score"])
    recorded_band = next(b for b in out if b["contains_recorded"])
    top = ranked[0]
    dated = sum(1 for t in tests if t["jd"] is not None)
    if len(tests) < 3:
        verdict = "Add at least three events: with fewer, many times fit equally well."
    elif dated < 2 and not top["contains_recorded"]:
        verdict = ("Your facts point to %s – %s, but other times may fit too. Add the dates of two or three "
                   "events (marriage, children, first job) to choose between them." % (top["from"], top["to"]))
    elif top["contains_recorded"]:
        verdict = "The recorded time already fits the events best."
    elif top["score"] - recorded_band["score"] < 0.05:
        verdict = "Several times fit about equally; add more events with exact dates to decide."
    else:
        verdict = "Times from %s to %s explain the events better than the recorded time." % (top["from"], top["to"])
    return {"recorded": recorded.strftime("%H:%M:%S"), "window": window, "step": step,
            "verdict": verdict, "bands": ranked, "timeline": out, "recorded_band": recorded_band,
            "cusps_used": used,
            "events": [{"label": t["label"], "date": t["date"], "houses": list(t["houses"]),
                        "cusp": t["primary"]} for t in tests]}


def event_types():
    return [{"kind": k, "label": v[0], "cusp": v[1], "houses": list(v[2])} for k, v in EVENTS.items()]
