"""Everything the interface needs for one person, assembled in one place."""
from datetime import datetime, timezone

from . import chart as charts
from . import dasha, extras, kp, predict, rulebook, svg


def now_jd():
    return charts.to_julian(datetime.now(timezone.utc))


def moment_chart(details, query=None):
    """The question-time chart: now, at the querist's (or astrologer's) place."""
    query = query or {}
    place = {k: query.get(k) or details.get(k) for k in ("tz", "lat", "lon", "place")}
    local = datetime.now(charts.zone(place["tz"]))
    data = dict(place, date=query.get("date") or local.strftime("%Y-%m-%d"),
                time=query.get("time") or local.strftime("%H:%M:%S"), kind="time", name="Question time")
    if query.get("horary_number"):
        data.update(kind="horary", horary_number=query["horary_number"])
    return charts.build(data)


def analyse(details, options=None):
    options = options or {}
    chart = charts.build(details)
    jd = now_jd()
    tz = charts.zone(details["tz"])
    practitioner = bool(options.get("practitioner"))
    relation = int(options.get("relation") or 1)
    if not 1 <= relation <= 12:
        relation = 1
    moment = moment_chart(details, options.get("query"))
    result = {"chart": chart, "svg": svg.draw(chart),
              "dashas": dasha.table(chart, jd),
              "mahadashas": [dasha.export(p, tz) for p in dasha.mahadashas(chart)],
              "running": [dasha.export(p, tz) for p in dasha.running(chart, max(jd, chart["jd"]))],
              "today_jd": jd, "pattern": predict.pattern(chart),
              "untenanted": extras.untenanted(chart), "punarpoo": extras.punarpoo(chart),
              "names": kp.NAMES, "rulebook": rulebook.status()}
    book = rulebook.load()
    if not book:
        return result
    result["matters"] = predict.all_matters(chart, book, practitioner, relation, details.get("gender"))
    result["cusp_readings"] = [predict.cusp_reading(chart, book, h, practitioner) for h in range(1, 13)]
    result["profile"] = extras.profile(chart, book)
    result["career"] = extras.career(chart, book)
    result["education"] = extras.education(chart, book)
    result["partner"] = extras.partner(chart, book)
    result["health"] = extras.health(chart, book)
    result["fortuna"] = extras.fortuna(chart, book, jd)
    result["remedies"] = extras.remedies(chart, moment, book)
    result["numerology"] = extras.numerology(details.get("name", ""), details["date"], book)
    result["house_meaning"] = book["house_meaning"]
    if practitioner:
        result["longevity"] = extras.longevity(chart)
    return result
