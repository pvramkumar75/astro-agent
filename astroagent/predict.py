"""The prediction method: cuspal sub lord chains, rule-book verdicts, periods.

Method (as laid out in the toolkit's Prediction Template):
  cusp sub lord (CSL) -> its star lord (SL).  The SL's deposition decides and
  its ownership enhances; planets conjunct or opposed to the CSL or the SL
  interfere.  A retrograde CSL delays; a retrograde SL denies.  Nodes are
  always in mean motion, so the retrograde gate never applies to them.
"""
import re

from . import chart as charts
from . import dasha, kp

LEVEL_WEIGHT = {1: 4.0, 2: 3.0, 3: 2.0, 4: 1.0}
_ADVERSE_NAME = re.compile(
    r"separation|divorce|unhappy|termination|scandal|illicit|rape|loveless|sickly|nagging|denial|"
    r"loneliness|failure|trouble|leaves for", re.I)
_GOOD_NAME = re.compile(r"recovery|cure from|good health", re.I)
ORDINAL = {1: "1st", 2: "2nd", 3: "3rd"}


def nth(n):
    return ORDINAL.get(n, "%dth" % n)


def names(codes):
    return ", ".join(kp.NAMES[c] for c in codes)


def listing(houses):
    return ", ".join(str(h) for h in sorted(houses)) or "none"


def is_retro(chart, planet):
    return planet not in kp.NODES and bool(chart["planets"][planet]["retro"])


def rotate(house, base):
    """House of a relative: the relative's cusp becomes their 1st house."""
    return (house + base - 2) % 12 + 1


def houses_of(chart, planet):
    p = chart["planets"][planet]
    return {p["house"]} | set(p["owns"])


def cusp_chain(chart, house):
    planets = chart["planets"]
    cusp = chart["cusps"][house - 1]
    csl = cusp["sub_lord"]
    sl = planets[csl]["star_lord"]
    sub = planets[csl]["sub_lord"]
    dep = {planets[sl]["house"]}
    own = set(planets[sl]["owns"])
    branches = []
    for origin, lord in (("sub lord", csl), ("star lord", sl)):
        for link, key in (("conjunct", "conj"), ("opposed to", "opp")):
            for other in planets[lord][key]:
                if other in (csl, sl) or any(b["planet"] == other for b in branches):
                    continue
                star = planets[other]["star_lord"]
                branches.append({"origin": origin, "of": lord, "link": link, "planet": other,
                                 "star_lord": star, "retro": is_retro(chart, other),
                                 "star_retro": is_retro(chart, star),
                                 "houses": sorted(houses_of(chart, other) | houses_of(chart, star))})
    agency = set()
    if sl in kp.NODES:
        for agent in planets[sl]["agents"]:
            agency |= houses_of(chart, agent)
    branch_houses = {h for b in branches for h in b["houses"]}
    linked = {csl, sl, sub}
    for b in branches:
        linked |= {b["planet"], b["star_lord"]}
    if sl in kp.NODES:
        linked |= set(planets[sl]["agents"])
    return {"house": house, "csl": csl, "csl_retro": is_retro(chart, csl),
            "sl": sl, "sl_retro": is_retro(chart, sl),
            "sub": sub, "sub_retro": is_retro(chart, sub), "sub_houses": sorted(houses_of(chart, sub)),
            "dep": sorted(dep), "own": sorted(own), "agency": sorted(agency),
            "branches": branches, "branch_houses": sorted(branch_houses),
            "connected": sorted(dep | own | branch_houses | agency), "linked": sorted(linked)}


def chain_text(chart, c):
    planets = chart["planets"]
    lines = ["%s cusp sub lord is %s%s." % (nth(c["house"]), kp.NAMES[c["csl"]],
                                            " (retrograde)" if c["csl_retro"] else ""),
             "%s is in the star of %s%s, which is deposited in house %s and owns %s." % (
                 kp.NAMES[c["csl"]], kp.NAMES[c["sl"]], " (retrograde)" if c["sl_retro"] else "",
                 listing(c["dep"]), "no house" if not c["own"] else "house " + listing(c["own"]))]
    for b in c["branches"]:
        lines.append("The %s %s is %s %s%s (star lord %s%s), bringing houses %s." % (
            b["origin"], kp.NAMES[b["of"]], b["link"], kp.NAMES[b["planet"]],
            " (retrograde)" if b["retro"] else "", kp.NAMES[b["star_lord"]],
            ", retrograde" if b["star_retro"] else "", listing(b["houses"])))
    if c["agency"]:
        lines.append("As a node, %s also acts for %s, linking houses %s." % (
            kp.NAMES[c["sl"]], names(planets[c["sl"]]["agents"]), listing(c["agency"])))
    lines.append("The sub lord's own sub lord, %s, touches houses %s%s." % (
        kp.NAMES[c["sub"]], listing(c["sub_houses"]), " and is retrograde" if c["sub_retro"] else ""))
    return lines


def is_adverse(matter):
    if _GOOD_NAME.search(matter["name"]):
        return False
    return matter["category"] in ("Losses", "Difficulty") or bool(_ADVERSE_NAME.search(matter["name"]))


def negators(book, matter):
    """Houses that work against a favourable matter, taken from the rule book."""
    def rule_houses(pattern, fallback):
        for other in book["matters"]:
            if re.search(pattern, other["name"], re.I) and other["rule"]["houses"]:
                return set(other["rule"]["houses"])
        return fallback

    category = matter["category"]
    if category == "Marriage":
        return rule_houses(r"^separation", {1, 6, 10})
    if category == "Child Birth":
        return rule_houses(r"denial of child", {1, 4, 10})
    if category == "Income":
        return rule_houses(r"^loss of wealth", {5, 8, 12})
    return {6, 8, 12}


def evaluate(chart, book, matter, base=1):
    """Judge one rule-book matter.  base rotates the chart for a relative."""
    primary = matter.get("primary")
    wanted = set(matter["rule"]["houses"])
    if not primary or not wanted:
        return None
    chain = cusp_chain(chart, rotate(primary, base))
    target = {rotate(h, base) for h in wanted}
    adverse = is_adverse(matter)
    against = set() if adverse else {rotate(h, base) for h in negators(book, matter) - wanted - {primary}}

    dep, own = set(chain["dep"]), set(chain["own"])
    branch = set(chain["branch_houses"])
    # Node method: houses a node acts for count like houses it owns
    own |= set(chain["agency"]) - dep
    met_dep = target & dep
    met_own = (target & own) - met_dep
    met_branch = (target & branch) - met_dep - met_own
    met = met_dep | met_own | met_branch
    required = matter["rule"]["planets"]
    present = [p for p in required if p in chain["linked"]]
    cautions = []

    if adverse:
        if chain["sl_retro"]:
            verdict = "Not Indicated"
            cautions.append("Star lord %s is retrograde." % kp.NAMES[chain["sl"]])
        elif met_dep and (len(met_dep | met_own) >= 2 or len(target) == 1):
            verdict = "Indicated"
        elif met_dep or (met_own and (len(met_own) >= 2 or met_branch)):
            verdict = "Mildly Indicated"
        else:
            verdict = "Not Indicated"
        if required and not present and verdict != "Not Indicated":
            verdict = "Mildly Indicated" if verdict == "Indicated" else "Not Indicated"
            cautions.append("The rule also asks for %s, which is not linked." % names(required))
        if verdict != "Not Indicated" and dep & {5, 11} - target:
            cautions.append("The deciding star lord sits in a relieving house (5 or 11), which softens this.")
    else:
        if chain["sl_retro"]:
            verdict = "Denied"
            cautions.append("Star lord %s is retrograde, which denies the matter in this chart."
                            % kp.NAMES[chain["sl"]])
        elif not met:
            verdict = "Not Promised"
        elif not (met_dep or met_own):
            verdict = "Weak"
            cautions.append("The supporting houses come only through conjunction or opposition.")
        elif met_dep:
            verdict = "Promised with Difficulty" if own & against else "Promised"
        elif dep & against:
            verdict = "Difficult"
            cautions.append("The deciding deposition is in house %s, which works against the matter."
                            % listing(dep & against))
        else:
            verdict = "Promised with Difficulty" if own & against else "Promised"
        promised = verdict.startswith("Promised")
        if required and not present and promised:
            verdict, promised = "Weak", False
            cautions.append("The rule also asks for %s, which is not linked." % names(required))
        delaying = []
        if chain["csl_retro"]:
            delaying.append("sub lord %s" % kp.NAMES[chain["csl"]])
        delaying += ["%s (%s the %s)" % (kp.NAMES[b["planet"]], b["link"], b["origin"])
                     for b in chain["branches"] if b["retro"]]
        if delaying and promised:
            verdict = "Delayed"
            cautions.append("Delay until direct motion: retrograde %s." % "; ".join(delaying))
        for b in chain["branches"]:
            if b["star_retro"]:
                cautions.append("%s, %s the %s, sits in the star of retrograde %s: judge this later with a fresh chart."
                                % (kp.NAMES[b["planet"]], b["link"], b["origin"], kp.NAMES[b["star_lord"]]))
        if chain["sub_retro"]:
            cautions.append("The sub lord's sub lord %s is retrograde." % kp.NAMES[chain["sub"]])

    notes = []
    category = matter["category"]
    if category in ("Marriage", "Child Birth") or matter["rule"]["fruitful"]:
        for label, lord in (("Sub lord", chain["csl"]), ("Star lord", chain["sl"])):
            sign = chart["planets"][lord]["sign"]
            kind = "barren" if sign in kp.BARREN_SIGNS else "fruitful"
            notes.append("%s %s is in %s, a %s sign." % (label, kp.NAMES[lord], kp.SIGNS[sign], kind))
    if matter["rule"]["conditional"]:
        notes.append("Condition to confirm by hand: %s" % matter["rule"]["note"])

    strength = 3 * len(met_dep) + 2 * len(met_own) + len(met_branch) \
        - 3 * len(dep & against) - 1.5 * len(own & against)
    return {"id": matter["id"], "name": matter["name"], "category": category,
            "primary": primary, "house": chain["house"], "rule": matter["rule"]["text"],
            "target": sorted(target), "met": sorted(met), "met_dep": sorted(met_dep),
            "met_own": sorted(met_own), "met_other": sorted(met_branch),
            "against": sorted((dep | own) & against), "adverse": adverse, "verdict": verdict,
            "required": required, "required_present": present, "strength": round(strength, 1),
            "cautions": cautions, "notes": notes, "csl": chain["csl"], "sl": chain["sl"],
            "chain": chain_text(chart, chain), "sensitivity": matter["sensitivity"]}


def visible(item, practitioner):
    return item["sensitivity"] != "blocked" and (practitioner or item["sensitivity"] != "practitioner")


def matter_list(book, practitioner=False, gender=None):
    """Ready-reckoner matters plus the event rules of the Job Rules sheet."""
    jobs = [{"id": j["id"], "category": "Career", "name": j["event"], "primary": j["primary"],
             "rule": j["rule"], "sensitivity": None}
            for j in book["job_rules"]
            if j["rule"]["houses"] and not j["event"].lower().startswith(("nature of", "type of"))]
    other = {"male": "for women,", "female": "for men,"}.get(gender)
    return [m for m in book["matters"] + jobs
            if visible(m, practitioner) and not (other and m["name"].lower().startswith(other))]


def find_matter(book, matter_id):
    return next((m for m in matter_list(book, True) if m["id"] == matter_id), None)


def all_matters(chart, book, practitioner=False, base=1, gender=None):
    results = (evaluate(chart, book, m, base) for m in matter_list(book, practitioner, gender))
    return [r for r in results if r]


def planet_score(chart, planet, wanted, against=()):
    levels = chart["planets"][planet]["levels"]
    good = sum(LEVEL_WEIGHT[levels[h]] for h in wanted if h in levels)
    bad = sum(LEVEL_WEIGHT[levels[h]] for h in against if h in levels)
    return good - 0.5 * bad


def retro_gate(chart, planet):
    """Retrograde period lords, or lords in a retrograde star, do not deliver."""
    star = chart["planets"][planet]["star_lord"]
    if is_retro(chart, planet):
        return "%s is retrograde" % kp.NAMES[planet]
    if is_retro(chart, star):
        return "%s is in the star of retrograde %s" % (kp.NAMES[planet], kp.NAMES[star])
    return None


def event_periods(chart, book, matter, from_jd, years=15, limit=6, base=1):
    """Dasa-Bhukti-Antara windows whose lords signify the rule houses."""
    primary = matter.get("primary")
    wanted = {rotate(h, base) for h in matter["rule"]["houses"]}
    if not primary or not wanted:
        return []
    wanted.add(rotate(primary, base))
    against = set() if is_adverse(matter) else \
        {rotate(h, base) for h in negators(book, matter)} - wanted
    scores = {p: planet_score(chart, p, wanted, against) for p in kp.PLANETS}
    blocked = {p: retro_gate(chart, p) for p in kp.PLANETS}
    tz = charts.zone(chart["details"]["tz"])
    start = max(from_jd, chart["jd"])
    found = []
    for period in dasha.walk(chart, 3, start, start + years * dasha.YEAR_DAYS):
        lords = period["lords"]
        if any(blocked[p] or scores[p] <= 0 for p in lords):
            continue
        entry = dasha.export(period, tz)
        entry["score"] = round(0.5 * scores[lords[0]] + 0.3 * scores[lords[1]] + 0.2 * scores[lords[2]], 2)
        found.append(entry)
    found.sort(key=lambda e: (-e["score"], e["start_jd"]))
    return sorted(found[:limit], key=lambda e: e["start_jd"])


def algorithm(chart, matter, lords, base=1):
    """The step-by-step yes/no checklist for a matter and the running periods."""
    chain = cusp_chain(chart, rotate(matter["primary"], base))
    wanted = {rotate(h, base) for h in matter["rule"]["houses"]}
    bad = {6, 8, 12} - wanted
    n = kp.NAMES
    steps = []

    def ask(question, ok):
        steps.append({"question": question, "answer": bool(ok)})

    for label, lord in (("sub lord of the main house", chain["csl"]), ("its star lord", chain["sl"]),
                        ("the sub lord's own sub lord", chain["sub"])):
        ask("Is %s (%s) direct?" % (n[lord], label), not is_retro(chart, lord))
        if label != "sub lord of the main house":
            ask("Does %s favour the rule houses?" % n[lord], houses_of(chart, lord) & wanted)
            ask("Is %s free of houses 6, 8, 12?" % n[lord], not houses_of(chart, lord) & bad)
    for b in chain["branches"]:
        what = "%s, %s the %s" % (n[b["planet"]], b["link"], b["origin"])
        ask("Is %s direct?" % what, not b["retro"])
        ask("Does %s favour the matter?" % what, set(b["houses"]) & wanted)
    good = {1, 2, 3, 6, 10, 11}
    for level, lord in zip(dasha.LEVEL_NAMES, lords):
        data = chart["planets"][lord]
        ask("Is the %s lord %s direct?" % (level, n[lord]), not is_retro(chart, lord))
        ask("Is its star lord %s direct?" % n[data["star_lord"]], not is_retro(chart, data["star_lord"]))
        ask("Is its sub lord %s direct?" % n[data["sub_lord"]], not is_retro(chart, data["sub_lord"]))
        ask("Does its sub lord connect to 1, 2, 3, 6, 10 or 11?", houses_of(chart, data["sub_lord"]) & good)
        ask("Does %s signify the rule houses?" % n[lord], set(data["levels"]) & wanted)
    passed = sum(s["answer"] for s in steps)
    return {"steps": steps, "passed": passed, "total": len(steps)}


def cusp_reading(chart, book, house, practitioner=False):
    """Match the master rule book against one cusp."""
    chain = cusp_chain(chart, house)
    dep, own = set(chain["dep"]), set(chain["own"])
    own |= set(chain["agency"]) - dep
    direct, connected = dep | own, set(chain["connected"])
    matches = []
    seen = set()
    for rule in book["cusp_rules"]:
        cond = rule["rule"]
        wanted = set(cond["houses"])
        if rule["house"] != house or not wanted or not visible(rule, practitioner):
            continue
        if cond["planets"] and not set(cond["planets"]) & set(chain["linked"]):
            continue
        if wanted <= direct:
            grade = "decides" if wanted & dep else "enhances"
        elif wanted <= connected:
            grade = "interferes"
        else:
            continue
        key = (rule["promise"].lower(), grade)
        if key in seen:
            continue
        seen.add(key)
        matches.append({"id": rule["id"], "houses": sorted(wanted), "condition": cond["text"],
                        "promise": rule["promise"], "grade": grade, "check": cond["conditional"]})
    order = {"decides": 0, "enhances": 1, "interferes": 2}
    matches.sort(key=lambda m: (order[m["grade"]], m["check"], -len(m["houses"])))
    return {"house": house, "meaning": book["house_meaning"].get(str(house), ""),
            "chain": chain_text(chart, chain), "csl": chain["csl"], "sl": chain["sl"],
            "dep": chain["dep"], "own": chain["own"], "connected": chain["connected"], "matches": matches}


def pattern(chart):
    """Which planets and difficult houses repeat across the twelve cusps."""
    chains = [cusp_chain(chart, h) for h in range(1, 13)]
    tally = {"sub lord": {}, "star lord": {}}
    for c in chains:
        tally["sub lord"].setdefault(c["csl"], []).append(c["house"])
        tally["star lord"].setdefault(c["sl"], []).append(c["house"])
    watch = {6, 8, 12, chart["badhaka_house"]} | set(chart["maraka_houses"])
    repeats = {h: [c["house"] for c in chains if h in c["dep"] + c["own"]] for h in sorted(watch)}
    return {"lords": tally, "difficult": repeats, "badhaka": chart["badhaka_house"],
            "maraka": chart["maraka_houses"]}
