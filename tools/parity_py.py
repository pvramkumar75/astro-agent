"""Dump the Python engine's results for tools/parity_cases.json (compared with tools/parity_js.mjs)."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from astroagent import chart, dasha, extras, panchang, predict, rectify, rulebook, timing  # noqa: E402

NOW_JD = 2461372.0  # fixed "today" so both engines search the same windows


def summary(d):
    c = chart.build(d)
    book = rulebook.load()
    tz = chart.zone(d["tz"])
    out = {"ayanamsa": c["ayanamsa"], "jd": c["jd"], "note": c["note"],
           "planets": {p: {k: c["planets"][p][k] for k in ("lon", "sign", "star_lord", "sub_lord", "ssub_lord", "house",
                                                          "retro")} for p in c["planets"]},
           "cusps": [{k: x[k] for k in ("lon", "sub_lord", "star_lord")} for x in c["cusps"]],
           "fortuna": c["fortuna"]["lon"],
           "levels": {p: c["planets"][p]["levels"] for p in predict.kp.PLANETS},
           "natures": {p: c["planets"][p]["nature"] for p in predict.kp.PLANETS},
           "conj": {p: c["planets"][p]["conj"] for p in predict.kp.PLANETS},
           "opp": {p: c["planets"][p]["opp"] for p in predict.kp.PLANETS},
           "aspects": c["aspects"], "abcd": c["house_abcd"], "strength": c["strength"],
           "maha": [dasha.export(p, tz) for p in dasha.mahadashas(c)],
           "bhuktis": dasha.table(c, NOW_JD, 6),
           "running": [p["lords"] for p in dasha.running(c, NOW_JD)],
           "matters": [{k: m[k] for k in ("id", "verdict", "met", "against", "strength", "cautions", "chain")}
                       for m in predict.all_matters(c, book, True, 1, d.get("gender"))],
           "relative7": [(m["id"], m["verdict"]) for m in predict.all_matters(c, book, False, 7)],
           "cusp_rules": [[x["id"] + x["grade"] for x in predict.cusp_reading(c, book, h, True)["matches"]] for h in range(1, 13)],
           "pattern": predict.pattern(c), "punarpoo": extras.punarpoo(c), "profile": extras.profile(c, book),
           "career": extras.career(c, book), "education": extras.education(c, book), "partner": extras.partner(c, book),
           "health": extras.health(c, book), "longevity": extras.longevity(c), "untenanted": extras.untenanted(c),
           "numerology": extras.numerology("Test Person", d["date"], book),
           "fortuna_days": extras.fortuna(c, book, NOW_JD, 40)["days"],
           "day_lord": timing.day_lord(c)}
    marriage = next(m for m in book["matters"] if m["name"] == "Marriage")
    out["periods"] = predict.event_periods(c, book, marriage, NOW_JD)
    out["algorithm"] = predict.algorithm(c, marriage, [p["lords"][-1] for p in dasha.running(c, NOW_JD, 4)])
    return out


def main():
    cases = json.loads((ROOT / "tools" / "parity_cases.json").read_text())
    result = {}
    for case in cases:
        result[case["name"]] = summary(case["details"])
    b, n = cases[0]["details"], dict(cases[1]["details"], time="17:00:00", date="2026-11-27", kind="time")
    birth, now = chart.build(b), chart.build(n)
    book = rulebook.load()
    marriage = next(m for m in book["matters"] if m["name"] == "Marriage")
    result["_ruling"] = timing.ruling_planets(now, birth)
    result["_btr"] = timing.birth_time_check(birth, now)
    toe = timing.time_of_event(birth, now, book, marriage)
    result["_toe"] = {k: toe[k] for k in ("fruitful", "window", "dates", "stars", "running")}
    vz = cases[1]["details"]
    events = [{"kind": "job", "date": "1997-06"}, {"kind": "marriage", "date": "2001-02"}, {"kind": "child", "date": "2003"},
              {"kind": "house", "date": ""}, {"kind": "foreign", "date": "2010-09-14"}]
    r = rectify.rectify(vz, events, 20, 1)
    result["_rectify"] = {"verdict": r["verdict"], "bands": [(b["from"], b["to"], b["score"]) for b in r["bands"]]}
    from astroagent import agent
    ms = predict.matter_list(book, False, "male")
    result["_ask"] = {q: [m["id"] for m in agent.match(q, ms)] for q in
                      ["house", "When will I get married?", "car", "foreign settle", "promotion", "health problems"]}
    natal = chart.build(cases[1]["details"])
    result["_panchang"] = [panchang.compute(d, la, lo, tz, natal if with_birth else None)
                           for d, la, lo, tz, with_birth in json.loads((ROOT / "tools" / "parity_panchang.json").read_text())]
    print(json.dumps(result, ensure_ascii=False, default=list))


if __name__ == "__main__":
    main()
