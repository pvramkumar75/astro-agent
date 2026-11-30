// KP engine: chart, significations, Dasa, rule-book judgement, timing, extras, rectification.
// A port of astroagent/chart.py, dasha.py, predict.py, timing.py, extras.py, rectify.py, agent.py, svg.py.
import * as A from "./astro.js?v=1.6.1";

const { PLANETS, NODES, OUTER, NAMES, SIGNS, STARS, SIGN_LORDS, DASHA_ORDER, DASHA_YEARS } = A;
const mod = (a, n) => ((a % n) + n) % n;
const sorted = (it) => [...new Set(it)].sort((a, b) => a - b);
const inter = (a, b) => { const s = new Set(b); return [...new Set(a)].filter((x) => s.has(x)); };
const minus = (a, b) => { const s = new Set(b); return [...new Set(a)].filter((x) => !s.has(x)); };
const union = (...xs) => [...new Set(xs.flat())];
const round = (v, d) => Number(v.toFixed(d));

// ================================================================= chart
export const SUN_ORB = 6 + 40 / 60, ORB = 3 + 20 / 60;
export const IMPROVING = [1, 2, 3, 6, 10, 11];
export const ASPECTS = [0, 30, 45, 60, 90, 120, 135, 150, 180];
const orb = (p) => (p === "Su" ? SUN_ORB : ORB);
export const separation = (a, b) => Math.abs(mod(a - b + 180, 360) - 180);

export function houseOf(lon, cusps, planetOrb) {
  let current = 0, best = Infinity;
  for (let i = 0; i < 12; i++) { const d = mod(lon - cusps[i], 360); if (d < best) { best = d; current = i; } }
  const following = (current + 1) % 12;
  const ahead = mod(cusps[following] - lon, 360);
  if (ahead <= planetOrb && Math.floor(cusps[following] / 30) === Math.floor(lon / 30)) return following + 1;
  return current + 1;
}

function wallBetween(a, b, cusps) {
  const gap = mod(b - a + 180, 360) - 180;
  const lo = gap >= 0 ? a : b;
  return cusps.some((c) => { const d = mod(c - lo, 360); return d > 0 && d < Math.abs(gap); });
}

export function build(details) {
  const kind = details.kind || "birth";
  const m = A.parseMoment(details.date, details.time, details.tz);
  if (!(m.y >= 1900 && m.y <= 2099)) throw new Error("Dates from 1900 to 2099 are supported.");
  const lat = parseFloat(details.lat), lon = parseFloat(details.lon);
  if (!(lat > -90 && lat < 90 && lon >= -180 && lon <= 180)) throw new Error("Latitude or longitude is out of range.");
  const jd = A.toJulian(m.ms);
  const ayan = A.ayanamsa(jd);
  const t = A.centuriesTT(jd);
  const dpsi = A.nutation(t)[0] * 180 / Math.PI;

  let tropical, note, horary = null;
  if (kind === "horary") {
    horary = parseInt(details.horary_number || 0, 10);
    if (!(horary >= 1 && horary <= 249)) throw new Error("A KP horary number must be between 1 and 249.");
    const start = A.horaryTable()[horary - 1].from + 2e-5;
    const eps = A.trueObliquity(jd);
    const ramc = A.ramcForAscendant(mod(start + ayan + dpsi, 360), lat, eps);
    [tropical, note] = A.cuspsFromRamc(ramc, lat, eps);
  } else {
    [tropical, note] = A.tropicalCusps(jd, lat, lon);
  }
  const cuspLons = tropical.map((c) => mod(c - dpsi - ayan, 360));

  const positions = {};
  for (const p of PLANETS.concat(OUTER)) {
    if (p === "Ra") positions[p] = mod(A.meanNode(jd) - ayan, 360);
    else if (p === "Ke") positions[p] = mod(positions.Ra + 180, 360);
    else positions[p] = mod(A.longitude(p, jd) - ayan, 360);
  }
  const planets = {};
  for (const p of PLANETS.concat(OUTER)) {
    const info = A.describe(positions[p]);
    info.retro = !NODES.includes(p) && p !== "Su" && p !== "Mo" && A.speed(p, jd) < 0;
    info.house = houseOf(positions[p], cuspLons, orb(p));
    info.name = NAMES[p];
    planets[p] = info;
  }
  const cusps = cuspLons.map((v, i) => Object.assign(A.describe(v), { house: i + 1 }));
  const fortuna = A.describe(cuspLons[0] + positions.Mo - positions.Su);
  fortuna.house = houseOf(fortuna.lon, cuspLons, ORB);
  const off = Math.round(m.z.offset(m.ms));
  const momentText = `${A.fmtISODate(m.ms, m.z)}T${A.fmtTime(m.ms, m.z)}${off < 0 ? "-" : "+"}${A.pad(Math.floor(Math.abs(off) / 60))}:${A.pad(Math.abs(off) % 60)}`;
  const chart = { details: Object.assign({}, details, { kind }), moment: momentText, jd,
    ayanamsa: ayan, horary_number: horary, note, planets, cusps, fortuna };
  analyse(chart, cuspLons);
  return chart;
}

function analyse(chart, cusps) {
  const P = chart.planets;
  for (const p of PLANETS) P[p].owns = chart.cusps.filter((c) => c.sign_lord === p).map((c) => c.house);
  for (const p of PLANETS) {
    const me = P[p], conj = [], opp = [];
    for (const q of PLANETS) {
      if (q === p) continue;
      const other = P[q].lon;
      if (Math.floor(me.lon / 30) === Math.floor(other / 30) && separation(me.lon, other) <= orb(q)
          && !wallBetween(me.lon, other, cusps)) conj.push(q);
      const mirrored = mod(other + 180, 360);
      if (Math.floor(me.lon / 30) === Math.floor(mirrored / 30) && separation(me.lon, mirrored) <= orb(q)
          && !wallBetween(me.lon, mirrored, cusps)) opp.push(q);
    }
    me.conj = conj; me.opp = opp;
  }
  for (const [node, partner] of [["Ra", "Ke"], ["Ke", "Ra"]]) {
    if (!P[node].opp.includes(partner)) P[node].opp.push(partner);
    for (const q of P[partner].conj) if (q !== node && !P[node].opp.includes(q)) P[node].opp.push(q);
  }
  for (const p of PLANETS) {
    for (const [node, partner] of [["Ra", "Ke"], ["Ke", "Ra"]]) {
      if (!NODES.includes(p) && P[p].conj.includes(node) && !P[p].opp.includes(partner)) P[p].opp.push(partner);
    }
  }
  const depOwn = (names) => ({ planets: [...names], dep: sorted(names.map((n) => P[n].house)),
    own: sorted(names.flatMap((n) => P[n].owns)) });
  for (const p of PLANETS) {
    const me = P[p];
    const table = { star: depOwn([me.star_lord]), sub: depOwn([me.sub_lord]), conj: depOwn(me.conj),
      opp: depOwn(me.opp), self: depOwn([p]) };
    me.signification = table;
    const outer = ["star", "sub", "conj", "opp"].map((k) => table[k]);
    const levels = {};
    for (let h = 1; h <= 12; h++) {
      if (outer.some((x) => x.dep.includes(h))) levels[h] = 1;
      else if (h === me.house) levels[h] = 2;
      else if (outer.some((x) => x.own.includes(h))) levels[h] = 3;
      else if (me.owns.includes(h)) levels[h] = 4;
    }
    me.levels = levels;
    const star = P[me.star_lord];
    me.abcd = { A: [star.house], B: [me.house], C: star.owns, D: me.owns };
    me.nature = IMPROVING.includes(P[me.sub_lord].house) ? "Benefic" : "Malefic";
    me.tenants = PLANETS.filter((q) => P[q].star_lord === p);
    me.untenanted = me.tenants.length === 0;
    if (NODES.includes(p)) {
      const agents = me.conj.concat(me.opp).filter((q) => !NODES.includes(q)).concat([me.star_lord, me.sign_lord]);
      me.agents = agents.filter((q, i) => q !== p && !agents.slice(0, i).includes(q));
    }
  }
  chart.house_abcd = [];
  for (let h = 1; h <= 12; h++) {
    const occupants = PLANETS.filter((p) => P[p].house === h);
    const owner = chart.cusps[h - 1].sign_lord;
    chart.house_abcd.push({ house: h, A: PLANETS.filter((p) => occupants.includes(P[p].star_lord)), B: occupants,
      C: PLANETS.filter((p) => P[p].star_lord === owner), D: [owner] });
  }
  chart.aspects = {};
  for (const p of PLANETS) {
    chart.aspects[p] = {};
    for (const a of ASPECTS) {
      chart.aspects[p][String(a)] = PLANETS.filter((q) => q !== p && Math.abs(separation(P[p].lon, P[q].lon) - a) <= orb(q));
    }
  }
  const weights = { star: 5, sub: 4, conj: 3, opp: 2, self: 1 };
  const ranking = PLANETS.map((p) => {
    const table = P[p].signification;
    const active = Object.keys(weights).filter((k) => table[k].planets.length);
    const score = active.reduce((s, k) => s + weights[k] * new Set(table[k].dep.concat(table[k].own)).size, 0);
    return { planet: p, score, channels: active.length };
  });
  ranking.sort((a, b) => b.channels - a.channels || b.score - a.score);
  chart.strength = ranking;
  const lagna = chart.cusps[0].sign;
  chart.badhaka_house = A.MOVABLE.includes(lagna) ? 11 : A.FIXED.includes(lagna) ? 9 : 7;
  chart.maraka_houses = [2, 7];
}

// ================================================================= dasha
export const YEAR_DAYS = 365.2425;
export const LEVEL_NAMES = ["Dasa", "Bhukti", "Antara", "Sukshma"];

export function mahadashas(chart) {
  const position = chart.planets.Mo.lon / A.STAR_SPAN;
  const first = Math.floor(position) % 9;
  const elapsed = position - Math.floor(position);
  let start = chart.jd - elapsed * DASHA_YEARS[DASHA_ORDER[first]] * YEAR_DAYS;
  const out = [];
  for (let step = 0; step < 10; step++) {
    const lord = DASHA_ORDER[(first + step) % 9];
    const end = start + DASHA_YEARS[lord] * YEAR_DAYS;
    out.push({ lords: [lord], start, end });
    start = end;
  }
  return out;
}

export function children(period) {
  const first = DASHA_ORDER.indexOf(period.lords[period.lords.length - 1]);
  let start = period.start;
  const length = period.end - period.start;
  const out = [];
  for (let step = 0; step < 9; step++) {
    const lord = DASHA_ORDER[(first + step) % 9];
    const end = start + length * DASHA_YEARS[lord] / 120;
    out.push({ lords: period.lords.concat([lord]), start, end });
    start = end;
  }
  return out;
}

export function* walk(chart, depth, startJd, endJd) {
  function* visit(p) {
    if (p.end <= startJd || p.start >= endJd) return;
    if (p.lords.length === depth) { yield p; return; }
    for (const c of children(p)) yield* visit(c);
  }
  for (const md of mahadashas(chart)) yield* visit(md);
}

export function running(chart, jd, depth = 4) {
  const chain = [];
  let options = mahadashas(chart);
  for (let i = 0; i < depth; i++) {
    const m = options.find((p) => p.start <= jd && jd < p.end);
    if (!m) break;
    chain.push(m);
    options = children(m);
  }
  return chain;
}

export const dateText = (jd, z) => A.fmtDate(A.fromJulian(jd), z);
export const exportPeriod = (p, z) => ({ lords: p.lords, start: dateText(p.start, z), end: dateText(p.end, z),
  start_jd: p.start, end_jd: p.end });

export function dashaTable(chart, fromJd, count = 18) {
  const z = A.zone(chart.details.tz);
  const start = Math.max(fromJd, chart.jd);
  const out = [];
  for (const b of walk(chart, 2, start, start + 120 * YEAR_DAYS)) {
    const e = exportPeriod(b, z);
    e.antaras = children(b).map((a) => exportPeriod(a, z));
    out.push(e);
    if (out.length >= count) break;
  }
  return out;
}

// ================================================================= prediction
const LEVEL_WEIGHT = { 1: 4, 2: 3, 3: 2, 4: 1 };
const ADVERSE_NAME = /separation|divorce|unhappy|termination|scandal|illicit|rape|loveless|sickly|nagging|denial|loneliness|failure|trouble|leaves for/i;
const GOOD_NAME = /recovery|cure from|good health/i;
export const nth = (n) => ({ 1: "1st", 2: "2nd", 3: "3rd" }[n] || `${n}th`);
export const names = (codes) => codes.map((c) => NAMES[c]).join(", ");
export const listing = (h) => sorted(h).join(", ") || "none";
export const isRetro = (chart, p) => !NODES.includes(p) && !!chart.planets[p].retro;
export const rotate = (house, base) => mod(house + base - 2, 12) + 1;
export const housesOf = (chart, p) => union([chart.planets[p].house], chart.planets[p].owns);

export function cuspChain(chart, house) {
  const P = chart.planets;
  const csl = chart.cusps[house - 1].sub_lord;
  const sl = P[csl].star_lord, sub = P[csl].sub_lord;
  const dep = [P[sl].house], own = [...P[sl].owns];
  const branches = [];
  for (const [origin, lord] of [["sub lord", csl], ["star lord", sl]]) {
    for (const [link, key] of [["conjunct", "conj"], ["opposed to", "opp"]]) {
      for (const other of P[lord][key]) {
        if (other === csl || other === sl || branches.some((b) => b.planet === other)) continue;
        const star = P[other].star_lord;
        branches.push({ origin, of: lord, link, planet: other, star_lord: star, retro: isRetro(chart, other),
          star_retro: isRetro(chart, star), houses: sorted(housesOf(chart, other).concat(housesOf(chart, star))) });
      }
    }
  }
  let agency = [];
  if (NODES.includes(sl)) for (const a of P[sl].agents) agency = agency.concat(housesOf(chart, a));
  const branchHouses = sorted(branches.flatMap((b) => b.houses));
  let linked = [csl, sl, sub];
  for (const b of branches) linked.push(b.planet, b.star_lord);
  if (NODES.includes(sl)) linked = linked.concat(P[sl].agents);
  return { house, csl, csl_retro: isRetro(chart, csl), sl, sl_retro: isRetro(chart, sl), sub,
    sub_retro: isRetro(chart, sub), sub_houses: sorted(housesOf(chart, sub)), dep: sorted(dep), own: sorted(own),
    agency: sorted(agency), branches, branch_houses: branchHouses,
    connected: sorted(dep.concat(own, branchHouses, agency)), linked: [...new Set(linked)].sort() };
}

export function chainText(chart, c) {
  const P = chart.planets;
  const lines = [`${nth(c.house)} cusp sub lord is ${NAMES[c.csl]}${c.csl_retro ? " (retrograde)" : ""}.`,
    `${NAMES[c.csl]} is in the star of ${NAMES[c.sl]}${c.sl_retro ? " (retrograde)" : ""}, which is deposited in house ${listing(c.dep)} and owns ${c.own.length ? "house " + listing(c.own) : "no house"}.`];
  for (const b of c.branches) {
    lines.push(`The ${b.origin} ${NAMES[b.of]} is ${b.link} ${NAMES[b.planet]}${b.retro ? " (retrograde)" : ""} (star lord ${NAMES[b.star_lord]}${b.star_retro ? ", retrograde" : ""}), bringing houses ${listing(b.houses)}.`);
  }
  if (c.agency.length) lines.push(`As a node, ${NAMES[c.sl]} also acts for ${names(P[c.sl].agents)}, linking houses ${listing(c.agency)}.`);
  lines.push(`The sub lord's own sub lord, ${NAMES[c.sub]}, touches houses ${listing(c.sub_houses)}${c.sub_retro ? " and is retrograde" : ""}.`);
  return lines;
}

export function isAdverse(m) {
  if (GOOD_NAME.test(m.name)) return false;
  return m.category === "Losses" || m.category === "Difficulty" || ADVERSE_NAME.test(m.name);
}

export function negators(book, matter) {
  const ruleHouses = (pattern, fallback) => {
    for (const o of book.matters) if (pattern.test(o.name) && o.rule.houses.length) return [...o.rule.houses];
    return fallback;
  };
  if (matter.category === "Marriage") return ruleHouses(/^separation/i, [1, 6, 10]);
  if (matter.category === "Child Birth") return ruleHouses(/denial of child/i, [1, 4, 10]);
  if (matter.category === "Income") return ruleHouses(/^loss of wealth/i, [5, 8, 12]);
  return [6, 8, 12];
}

export function evaluate(chart, book, matter, base = 1) {
  const primary = matter.primary;
  const wanted = [...new Set(matter.rule.houses)];
  if (!primary || !wanted.length) return null;
  const chain = cuspChain(chart, rotate(primary, base));
  const target = wanted.map((h) => rotate(h, base));
  const adverse = isAdverse(matter);
  const against = adverse ? [] : minus(negators(book, matter), wanted.concat([primary])).map((h) => rotate(h, base));
  const dep = chain.dep;
  let own = chain.own.slice();
  const branch = chain.branch_houses;
  own = union(own, minus(chain.agency, dep));
  const metDep = inter(target, dep);
  const metOwn = minus(inter(target, own), metDep);
  const metBranch = minus(minus(inter(target, branch), metDep), metOwn);
  const met = union(metDep, metOwn, metBranch);
  const required = matter.rule.planets;
  const present = required.filter((p) => chain.linked.includes(p));
  const cautions = [];
  let verdict;
  if (adverse) {
    if (chain.sl_retro) { verdict = "Not Indicated"; cautions.push(`Star lord ${NAMES[chain.sl]} is retrograde.`); }
    else if (metDep.length && (union(metDep, metOwn).length >= 2 || new Set(target).size === 1)) verdict = "Indicated";
    else if (metDep.length || (metOwn.length && (metOwn.length >= 2 || metBranch.length))) verdict = "Mildly Indicated";
    else verdict = "Not Indicated";
    if (required.length && !present.length && verdict !== "Not Indicated") {
      verdict = verdict === "Indicated" ? "Mildly Indicated" : "Not Indicated";
      cautions.push(`The rule also asks for ${names(required)}, which is not linked.`);
    }
    if (verdict !== "Not Indicated" && inter(dep, minus([5, 11], target)).length) {
      cautions.push("The deciding star lord sits in a relieving house (5 or 11), which softens this.");
    }
  } else {
    if (chain.sl_retro) {
      verdict = "Denied";
      cautions.push(`Star lord ${NAMES[chain.sl]} is retrograde, which denies the matter in this chart.`);
    } else if (!met.length) verdict = "Not Promised";
    else if (!(metDep.length || metOwn.length)) {
      verdict = "Weak";
      cautions.push("The supporting houses come only through conjunction or opposition.");
    } else if (metDep.length) verdict = inter(own, against).length ? "Promised with Difficulty" : "Promised";
    else if (inter(dep, against).length) {
      verdict = "Difficult";
      cautions.push(`The deciding deposition is in house ${listing(inter(dep, against))}, which works against the matter.`);
    } else verdict = inter(own, against).length ? "Promised with Difficulty" : "Promised";
    let promised = verdict.startsWith("Promised");
    if (required.length && !present.length && promised) {
      verdict = "Weak"; promised = false;
      cautions.push(`The rule also asks for ${names(required)}, which is not linked.`);
    }
    const delaying = [];
    if (chain.csl_retro) delaying.push(`sub lord ${NAMES[chain.csl]}`);
    for (const b of chain.branches) if (b.retro) delaying.push(`${NAMES[b.planet]} (${b.link} the ${b.origin})`);
    if (delaying.length && promised) {
      verdict = "Delayed";
      cautions.push(`Delay until direct motion: retrograde ${delaying.join("; ")}.`);
    }
    for (const b of chain.branches) {
      if (b.star_retro) cautions.push(`${NAMES[b.planet]}, ${b.link} the ${b.origin}, sits in the star of retrograde ${NAMES[b.star_lord]}: judge this later with a fresh chart.`);
    }
    if (chain.sub_retro) cautions.push(`The sub lord's sub lord ${NAMES[chain.sub]} is retrograde.`);
  }
  const notes = [];
  if (matter.category === "Marriage" || matter.category === "Child Birth" || matter.rule.fruitful) {
    for (const [label, lord] of [["Sub lord", chain.csl], ["Star lord", chain.sl]]) {
      const sign = chart.planets[lord].sign;
      notes.push(`${label} ${NAMES[lord]} is in ${SIGNS[sign]}, a ${A.BARREN_SIGNS.includes(sign) ? "barren" : "fruitful"} sign.`);
    }
  }
  if (matter.rule.conditional) notes.push(`Condition to confirm by hand: ${matter.rule.note}`);
  const strength = 3 * metDep.length + 2 * metOwn.length + metBranch.length
    - 3 * inter(dep, against).length - 1.5 * inter(own, against).length;
  return { id: matter.id, name: matter.name, category: matter.category, primary, house: chain.house,
    rule: matter.rule.text, target: sorted(target), met: sorted(met), met_dep: sorted(metDep), met_own: sorted(metOwn),
    met_other: sorted(metBranch), against: sorted(inter(union(dep, own), against)), adverse, verdict, required,
    required_present: present, strength: round(strength, 1), cautions, notes, csl: chain.csl, sl: chain.sl,
    chain: chainText(chart, chain), sensitivity: matter.sensitivity };
}

export const visible = (item, practitioner) => item.sensitivity !== "blocked" && (practitioner || item.sensitivity !== "practitioner");

export function matterList(book, practitioner = false, gender = null) {
  const jobs = book.job_rules.filter((j) => j.rule.houses.length && !/^(nature of|type of)/i.test(j.event))
    .map((j) => ({ id: j.id, category: "Career", name: j.event, primary: j.primary, rule: j.rule, sensitivity: null }));
  const other = { male: "for women,", female: "for men," }[gender];
  return book.matters.concat(jobs).filter((m) => visible(m, practitioner) && !(other && m.name.toLowerCase().startsWith(other)));
}

export const findMatter = (book, id) => matterList(book, true).find((m) => m.id === id) || null;
export const allMatters = (chart, book, practitioner = false, base = 1, gender = null) =>
  matterList(book, practitioner, gender).map((m) => evaluate(chart, book, m, base)).filter(Boolean);

export function planetScore(chart, planet, wanted, against = []) {
  const levels = chart.planets[planet].levels;
  let good = 0, bad = 0;
  for (const h of new Set(wanted)) if (levels[h]) good += LEVEL_WEIGHT[levels[h]];
  for (const h of new Set(against)) if (levels[h]) bad += LEVEL_WEIGHT[levels[h]];
  return good - 0.5 * bad;
}

export function retroGate(chart, planet) {
  const star = chart.planets[planet].star_lord;
  if (isRetro(chart, planet)) return `${NAMES[planet]} is retrograde`;
  if (isRetro(chart, star)) return `${NAMES[planet]} is in the star of retrograde ${NAMES[star]}`;
  return null;
}

export function eventPeriods(chart, book, matter, fromJd, years = 15, limit = 6, base = 1) {
  const primary = matter.primary;
  let wanted = matter.rule.houses.map((h) => rotate(h, base));
  if (!primary || !wanted.length) return [];
  wanted = union(wanted, [rotate(primary, base)]);
  const against = isAdverse(matter) ? [] : minus(negators(book, matter).map((h) => rotate(h, base)), wanted);
  const scores = {}, blocked = {};
  for (const p of PLANETS) { scores[p] = planetScore(chart, p, wanted, against); blocked[p] = retroGate(chart, p); }
  const z = A.zone(chart.details.tz);
  const start = Math.max(fromJd, chart.jd);
  const found = [];
  for (const period of walk(chart, 3, start, start + years * YEAR_DAYS)) {
    const l = period.lords;
    if (l.some((p) => blocked[p] || scores[p] <= 0)) continue;
    const e = exportPeriod(period, z);
    e.score = round(0.5 * scores[l[0]] + 0.3 * scores[l[1]] + 0.2 * scores[l[2]], 2);
    found.push(e);
  }
  found.sort((a, b) => b.score - a.score || a.start_jd - b.start_jd);
  return found.slice(0, limit).sort((a, b) => a.start_jd - b.start_jd);
}

export function algorithm(chart, matter, lords, base = 1) {
  const chain = cuspChain(chart, rotate(matter.primary, base));
  const wanted = matter.rule.houses.map((h) => rotate(h, base));
  const bad = minus([6, 8, 12], wanted);
  const steps = [];
  const ask = (question, ok) => steps.push({ question, answer: !!ok });
  for (const [label, lord] of [["sub lord of the main house", chain.csl], ["its star lord", chain.sl], ["the sub lord's own sub lord", chain.sub]]) {
    ask(`Is ${NAMES[lord]} (${label}) direct?`, !isRetro(chart, lord));
    if (label !== "sub lord of the main house") {
      ask(`Does ${NAMES[lord]} favour the rule houses?`, inter(housesOf(chart, lord), wanted).length);
      ask(`Is ${NAMES[lord]} free of houses 6, 8, 12?`, !inter(housesOf(chart, lord), bad).length);
    }
  }
  for (const b of chain.branches) {
    const what = `${NAMES[b.planet]}, ${b.link} the ${b.origin}`;
    ask(`Is ${what} direct?`, !b.retro);
    ask(`Does ${what} favour the matter?`, inter(b.houses, wanted).length);
  }
  lords.forEach((lord, i) => {
    if (i >= LEVEL_NAMES.length) return;
    const d = chart.planets[lord];
    ask(`Is the ${LEVEL_NAMES[i]} lord ${NAMES[lord]} direct?`, !isRetro(chart, lord));
    ask(`Is its star lord ${NAMES[d.star_lord]} direct?`, !isRetro(chart, d.star_lord));
    ask(`Is its sub lord ${NAMES[d.sub_lord]} direct?`, !isRetro(chart, d.sub_lord));
    ask("Does its sub lord connect to 1, 2, 3, 6, 10 or 11?", inter(housesOf(chart, d.sub_lord), [1, 2, 3, 6, 10, 11]).length);
    ask(`Does ${NAMES[lord]} signify the rule houses?`, inter(Object.keys(d.levels).map(Number), wanted).length);
  });
  return { steps, passed: steps.filter((s) => s.answer).length, total: steps.length };
}

export function cuspReading(chart, book, house, practitioner = false) {
  const chain = cuspChain(chart, house);
  const dep = chain.dep;
  const own = union(chain.own, minus(chain.agency, dep));
  const direct = union(dep, own), connected = chain.connected;
  const matches = [], seen = new Set();
  for (const rule of book.cusp_rules) {
    const cond = rule.rule, wanted = [...new Set(cond.houses)];
    if (rule.house !== house || !wanted.length || !visible(rule, practitioner)) continue;
    if (cond.planets.length && !inter(cond.planets, chain.linked).length) continue;
    let grade;
    if (wanted.every((h) => direct.includes(h))) grade = inter(wanted, dep).length ? "decides" : "enhances";
    else if (wanted.every((h) => connected.includes(h))) grade = "interferes";
    else continue;
    const key = rule.promise.toLowerCase() + "|" + grade;
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({ id: rule.id, houses: sorted(wanted), condition: cond.text, promise: rule.promise, grade, check: cond.conditional });
  }
  const order = { decides: 0, enhances: 1, interferes: 2 };
  matches.sort((a, b) => order[a.grade] - order[b.grade] || (a.check - b.check) || (b.houses.length - a.houses.length));
  return { house, meaning: book.house_meaning[String(house)] || "", chain: chainText(chart, chain), csl: chain.csl,
    sl: chain.sl, dep: chain.dep, own: chain.own, connected: chain.connected, matches };
}

export function pattern(chart) {
  const chains = [];
  for (let h = 1; h <= 12; h++) chains.push(cuspChain(chart, h));
  const tally = { "sub lord": {}, "star lord": {} };
  for (const c of chains) {
    (tally["sub lord"][c.csl] ||= []).push(c.house);
    (tally["star lord"][c.sl] ||= []).push(c.house);
  }
  const watch = sorted([6, 8, 12, chart.badhaka_house].concat(chart.maraka_houses));
  const difficult = {};
  for (const h of watch) difficult[h] = chains.filter((c) => c.dep.concat(c.own).includes(h)).map((c) => c.house);
  return { lords: tally, difficult, badhaka: chart.badhaka_house, maraka: chart.maraka_houses };
}

// ================================================================= timing
const SLOTS = [["Lagna sub lord", "lagna", "sub_lord"], ["Lagna star lord", "lagna", "star_lord"],
  ["Moon star lord", "moon", "star_lord"], ["Lagna sign lord", "lagna", "sign_lord"],
  ["Moon sub lord", "moon", "sub_lord"], ["Moon sign lord", "moon", "sign_lord"]];

function sunEquatorial(jd) {
  const t = A.centuriesTT(jd);
  const lam = A.longitude("Su", jd) * Math.PI / 180 + A.nutation(t)[0];
  const eps = A.trueObliquity(jd);
  const ra = mod(Math.atan2(Math.sin(lam) * Math.cos(eps), Math.cos(lam)) * 180 / Math.PI, 360);
  return [ra, Math.asin(Math.sin(eps) * Math.sin(lam))];
}

export function sunrise(dayParts, z, lat, lon) {
  let jd = A.toJulian(A.localToUtc(dayParts.y, dayParts.mo, dayParts.d, 6, 0, 0, z));
  for (let i = 0; i < 4; i++) {
    const [ra, dec] = sunEquatorial(jd);
    const phi = lat * Math.PI / 180;
    const cosH = (Math.sin(-0.833 * Math.PI / 180) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (Math.abs(cosH) > 1) return jd;
    const target = mod(ra - Math.acos(cosH) * 180 / Math.PI, 360);
    const local = mod(A.siderealTime(jd) + lon, 360);
    jd += (mod(target - local + 180, 360) - 180) / 360.98565;
  }
  return jd;
}

export function dayLord(chart) {
  const z = A.zone(chart.details.tz);
  const parts = A.localParts(A.fromJulian(chart.jd), z);
  let weekday = parts.wd;
  if (chart.jd < sunrise(parts, z, parseFloat(chart.details.lat), parseFloat(chart.details.lon))) weekday = (weekday + 6) % 7;
  return A.WEEKDAY_LORDS[weekday];
}

export function rulingPlanets(now, birth = null) {
  const src = { lagna: now.cusps[0], moon: now.planets.Mo };
  const slots = SLOTS.map(([label, where, field]) => ({ slot: label, planet: src[where][field] }));
  slots.push({ slot: "Day lord", planet: dayLord(now) });
  const ordered = [];
  for (const s of slots) if (!ordered.some((o) => o.planet === s.planet)) ordered.push({ planet: s.planet, via: s.slot });
  for (const base of ordered.slice()) {
    const d = now.planets[base.planet];
    for (const [link, key] of [["conjunct", "conj"], ["opposed to", "opp"]]) {
      for (const other of d[key]) if (!ordered.some((o) => o.planet === other)) ordered.push({ planet: other, via: `${link} ${NAMES[base.planet]}` });
    }
  }
  for (const item of ordered) {
    const p = item.planet, star = now.planets[p].star_lord, retroNow = isRetro(now, p);
    item.accepted = true; item.reason = "";
    if (isRetro(now, star)) { item.accepted = false; item.reason = `in the star of retrograde ${NAMES[star]}`; }
    else if (retroNow && birth && !isRetro(birth, p)) { item.accepted = false; item.reason = "retrograde now but direct at birth"; }
    else if (retroNow) item.reason = "retrograde, but in a direct star";
  }
  return { slots, planets: ordered, accepted: ordered.filter((i) => i.accepted).map((i) => i.planet),
    moment: now.moment, place: now.details.place || "" };
}

export function birthTimeCheck(birth, now) {
  const seven = (c) => [c.cusps[0].sign_lord, c.cusps[0].star_lord, c.cusps[0].sub_lord, c.planets.Mo.sign_lord,
    c.planets.Mo.star_lord, c.planets.Mo.sub_lord, dayLord(c)];
  const a = seven(birth), b = seven(now), remaining = b.slice(), matched = [];
  for (const p of a) { const i = remaining.indexOf(p); if (i >= 0) { remaining.splice(i, 1); matched.push(p); } }
  return { birth: a, now: b, matched, passes: matched.length >= 4 };
}

function segments(signLords, starLords) {
  const out = [];
  for (let sign = 0; sign < 12; sign++) {
    if (!signLords.includes(SIGN_LORDS[sign])) continue;
    for (let star = 0; star < 27; star++) {
      if (!starLords.includes(DASHA_ORDER[star % 9])) continue;
      const lo = Math.max(sign * 30, star * A.STAR_SPAN), hi = Math.min((sign + 1) * 30, (star + 1) * A.STAR_SPAN);
      if (hi - lo > 1e-6) out.push({ sign, star, from: lo, to: hi, sign_lord: SIGN_LORDS[sign], star_lord: DASHA_ORDER[star % 9] });
    }
  }
  return out;
}

export function timeOfEvent(birth, now, book, matter, base = 1, limit = 5) {
  const rp = rulingPlanets(now, birth);
  const wanted = union(matter.rule.houses.map((h) => rotate(h, base)), [rotate(matter.primary, base)]);
  const against = isAdverse(matter) ? [] : minus(negators(book, matter).map((h) => rotate(h, base)), wanted);
  const scores = {};
  for (const p of PLANETS) scores[p] = planetScore(birth, p, wanted, against);
  const fruitful = rp.accepted.filter((p) => scores[p] > 0);
  const result = { matter: matter.name, houses: sorted(wanted), ruling: rp, fruitful, stars: [], dates: [], window: "", running: [] };
  const z = A.zone(now.details.tz);
  const chain = running(birth, now.jd, 3);
  result.running = chain.map((p, i) => ({ level: LEVEL_NAMES[i], lord: p.lords[p.lords.length - 1],
    supports: scores[p.lords[p.lords.length - 1]] > 0, end: dateText(p.end, z) }));
  if (!fruitful.length) { result.window = "No ruling planet currently signifies this matter. Try again at a later moment."; return result; }
  let segs = segments(fruitful, fruitful);
  if (!segs.length) segs = segments(PLANETS, fruitful);
  const rank = (s) => -(scores[s.star_lord] * 2 + scores[s.sign_lord] - fruitful.indexOf(s.star_lord));
  segs.sort((a, b) => rank(a) - rank(b));
  result.stars = segs.slice(0, 8).map((s) => ({ sign: SIGNS[s.sign], star: STARS[s.star], star_lord: s.star_lord,
    from: A.dms(mod(s.from, 30)), to: A.dms(s.to - s.sign * 30) }));
  const moonOk = fruitful.includes(now.planets.Mo.star_lord), sunOk = fruitful.includes(now.planets.Su.star_lord);
  let window, days;
  if (moonOk && sunOk) [window, days] = ["Within 24 hours, when the Lagna crosses the most fruitful star.", 2];
  else if (moonOk) [window, days] = ["Possibly within 30 days (with some doubt).", 30];
  else if (sunOk) [window, days] = ["Within 30 days.", 30];
  else [window, days] = ["After 30 days and within one year.", 365];
  const permit = result.running.slice(0, 2).every((r) => r.supports);
  result.window = permit ? window : window + " Note: the running Dasa and Bhukti do not both permit the event, so check the periods first.";
  const ayanNow = now.ayanamsa, lat = parseFloat(now.details.lat), lon = parseFloat(now.details.lon);
  const best = segs[0];
  const firstDay = days === 365 ? 31 : 0;
  const today = A.localParts(A.fromJulian(now.jd), z);
  for (let offset = firstDay; offset <= days; offset++) {
    const dayStart = A.localToUtc(today.y, today.mo, today.d + offset, 0, 0, 0, z);
    const dp = A.localParts(dayStart, z);
    const dayEnd = A.localToUtc(dp.y, dp.mo, dp.d + 1, 0, 0, 0, z);
    const noon = A.toJulian(A.localToUtc(dp.y, dp.mo, dp.d, 12, 0, 0, z));
    const sun = mod(A.longitude("Su", noon) - ayanNow, 360);
    if (days > 2 && !fruitful.includes(A.subChain(sun)[0])) continue;
    let moment = null;
    for (let minute = 0; minute < 1440; minute += 4) {
      const ms = A.localToUtc(dp.y, dp.mo, dp.d, 0, minute, 0, z);
      const jd = A.toJulian(ms);
      if (jd <= now.jd || ms >= dayEnd) continue;
      if (minute % 60 === 0 || moment === null) {
        const moon = mod(A.longitude("Mo", jd) - ayanNow, 360);
        if (!fruitful.includes(A.subChain(moon)[0])) continue;
        moment = moon;
      }
      const lagna = mod(A.ascendant(mod(A.siderealTime(jd) + lon, 360), lat, A.trueObliquity(jd)) - ayanNow, 360);
      if (lagna >= best.from && lagna < best.to) {
        const active = running(birth, jd, 3);
        if (active.length < 3) break;
        const retro = fruitful.filter((p) => !NODES.includes(p) && p !== "Su" && p !== "Mo" && A.speed(p, jd) < 0 && !isRetro(birth, p));
        if (retro.length) break;
        result.dates.push({ when: A.fmtWhen(ms, z), lagna: `${SIGNS[best.sign]} ${STARS[best.star]}`,
          periods: active.map((p) => p.lords[p.lords.length - 1]),
          supported: active.slice(0, 2).every((p) => scores[p.lords[p.lords.length - 1]] > 0) });
        break;
      }
    }
    if (result.dates.length >= limit) break;
  }
  return result;
}

// ================================================================= extras
export function punarpoo(chart) {
  const P = chart.planets, sat = P.Sa, moon = P.Mo, sun = P.Su;
  const gap = separation(sat.lon, moon.lon);
  const sameSign = sat.sign === moon.sign && sat.house === moon.house;
  const formed = [];
  if (sat.star_lord === "Mo" || sat.sub_lord === "Mo") formed.push("Saturn is in the Moon's star or sub");
  if (moon.star_lord === "Sa" || moon.sub_lord === "Sa") formed.push("Moon is in Saturn's star or sub");
  if (gap <= ORB && sameSign) formed.push("Saturn and Moon are conjunct");
  if (Math.abs(gap - 180) <= ORB) formed.push("Saturn and Moon oppose each other");
  const cancelled = [];
  if (formed.length) {
    for (const [o, name] of [["Sa", "Saturn"], ["Mo", "Moon"]]) {
      if (sun.star_lord === o || sun.sub_lord === o) cancelled.push(`Sun is in ${name}'s star or sub`);
      if (P[o].star_lord === "Su" || P[o].sub_lord === "Su") cancelled.push(`${name} is in the Sun's star or sub`);
      const d = separation(sun.lon, P[o].lon);
      if (d <= SUN_ORB && sun.sign === P[o].sign) cancelled.push(`Sun is conjunct ${name}`);
      if (Math.abs(d - 180) <= SUN_ORB) cancelled.push(`Sun opposes ${name}`);
    }
    const host = sun.star_lord;
    if (host !== "Sa" && host !== "Mo" && ["Sa", "Mo"].some((x) => P[x].conj.includes(host))) cancelled.push("The Sun's star lord is close to the Moon or Saturn");
    if (["Sa", "Mo"].some((x) => P[x].conj.some((q) => P[q].star_lord === "Su"))) cancelled.push("A planet near the Moon or Saturn is in the Sun's star");
  }
  const present = formed.length > 0 && !cancelled.length;
  const summary = present ? "Punarpoo dosha is present: the toolkit reads marriage as likely after age 33, provided the 7th cusp sub lord promises it."
    : formed.length ? "Punarpoo dosha forms but is cancelled." : "No Punarpoo dosha.";
  return { present, formed, cancelled, summary };
}

const starRow = (table, point) => table.find((r) => r.star === point.star && r.quarters.includes(point.pada)) || null;

export function profile(chart, book) {
  const P = chart.planets, lagna = chart.cusps[0], moon = P.Mo;
  const third = chart.cusps[2].sub_lord;
  const number = A.horaryNumberOf(P[third].lon);
  const strongest = chart.strength[0].planet;
  return {
    lagna: { sign: lagna.sign_name, star: lagna.star_name, sub_lord: lagna.sub_lord, zodiac: (book.zodiac || [])[lagna.sign] || {} },
    temperament: Object.assign({ planet: lagna.sub_lord }, book.planet_traits[lagna.sub_lord] || {}),
    moon: { sign: moon.sign_name, star: moon.star_name, pada: moon.pada },
    mindset: { planet: third, number, text: book.mindsets[String(number)] || "" },
    strongest: { planet: strongest, houses: Object.keys(P[strongest].levels).map(Number).sort((a, b) => a - b) },
    placements: PLANETS.filter((c) => book.planet_in_house[c]).map((c) => ({ planet: c, house: P[c].house,
      text: (book.planet_in_house[c] || {})[String(P[c].house)] || "" })),
  };
}

export function career(chart, book) {
  const chain = cuspChain(chart, 10);
  const csl = chart.planets[chain.csl];
  const direct = chain.dep.concat(chain.own);
  const nature = [];
  for (const r of book.job_rules) {
    if (r.primary !== 10 || !r.event.toLowerCase().startsWith("nature of job")) continue;
    const w = r.rule.houses;
    if (w.length && w.every((h) => direct.includes(h))) nature.push({ id: r.id, text: r.event.split(":").slice(1).join(":").trim(), decides: inter(w, chain.dep).length > 0 });
  }
  nature.sort((a, b) => (a.decides ? 0 : 1) - (b.decides ? 0 : 1));
  const row = starRow(book.star_professions, csl);
  return { csl: chain.csl, nature, mobility: ["movable", "fixed", "common"][chart.cusps[9].sign % 3],
    star: row ? row.label : "", star_professions: row ? row.current : "" };
}

export function education(chart, book) {
  const chain = cuspChain(chart, 9);
  const house = chart.planets[chain.sl].house;
  return { csl: chain.csl, sl: chain.sl, house, streams: ((book.higher_education || {})[chain.sl] || {})[String(house)] || "" };
}

export function partner(chart, book) {
  const chain = cuspChain(chart, 7);
  const sign = chart.planets[chain.sl].sign;
  return { csl: chain.csl, sl: chain.sl, sign: SIGNS[sign], description: ((book.partner_looks || {})[chain.sl] || {})[String(sign)] || "" };
}

export function health(chart, book) {
  const chain = cuspChain(chart, 6);
  const row = starRow(book.star_diseases, chart.planets[chain.csl]);
  const watch = [];
  for (const c of [chain.csl, chain.sl]) if (!watch.some((w) => w.planet === c)) watch.push({ planet: c, areas: book.planet_health[c] || "" });
  return { csl: chain.csl, sl: chain.sl, star: row ? row.label : "", body_parts: row ? row.parts : "", tendencies: row ? row.diseases : "", planets: watch };
}

export function longevity(chart) {
  const sub = chart.cusps[0].sub_lord, sl = chart.planets[sub].star_lord;
  const sig = housesOf(chart, sl);
  const maraka = inter(sig, chart.maraka_houses).length > 0, badhaka = sig.includes(chart.badhaka_house);
  const band = maraka && badhaka ? "Short band (under 33 years)" : maraka || badhaka ? "Middle band (33 to 66 years)" : "Long band (above 66 years)";
  return { sub_lord: sub, star_lord: sl, maraka, badhaka, band,
    care: "This is a coarse textbook indicator, never a statement about when anyone will die. Weigh the whole chart and never use it to alarm someone." };
}

export function fortuna(chart, book, fromJd, days = 60) {
  const point = chart.fortuna, lord = point.star_lord;
  const stars = [];
  for (let i = 0; i < 27; i++) if (DASHA_ORDER[i % 9] === lord) stars.push(i);
  const z = A.zone(chart.details.tz);
  const p0 = A.localParts(A.fromJulian(fromJd), z);
  const upcoming = [];
  for (let offset = 0; offset < days; offset++) {
    const ms = A.localToUtc(p0.y, p0.mo, p0.d + offset, 12, 0, 0, z);
    const jd = A.toJulian(ms), ay = A.ayanamsa(jd);
    const sun = Math.floor(mod(A.longitude("Su", jd) - ay, 360) / A.STAR_SPAN);
    const moon = Math.floor(mod(A.longitude("Mo", jd) - ay, 360) / A.STAR_SPAN);
    const own = point.star;
    let r = 0;
    if (sun === own && moon === own) r = 5;
    else if (sun === own && stars.includes(moon)) r = 4;
    else if (moon === own && stars.includes(sun)) r = 3;
    else if (stars.includes(sun) && stars.includes(moon)) r = 2;
    else if (moon === own) r = 1;
    if (r) upcoming.push({ date: A.fmtDate(ms, z), stars: r });
  }
  return { sign: point.sign_name, degree: A.dms(point.deg), house: point.house, star: point.star_name, star_lord: lord,
    advice: book.fortuna_house[String(point.house)] || "", days: upcoming };
}

function benefic(chart, planet) {
  const d = chart.planets[planet];
  const abcd = Object.values(d.abcd).flat();
  return inter(housesOf(chart, d.sub_lord), [1, 2, 3, 10, 11]).length > 0 && !inter(abcd, [6, 8, 12]).length;
}

export function remedies(birth, query, book) {
  const natal = PLANETS.filter((p) => benefic(birth, p));
  const horary = [];
  for (const h of [1, 11]) { const csl = query.cusps[h - 1].sub_lord; if (benefic(query, csl) && !horary.includes(csl)) horary.push(csl); }
  const chosen = horary.filter((p) => natal.includes(p));
  const gems = chosen.map((p) => Object.assign({ planet: p }, book.gems[p] || {}));
  const support = natal.length ? natal : [birth.strength[0].planet];
  const vastu = [];
  for (const p of support.slice(0, 3)) {
    const info = book.vastu_planet[p] || {};
    const items = book.vastu_remedies.filter((r) => r.planet === p).slice(0, 3);
    if (Object.keys(info).length || items.length) vastu.push({ planet: p, direction: info.direction || "", items });
  }
  return { natal_benefics: natal, horary_benefics: horary, gems,
    gem_note: gems.length ? "" : "No planet passed both the birth-chart and question-chart tests, so the toolkit method does not recommend a gemstone from this moment.",
    malefic: PLANETS.filter((p) => birth.planets[p].nature === "Malefic"), vastu, yantras: book.yantras };
}

const digitRoot = (n) => { while (n > 9) n = String(n).split("").reduce((s, c) => s + +c, 0); return n; };

export function numerology(name, date, book) {
  const t = book.numerology;
  const [y, m, d] = date.split("-").map(Number);
  const birthN = digitRoot(d);
  const destiny = digitRoot(`${String(d).padStart(2, "0")}${String(m).padStart(2, "0")}${String(y).padStart(4, "0")}`.split("").reduce((s, c) => s + +c, 0));
  const total = (name || "").toUpperCase().split("").reduce((s, c) => s + (t.letters[c] || 0), 0);
  let compound = total;
  while (compound > 52) compound = String(compound).split("").reduce((s, c) => s + +c, 0);
  return { birth_number: birthN, destiny_number: destiny, birth: t.birth[String(birthN)] || {}, destiny: t.birth[String(destiny)] || {},
    name_total: total, name_number: total ? digitRoot(total) : 0, compound, compound_text: t.compound[String(compound)] || "" };
}

export function untenanted(chart) {
  return PLANETS.filter((p) => chart.planets[p].untenanted).map((p) => ({ planet: p,
    in_sub: PLANETS.filter((q) => chart.planets[q].sub_lord === p), conjunct: chart.planets[p].conj,
    opposed: chart.planets[p].opp, nature: chart.planets[p].nature }));
}

export function quantum(query, expected) {
  const moon = query.planets.Mo, lord = query.planets[moon.star_lord];
  const percent = Math.min(100, (moon.deg + lord.deg) / 60 * 100);
  return { percent: round(percent, 2), expected, indicated: round(expected * percent / 100, 2) };
}

// ================================================================= rectification
export const EVENTS = {
  marriage: ["Marriage", 7, [2, 7, 11]], child: ["Birth of a child", 5, [2, 5, 11]],
  job: ["Got a job (first or new)", 6, [2, 6, 10, 11]], promotion: ["Promotion or salary rise", 6, [2, 6, 10, 11]],
  job_change: ["Change of job", 6, [5, 9]], job_loss: ["Loss of job", 6, [5, 8, 12]],
  business: ["Started a business or partnership", 7, [2, 7, 10, 11]], house: ["Bought or built a house", 4, [2, 4, 11]],
  vehicle: ["Bought a vehicle", 4, [4, 9, 10, 11]], property_sale: ["Sold a property", 4, [3, 5, 10]],
  education: ["Degree or higher studies", 9, [4, 9, 11]], foreign: ["Foreign travel or move abroad", 12, [3, 9, 12]],
  illness: ["Serious illness or hospital stay", 6, [1, 6, 8, 12]], accident: ["Accident or surgery", 8, [1, 8, 12]],
  separation: ["Separation or divorce", 7, [1, 6, 10]], wealth: ["Wealthy, financially sound", 2, [2, 6, 11]],
  health: ["Good health, active", 1, [1, 5, 11]], father: ["Loss of father", 9, [3, 8, 10]],
  mother: ["Loss of mother", 4, [3, 5, 10]],
};
const PERIOD_WEIGHTS = { Dasa: 0.2, Bhukti: 0.4, Antara: 0.4 };
export const eventTypes = () => Object.entries(EVENTS).map(([kind, v]) => ({ kind, label: v[0], cusp: v[1], houses: v[2] }));

function eventDate(text) {
  text = String(text || "").trim();
  if (!text) return null;
  let m = /^(\d{4})$/.exec(text);
  if (m) return [+m[1], 7, 1];
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (m) return [+m[1], +m[2], +m[3]];
  m = /^(\d{4})-(\d{1,2})$/.exec(text);
  if (m) return [+m[1], +m[2], 15];
  throw new Error("Use a date like 2003, 2003-05 or 2003-05-21, or leave it empty.");
}

function rectPromise(c, primary, houses) {
  const chain = cuspChain(c, primary);
  const dep = chain.dep, own = union(chain.own, minus(chain.agency, chain.dep)), branch = chain.branch_houses;
  let score = 0;
  for (const h of houses) score += dep.includes(h) ? 3 : own.includes(h) ? 2 : branch.includes(h) ? 1 : 0;
  if (chain.sl_retro) score *= 0.5;
  return [Math.min(1, score / (2 * houses.length)), chain];
}

function rectPeriod(c, jd, houses) {
  let total = 0;
  const found = [];
  running(c, jd, 3).forEach((p, i) => {
    const level = ["Dasa", "Bhukti", "Antara"][i], lord = p.lords[p.lords.length - 1], levels = c.planets[lord].levels;
    const vals = houses.filter((h) => levels[h]).map((h) => levels[h]);
    const best = vals.length ? Math.min(...vals) : null;
    let part = { 1: 1, 2: 0.85, 3: 0.6, 4: 0.35 }[best] || 0;
    if (retroGate(c, lord)) part *= 0.5;
    total += PERIOD_WEIGHTS[level] * part;
    found.push({ level, lord, signifies: best !== null });
  });
  return [total, found];
}

export function rectify(details, events, windowMin = 30, step = 1) {
  if (!events || !events.length) throw new Error("Add at least three life events or facts.");
  if (events.length > 20) throw new Error("Up to 20 events can be used.");
  windowMin = Math.max(2, Math.min(parseInt(windowMin || 30, 10), 120));
  step = parseFloat(step || 1) < 1 ? 0.5 : 1;
  const rec = A.parseMoment(details.date, details.time, details.tz), z = rec.z;
  const tests = events.map((e) => {
    if (!EVENTS[e.kind]) throw new Error(`Unknown event type: ${e.kind}`);
    const dt = eventDate(e.date);
    let ms = null;
    if (dt) { ms = A.localToUtc(dt[0], dt[1], dt[2], 0, 0, 0, z); if (ms <= rec.ms) throw new Error("Every event must be after the birth date."); }
    const [label, primary, houses] = EVENTS[e.kind];
    return { kind: e.kind, label: e.note || label, date: ms === null ? "no date" : A.fmtMonth(ms, z), jd: ms === null ? null : A.toJulian(ms), primary, houses };
  });
  const candidates = [];
  const steps = Math.floor(windowMin / step);
  for (let n = -steps; n <= steps; n++) {
    const ms = rec.ms + n * step * 60000;
    const c = build(Object.assign({}, details, { date: A.fmtISODate(ms, z), time: A.fmtTime(ms, z), kind: "birth" }));
    let score = 0;
    const rows = tests.map((t) => {
      const [promise, chain] = rectPromise(c, t.primary, t.houses);
      let period = null, lords = [], fit = promise;
      if (t.jd !== null) { [period, lords] = rectPeriod(c, t.jd, t.houses); fit = 0.6 * promise + 0.4 * period; }
      score += fit;
      return { event: t.label, date: t.date, fit: round(fit, 2), promise: round(promise, 2), period: period === null ? null : round(period, 2),
        csl: chain.csl, sl: chain.sl, cusp: t.primary, lords };
    });
    candidates.push({ time: A.fmtTime(ms, z), date: A.fmtISODate(ms, z), offset: n * step, score: round(score / tests.length, 3),
      lagna: `${c.cusps[0].sign_name} ${A.dms(c.cusps[0].deg)}`, subs: c.cusps.map((x) => x.sub_lord), events: rows });
  }
  const used = sorted(tests.map((t) => t.primary).concat([1]));
  const bands = [];
  for (const cand of candidates) {
    const key = cand.lagna.split(" ")[0] + "|" + used.map((h) => cand.subs[h - 1]).join(",");
    const last = bands[bands.length - 1];
    if (last && last.key === key) { last.to = cand.time; last.members.push(cand); }
    else bands.push({ key, from: cand.time, to: cand.time, members: [cand] });
  }
  const out = bands.map((b) => {
    const best = b.members.reduce((x, m) => (m.score > x.score || (m.score === x.score && Math.abs(m.offset) < Math.abs(x.offset)) ? m : x));
    const middle = b.members[Math.floor(b.members.length / 2)];
    return { from: b.from, to: b.to, score: best.score, suggested: middle.time, date: middle.date, lagna: middle.lagna,
      subs: middle.subs, events: middle.events, contains_recorded: b.members.some((m) => m.offset === 0) };
  });
  const ranked = out.slice().sort((a, b) => b.score - a.score);
  const recordedBand = out.find((b) => b.contains_recorded), top = ranked[0];
  const dated = tests.filter((t) => t.jd !== null).length;
  let verdict;
  if (tests.length < 3) verdict = "Add at least three events: with fewer, many times fit equally well.";
  else if (dated < 2 && !top.contains_recorded) verdict = `Your facts point to ${top.from} – ${top.to}, but other times may fit too. Add the dates of two or three events (marriage, children, first job) to choose between them.`;
  else if (top.contains_recorded) verdict = "The recorded time already fits the events best.";
  else if (top.score - recordedBand.score < 0.05) verdict = "Several times fit about equally; add more events with exact dates to decide.";
  else verdict = `Times from ${top.from} to ${top.to} explain the events better than the recorded time.`;
  return { recorded: A.fmtTime(rec.ms, z), window: windowMin, step, verdict, bands: ranked, timeline: out,
    recorded_band: recordedBand, cusps_used: used,
    events: tests.map((t) => ({ label: t.label, date: t.date, houses: t.houses, cusp: t.primary })) };
}

// ================================================================= question matching
const SYNONYMS = {
  marry: "marriage", wedding: "marriage", married: "marriage", spouse: "marriage partner", husband: "marriage partner",
  wife: "marriage partner", love: "love marriage affairs", divorce: "divorce separation", job: "job promotion salary service",
  work: "job service", career: "job profession promotion consulting", business: "business partnership independent",
  money: "income wealth", rich: "income wealth ancestral", wealth: "wealth income", income: "income", loan: "loan debt repaying",
  debt: "debt loan", shares: "stock speculative", stock: "stock speculative trading", lottery: "lottery", child: "pregnancy child",
  baby: "pregnancy child", pregnant: "pregnancy", children: "pregnancy child", house: "house own construct property",
  home: "house own occupying", property: "property house sale", flat: "apartment flat house", car: "car vehicle",
  vehicle: "vehicle car", abroad: "foreign travel", foreign: "foreign", visa: "visa passport", travel: "travel",
  settle: "foreign", health: "health recovery disease illness", sick: "illness disease recovery", disease: "disease recovery",
  surgery: "surgery", recover: "recovery cure", study: "education", studies: "education", exam: "education school",
  education: "education", astrology: "astrologer", promotion: "promotion", resign: "resignation change job",
  accident: "accident", rent: "renting tenant", tenant: "tenant", election: "election" };
const STOP = new Set("will i my me the a an is are be to of in on for when can do does get have has with and or how what any there this that it am would should year month soon next shall".split(" "));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function matchQuestion(question, matters, limit = 4) {
  const words = (question.toLowerCase().match(/[a-z]+/g) || []).filter((w) => !STOP.has(w) && w.length > 2);
  const terms = {};
  for (const w of words) {
    const stem = w.endsWith("s") && w.length > 4 ? w.slice(0, -1) : w;
    const expanded = SYNONYMS[w] || SYNONYMS[stem];
    if (expanded) {
      const parts = expanded.split(" ");
      for (const t of parts) terms[t] = Math.max(terms[t] || 0, t === parts[0] ? 2 : 1);
    }
    terms[stem] = 2;
  }
  const gloomy = /divorce|separat|loss|lose|problem|trouble|unhappy|illness|disease|accident|debt|fail|delay|denial|termination|suspension/i.test(question);
  const hit = (term, text) => new RegExp("\\b" + esc(term) + (term.length >= 5 ? "\\w*" : "(?:s|es)?") + "\\b").test(text);
  const scored = [];
  for (const m of matters) {
    const name = m.name.toLowerCase(), category = m.category.toLowerCase();
    let score = 0;
    for (const [t, w] of Object.entries(terms)) if (hit(t, name)) score += w;
    for (const t of Object.keys(terms)) if (hit(t, category)) score += 0.5;
    if (score && isAdverse(m) && !gloomy) score -= 1.5;
    if (score > 0) scored.push([score, m]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length || (a[1].id < b[1].id ? -1 : 1));
  return scored.slice(0, limit).map((s) => s[1]);
}

// ================================================================= chart drawing (South Indian)
const CELLS = { 11: [0, 0], 0: [1, 0], 1: [2, 0], 2: [3, 0], 3: [3, 1], 4: [3, 2], 5: [3, 3], 6: [2, 3], 7: [1, 3], 8: [0, 3], 9: [0, 2], 10: [0, 1] };
const GLYPHS = "♈♉♊♋♌♍♎♏♐♑♒♓";
export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const W = 230, H = 190;
const xesc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function drawChart(chart, title = "") {
  const items = {};
  for (let s = 0; s < 12; s++) items[s] = [];
  chart.cusps.forEach((c, i) => items[c.sign].push([c.deg, ROMAN[i], c, "cusp", "c" + (i + 1)]));
  for (const code of PLANETS.concat(OUTER)) {
    const p = chart.planets[code];
    items[p.sign].push([p.deg, code + (p.retro ? " R" : ""), p, p.retro ? "retro" : OUTER.includes(code) ? "outer" : "planet", code]);
  }
  const f = chart.fortuna;
  items[f.sign].push([f.deg, "Fo", f, "outer", "Fo"]);
  const out = [`<svg class="kpchart" viewBox="0 0 ${W * 4 + 4} ${H * 4 + 4}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="South Indian KP chart">`];
  for (const [signStr, [col, row]] of Object.entries(CELLS)) {
    const sign = +signStr, x = col * W + 2, y = row * H + 2;
    const content = items[sign].slice().sort((a, b) => a[0] - b[0]);
    out.push(`<rect class="cell${chart.cusps[0].sign === sign ? " lagna" : ""}" x="${x}" y="${y}" width="${W}" height="${H}"/>`);
    out.push(`<text class="sign" x="${x + 7}" y="${y + 17}">${GLYPHS[sign]} ${SIGNS[sign].toUpperCase()}</text>`);
    out.push(`<text class="sign" x="${x + W - 7}" y="${y + 17}" text-anchor="end">${SIGN_LORDS[sign]}</text>`);
    const step = Math.min(18, (H - 34) / Math.max(1, content.length)), size = Math.min(14, step - 1);
    content.forEach(([deg, label, data, kind, pick], n) => {
      const ty = (y + 24 + step * (n + 0.75)).toFixed(1);
      out.push(`<g class="${kind} pick" data-pick="${pick}" style="font-size:${size.toFixed(1)}px"><rect class="hit" x="${x + 3}" y="${(+ty - step * 0.8).toFixed(1)}" width="${W - 6}" height="${step.toFixed(1)}"/><text x="${x + 9}" y="${ty}" class="lbl">${label}</text><text x="${x + 58}" y="${ty}">${xesc(A.dms(deg))}</text><text class="lords" x="${x + W - 8}" y="${ty}" text-anchor="end">${data.star_lord}·${data.sub_lord}</text></g>`);
    });
  }
  const d = chart.details, cx = W * 2 + 2;
  const kindLabel = { birth: "Birth Chart", horary: `Horary Chart ${chart.horary_number || ""}`, time: "Time Chart" }[d.kind];
  const lines = [["name", title || d.name || "Horoscope"], ["kind", kindLabel], ["info", d.date], ["info", d.time], ["info", d.place || ""],
    ["info", `${(+d.lat).toFixed(4)}, ${(+d.lon).toFixed(4)}`], ["info", `KP New ayanamsa ${A.dms(chart.ayanamsa)}`]];
  out.push(`<rect class="centre" x="${W + 2}" y="${H + 2}" width="${W * 2}" height="${H * 2}"/>`);
  out.push(`<text class="om" x="${cx}" y="${H + 78}" text-anchor="middle">ॐ</text>`);
  lines.forEach(([cls, text], i) => out.push(`<text class="${cls}" x="${cx}" y="${H + 120 + i * 30}" text-anchor="middle">${xesc(String(text).slice(0, 44))}</text>`));
  out.push("</svg>");
  return out.join("");
}
