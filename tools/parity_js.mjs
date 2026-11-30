// Dump the JavaScript engine's results for tools/parity_cases.json (compare with tools/parity_py.py).
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const A = await import(path.join(ROOT, "webapp/js/astro.js").replace(/\\/g, "/").replace(/^/, "file:///"));
const E = await import(path.join(ROOT, "webapp/js/engine.js").replace(/\\/g, "/").replace(/^/, "file:///"));

const P = await import(path.join(ROOT, "webapp/js/panchang.js").replace(/\\/g, "/").replace(/^/, "file:///"));
const bin = readFileSync(path.join(ROOT, "astroagent/data/de440_1900_2100.bin"));
A.loadKernel(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const book = JSON.parse(gunzipSync(readFileSync(path.join(ROOT, "astroagent/data/rulebook.json.gz"))).toString("utf8"));
const NOW_JD = 2461372.0;

function summary(d) {
  const c = E.build(d);
  const z = A.zone(d.tz);
  const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]]));
  const out = {
    ayanamsa: c.ayanamsa, jd: c.jd, note: c.note,
    planets: Object.fromEntries(Object.entries(c.planets).map(([p, v]) => [p, pick(v, ["lon", "sign", "star_lord", "sub_lord", "ssub_lord", "house", "retro"])])),
    cusps: c.cusps.map((x) => pick(x, ["lon", "sub_lord", "star_lord"])), fortuna: c.fortuna.lon,
    levels: Object.fromEntries(A.PLANETS.map((p) => [p, c.planets[p].levels])),
    natures: Object.fromEntries(A.PLANETS.map((p) => [p, c.planets[p].nature])),
    conj: Object.fromEntries(A.PLANETS.map((p) => [p, c.planets[p].conj])),
    opp: Object.fromEntries(A.PLANETS.map((p) => [p, c.planets[p].opp])),
    aspects: c.aspects, abcd: c.house_abcd, strength: c.strength,
    maha: E.mahadashas(c).map((p) => E.exportPeriod(p, z)), bhuktis: E.dashaTable(c, NOW_JD, 6),
    running: E.running(c, NOW_JD).map((p) => p.lords),
    matters: E.allMatters(c, book, true, 1, d.gender || null).map((m) => pick(m, ["id", "verdict", "met", "against", "strength", "cautions", "chain"])),
    relative7: E.allMatters(c, book, false, 7).map((m) => [m.id, m.verdict]),
    cusp_rules: Array.from({ length: 12 }, (_, i) => E.cuspReading(c, book, i + 1, true).matches.map((x) => x.id + x.grade)),
    pattern: E.pattern(c), punarpoo: E.punarpoo(c), profile: E.profile(c, book), career: E.career(c, book),
    education: E.education(c, book), partner: E.partner(c, book), health: E.health(c, book), longevity: E.longevity(c),
    untenanted: E.untenanted(c), numerology: E.numerology("Test Person", d.date, book),
    fortuna_days: E.fortuna(c, book, NOW_JD, 40).days, day_lord: E.dayLord(c),
  };
  const marriage = book.matters.find((m) => m.name === "Marriage");
  out.periods = E.eventPeriods(c, book, marriage, NOW_JD);
  out.algorithm = E.algorithm(c, marriage, E.running(c, NOW_JD, 4).map((p) => p.lords[p.lords.length - 1]));
  return out;
}

const cases = JSON.parse(readFileSync(path.join(ROOT, "tools/parity_cases.json"), "utf8"));
const result = {};
for (const c of cases) result[c.name] = summary(c.details);
const b = cases[0].details, n = Object.assign({}, cases[1].details, { time: "17:00:00", date: "2026-11-27", kind: "time" });
const birth = E.build(b), now = E.build(n);
const marriage = book.matters.find((m) => m.name === "Marriage");
result._ruling = E.rulingPlanets(now, birth);
result._btr = E.birthTimeCheck(birth, now);
const toe = E.timeOfEvent(birth, now, book, marriage);
result._toe = { fruitful: toe.fruitful, window: toe.window, dates: toe.dates, stars: toe.stars, running: toe.running };
const events = [{ kind: "job", date: "1997-06" }, { kind: "marriage", date: "2001-02" }, { kind: "child", date: "2003" },
  { kind: "house", date: "" }, { kind: "foreign", date: "2010-09-14" }];
const r = E.rectify(cases[1].details, events, 20, 1);
result._rectify = { verdict: r.verdict, bands: r.bands.map((x) => [x.from, x.to, x.score]) };
const ms = E.matterList(book, false, "male");
result._ask = Object.fromEntries(["house", "When will I get married?", "car", "foreign settle", "promotion", "health problems"]
  .map((q) => [q, E.matchQuestion(q, ms).map((m) => m.id)]));
const natal = E.build(cases[1].details);
result._panchang = JSON.parse(readFileSync(path.join(ROOT, "tools/parity_panchang.json"), "utf8"))
  .map(([d, la, lo, tz, withBirth]) => P.compute(d, la, lo, tz, withBirth ? natal : null));
process.stdout.write(JSON.stringify(result));
