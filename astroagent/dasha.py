"""Vimshottari Dasa - Bhukti - Antara - Sukshma periods."""
from . import chart as charts
from . import kp

YEAR_DAYS = 365.2425
LEVEL_NAMES = ("Dasa", "Bhukti", "Antara", "Sukshma")


def mahadashas(chart):
    moon = chart["planets"]["Mo"]["lon"]
    position = moon / kp.STAR_SPAN
    first = int(position) % 9
    elapsed = position - int(position)
    start = chart["jd"] - elapsed * kp.DASHA_YEARS[kp.DASHA_ORDER[first]] * YEAR_DAYS
    periods = []
    for step in range(10):
        lord = kp.DASHA_ORDER[(first + step) % 9]
        end = start + kp.DASHA_YEARS[lord] * YEAR_DAYS
        periods.append({"lords": [lord], "start": start, "end": end})
        start = end
    return periods


def children(period):
    """The nine sub-periods of any period."""
    parent = period["lords"][-1]
    first = kp.DASHA_ORDER.index(parent)
    start = period["start"]
    length = period["end"] - period["start"]
    out = []
    for step in range(9):
        lord = kp.DASHA_ORDER[(first + step) % 9]
        end = start + length * kp.DASHA_YEARS[lord] / 120.0
        out.append({"lords": period["lords"] + [lord], "start": start, "end": end})
        start = end
    return out


def walk(chart, depth, start_jd, end_jd):
    """All periods of the given depth that overlap a date window."""
    def visit(period):
        if period["end"] <= start_jd or period["start"] >= end_jd:
            return
        if len(period["lords"]) == depth:
            yield period
            return
        for child in children(period):
            yield from visit(child)

    for md in mahadashas(chart):
        yield from visit(md)


def running(chart, jd, depth=4):
    """The chain of periods operating at a moment: [Dasa, Bhukti, Antara, Sukshma]."""
    chain = []
    options = mahadashas(chart)
    for _ in range(depth):
        match = next((p for p in options if p["start"] <= jd < p["end"]), None)
        if not match:
            break
        chain.append(match)
        options = children(match)
    return chain


def date_text(jd, tz=None):
    moment = charts.from_julian(jd)
    if tz is not None:
        moment = moment.astimezone(tz)
    return moment.strftime("%d %b %Y")


def export(period, tz=None):
    return {"lords": period["lords"], "start": date_text(period["start"], tz),
            "end": date_text(period["end"], tz), "start_jd": period["start"], "end_jd": period["end"]}


def table(chart, from_jd, count=18):
    """Bhuktis (with their Antaras) starting from the running one."""
    tz = charts.zone(chart["details"]["tz"])
    start = max(from_jd, chart["jd"])
    out = []
    for bhukti in walk(chart, 2, start, start + 120 * YEAR_DAYS):
        entry = export(bhukti, tz)
        entry["antaras"] = [export(a, tz) for a in children(bhukti)]
        out.append(entry)
        if len(out) >= count:
            break
    return out
