"""Ask a question: find the rule-book matters, judge them, optionally word the answer."""
import json
import re

from . import ai, chart as charts, dasha, kp, predict, report, rulebook, service

# plain words people use -> words found in the rule book
SYNONYMS = {
    "marry": "marriage", "wedding": "marriage", "married": "marriage", "spouse": "marriage partner",
    "husband": "marriage partner", "wife": "marriage partner", "love": "love marriage affairs",
    "divorce": "divorce separation", "job": "job promotion salary service", "work": "job service",
    "career": "job profession promotion consulting", "business": "business partnership independent",
    "money": "income wealth", "rich": "income wealth ancestral", "wealth": "wealth income",
    "income": "income", "loan": "loan debt repaying", "debt": "debt loan", "shares": "stock speculative",
    "stock": "stock speculative trading", "lottery": "lottery", "child": "pregnancy child",
    "baby": "pregnancy child", "pregnant": "pregnancy", "children": "pregnancy child",
    "house": "house own construct property", "home": "house own occupying", "property": "property house sale",
    "flat": "apartment flat house", "car": "car vehicle", "vehicle": "vehicle car",
    "abroad": "foreign travel", "foreign": "foreign", "visa": "visa passport", "travel": "travel",
    "settle": "foreign", "health": "health recovery disease illness", "sick": "illness disease recovery",
    "disease": "disease recovery", "surgery": "surgery", "recover": "recovery cure",
    "study": "education", "studies": "education", "exam": "education school", "education": "education",
    "astrology": "astrologer", "promotion": "promotion", "resign": "resignation change job",
    "accident": "accident", "rent": "renting tenant", "tenant": "tenant", "election": "election"}
_STOP = set("will i my me the a an is are be to of in on for when can do does get have has with and or "
            "how what any there this that it am would should year month soon next shall".split())


def match(question, matters, limit=4):
    words = [w for w in re.findall(r"[a-z]+", question.lower()) if w not in _STOP and len(w) > 2]
    terms = {}
    for w in words:
        stem = w[:-1] if w.endswith("s") and len(w) > 4 else w
        expanded = SYNONYMS.get(w) or SYNONYMS.get(stem)
        for t in (expanded.split() if expanded else []):
            terms[t] = max(terms.get(t, 0), 2.0 if t == expanded.split()[0] else 1.0)
        terms[stem] = 2.0
    gloomy = bool(re.search(r"divorce|separat|loss|lose|problem|trouble|unhappy|illness|disease|"
                            r"accident|debt|fail|delay|denial|termination|suspension", question, re.I))

    def hit(term, text):
        tail = r"\w*" if len(term) >= 5 else r"(?:s|es)?"
        return re.search(r"\b" + re.escape(term) + tail + r"\b", text)

    scored = []
    for m in matters:
        name, category = m["name"].lower(), m["category"].lower()
        score = sum(weight for t, weight in terms.items() if hit(t, name))
        score += 0.5 * sum(1 for t in terms if hit(t, category))
        if score and predict.is_adverse(m) and not gloomy:
            score -= 1.5
        if score > 0:
            # shorter names are the more general rules
            scored.append((-score, len(m["name"]), m["id"], m))
    return [s[3] for s in sorted(scored)[:limit]]


def ask(question, details, options=None, use_ai=False, language="English"):
    book = rulebook.load()
    if not book:
        raise ValueError("Load the rule book first.")
    options = options or {}
    chart = charts.build(details)
    base = int(options.get("relation") or 1)
    matters = predict.matter_list(book, bool(options.get("practitioner")), details.get("gender"))
    found = match(question, matters)
    if not found:
        return {"answer": "I could not match this question to a rule in the toolkit. Try words such as "
                          "marriage, job, promotion, house, foreign travel, health or education.",
                "results": []}
    jd = service.now_jd()
    running = [p["lords"][-1] for p in dasha.running(chart, jd, 4)]
    results = []
    for matter in found:
        verdict = predict.evaluate(chart, book, matter, base)
        if not verdict:
            continue
        verdict["periods"] = [] if verdict["verdict"] in ("Denied", "Not Promised", "Not Indicated") else \
            predict.event_periods(chart, book, matter, jd, years=15, limit=4, base=base)
        verdict["algorithm"] = predict.algorithm(chart, matter, running, base)
        results.append(verdict)
    if not results:
        return {"answer": "The matching rules have no houses to evaluate.", "results": []}
    lead = results[0]
    parts = ["The closest rule is [%s] %s. Verdict: %s." % (lead["id"], report._short(lead["name"]),
                                                          lead["verdict"])]
    parts.append("Rule houses %s; connected through the chain: %s." % (
        predict.listing(lead["target"]), predict.listing(lead["met"])))
    parts += lead["cautions"][:3]
    if lead["periods"]:
        w = lead["periods"][0]
        parts.append("First supportive window: %s to %s (%s)." % (
            w["start"], w["end"], " - ".join(kp.NAMES[p] for p in w["lords"])))
    answer = " ".join(parts)
    written_by = None
    if use_ai:
        facts = [{"id": r["id"], "matter": r["name"], "verdict": r["verdict"], "chain": r["chain"],
                  "rule_houses": r["target"], "met": r["met"], "cautions": r["cautions"],
                  "windows": [[" - ".join(kp.NAMES[p] for p in w["lords"]), w["start"], w["end"]]
                              for w in r["periods"]]} for r in results]
        blob = json.dumps(facts, ensure_ascii=False)
        system = report._SYSTEM % re.sub(r"[^A-Za-z ()-]", "", language)[:40]
        try:
            text = ai.complete(system, "QUESTION: %s\nFACTS: %s\n\nAnswer the question in 2 to 5 short "
                               "paragraphs. If these facts do not answer it, say so."
                               % (question[:800], blob), max_tokens=4000)
        except ai.AIError as error:
            # the rule-book answer stands on its own; say why the AI wording is missing
            return {"answer": answer, "results": results, "written_by": None,
                    "ai_error": "The AI could not word this answer (%s). The rule-book answer is shown instead." % error}
        allowed = set(re.findall(r"\b[MRJ]\d+\b", blob))
        years = set(re.findall(r"\b(?:19|20)\d\d\b", blob + question))
        answer, problems = report._check(text, allowed, years)
        if problems:
            answer += "\n\n(Automatic check: %s.)" % "; ".join(problems)
        written_by = ai.settings()["label"]
    return {"answer": answer, "results": results, "written_by": written_by}
