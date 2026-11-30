// Classical Vedic systems worked from the cast chart: Parashara charts, Ashtakavarga, yogas, Jaimini,
// Bhrigu Nandi Nadi, a star-lord (Nakshatra Nadi) view and marriage matching.
// These are separate from the KP rule engine and use the Lahiri ayanamsa and whole-sign houses.
// Pure calculations: no screen code here, so tools/test_classical.mjs can check them.

const mod = (a, n) => ((a % n) + n) % n;
export const GRAHAS = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Ra", "Ke"];
const SEVEN = GRAHAS.slice(0, 7);
export const NAME = { As: "Ascendant", Su: "Sun", Mo: "Moon", Ma: "Mars", Me: "Mercury", Ju: "Jupiter", Ve: "Venus", Sa: "Saturn", Ra: "Rahu", Ke: "Ketu" };
export const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
export const LORDS = ["Ma", "Ve", "Me", "Mo", "Su", "Me", "Ve", "Ma", "Ju", "Sa", "Sa", "Ju"];
export const STARS = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha",
  "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha",
  "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"];
const DEITIES = ["Ashwini Kumaras", "Yama", "Agni", "Brahma", "Soma", "Rudra", "Aditi", "Brihaspati", "Nagas", "Pitris", "Bhaga",
  "Aryaman", "Savitar", "Tvashtar", "Vayu", "Indra-Agni", "Mitra", "Indra", "Nirriti", "Apas", "Vishvedevas", "Vishnu", "Vasus",
  "Varuna", "Aja Ekapada", "Ahir Budhnya", "Pushan"];
const SYMBOLS = ["horse's head", "yoni", "razor or flame", "ox cart", "deer's head", "teardrop", "quiver of arrows", "cow's udder",
  "coiled serpent", "royal throne", "front legs of a cot", "back legs of a cot", "open hand", "bright jewel", "young shoot in the wind",
  "triumphal arch", "lotus", "earring or umbrella", "bunch of roots", "fan", "elephant's tusk", "ear or three footprints", "drum",
  "empty circle", "front of a funeral cot", "back of a funeral cot", "fish"];

const lordOf = (sign) => LORDS[mod(sign, 12)];
const nth = (from, to) => mod(to - from, 12) + 1; // house of sign `to` counted from sign `from`
const house = (n) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n] || "th");

// ---------------------------------------------------------------- Lahiri positions from the KP chart
const J2000 = 2451545.0;
const prec = (jd) => { const c = (jd - J2000) / 36525; return (5028.796195 * c + 1.1054348 * c * c) / 3600; };
// Both ayanamsas follow the same precession, so their difference is constant.
export const LAHIRI_MINUS_KP = (23.245524743 - prec(2435553.5)) - (23.741872 - prec(2450897.98194));

function point(lon) {
  lon = mod(lon, 360);
  const sign = Math.floor(lon / 30), star = Math.floor(lon / (360 / 27));
  return { lon, sign, deg: lon - sign * 30, star, pada: Math.floor(mod(lon, 360 / 27) / (360 / 108)) + 1 };
}

export function positions(chart) {
  const out = { As: point(chart.cusps[0].lon - LAHIRI_MINUS_KP) };
  for (const p of GRAHAS) {
    out[p] = point(chart.planets[p].lon - LAHIRI_MINUS_KP);
    out[p].retro = !!chart.planets[p].retro;
  }
  for (const p of GRAHAS) out[p].house = nth(out.As.sign, out[p].sign);
  return out;
}

// ---------------------------------------------------------------- divisional charts (Parashari)
const odd = (s) => s % 2 === 0; // Aries (0) is an odd sign
const modality = (s) => s % 3; // 0 movable, 1 fixed, 2 dual
const TRIMSHA_ODD = [[5, 0], [10, 10], [18, 8], [25, 2], [30, 6]];
const TRIMSHA_EVEN = [[5, 1], [12, 5], [20, 11], [25, 9], [30, 7]];
const part = (deg, n) => Math.min(n - 1, Math.floor((deg * n) / 30 + 1e-9));
export const VARGAS = [
  { d: 1, name: "Rashi", about: "the body and life as a whole", f: (s) => s },
  { d: 2, name: "Hora", about: "wealth", f: (s, g) => ((g < 15) === odd(s) ? 4 : 3) },
  { d: 3, name: "Drekkana", about: "brothers, sisters, courage", f: (s, g) => s + 4 * part(g, 3) },
  { d: 4, name: "Chaturthamsha", about: "property and fortune", f: (s, g) => s + 3 * part(g, 4) },
  { d: 7, name: "Saptamsha", about: "children", f: (s, g) => s + (odd(s) ? 0 : 6) + part(g, 7) },
  { d: 9, name: "Navamsha", about: "marriage, dharma and real strength", f: (s, g) => s * 9 + part(g, 9) },
  { d: 10, name: "Dashamsha", about: "career and standing", f: (s, g) => s + (odd(s) ? 0 : 8) + part(g, 10) },
  { d: 12, name: "Dwadashamsha", about: "parents", f: (s, g) => s + part(g, 12) },
  { d: 16, name: "Shodashamsha", about: "vehicles and comforts", f: (s, g) => [0, 4, 8][modality(s)] + part(g, 16) },
  { d: 20, name: "Vimshamsha", about: "worship and spiritual practice", f: (s, g) => [0, 8, 4][modality(s)] + part(g, 20) },
  { d: 24, name: "Chaturvimshamsha", about: "learning", f: (s, g) => (odd(s) ? 4 : 3) + part(g, 24) },
  { d: 27, name: "Saptavimshamsha", about: "strengths and weaknesses", f: (s, g) => [0, 3, 6, 9][s % 4] + part(g, 27) },
  { d: 30, name: "Trimshamsha", about: "troubles", f: (s, g) => (odd(s) ? TRIMSHA_ODD : TRIMSHA_EVEN).find(([end]) => g < end)?.[1] ?? (odd(s) ? 6 : 7) },
  { d: 60, name: "Shashtiamsha", about: "fine detail (needs an exact birth time)", f: (s, g) => s + part(g, 60) },
];
export function varga(pos, d) {
  const v = VARGAS.find((x) => x.d === d);
  const out = {};
  for (const k of ["As", ...GRAHAS]) out[k] = mod(v.f(pos[k].sign, pos[k].deg), 12);
  return out;
}

// ---------------------------------------------------------------- strength of each planet
const EXALT = { Su: 0, Mo: 1, Ma: 9, Me: 5, Ju: 3, Ve: 11, Sa: 6, Ra: 1, Ke: 7 };
const MOOLA = { Su: [4, 0, 20], Mo: [1, 3, 30], Ma: [0, 0, 12], Me: [5, 15, 20], Ju: [8, 0, 10], Ve: [6, 0, 15], Sa: [10, 0, 20] };
const FRIENDS = { Su: ["Mo", "Ma", "Ju"], Mo: ["Su", "Me"], Ma: ["Su", "Mo", "Ju"], Me: ["Su", "Ve"], Ju: ["Su", "Mo", "Ma"], Ve: ["Me", "Sa"], Sa: ["Me", "Ve"] };
const ENEMIES = { Su: ["Ve", "Sa"], Mo: [], Ma: ["Me"], Me: ["Mo"], Ju: ["Me", "Ve"], Ve: ["Su", "Mo"], Sa: ["Su", "Mo", "Ma"] };
const relation = (a, b) => (a === b ? 1 : FRIENDS[a].includes(b) ? 1 : ENEMIES[a].includes(b) ? -1 : 0);
const COMBUST = { Mo: 12, Ma: 17, Me: 14, Ju: 11, Ve: 10, Sa: 15 };
const ownSign = (p, s) => LORDS[s] === p;

export function dignity(p, x) {
  if (x.sign === EXALT[p]) return "Exalted";
  if (x.sign === mod(EXALT[p] + 6, 12)) return "Debilitated";
  if (p === "Ra" || p === "Ke") return "-";
  const m = MOOLA[p];
  if (x.sign === m[0] && x.deg >= m[1] && x.deg < m[2]) return "Moolatrikona";
  if (ownSign(p, x.sign)) return "Own sign";
  const r = relation(p, lordOf(x.sign));
  return r > 0 ? "Friend's sign" : r < 0 ? "Enemy's sign" : "Neutral sign";
}

const ASPECTS = { Su: [7], Mo: [7], Ma: [4, 7, 8], Me: [7], Ju: [5, 7, 9], Ve: [7], Sa: [3, 7, 10], Ra: [7], Ke: [7] };

export function parashara(chart) {
  const pos = positions(chart), d9 = varga(pos, 9);
  const planets = GRAHAS.map((p) => {
    const x = pos[p];
    const gap = Math.abs(mod(x.lon - pos.Su.lon + 180, 360) - 180);
    const limit = p === "Me" && x.retro ? 12 : p === "Ve" && x.retro ? 8 : COMBUST[p];
    return { planet: p, sign: x.sign, deg: x.deg, house: x.house, star: x.star, pada: x.pada, retro: x.retro,
      dignity: dignity(p, x), combust: !!limit && gap <= limit, vargottama: d9[p] === x.sign,
      owns: Array.from({ length: 12 }, (_, i) => i + 1).filter((h) => lordOf(pos.As.sign + h - 1) === p),
      aspects: ASPECTS[p].map((a) => mod(x.house + a - 2, 12) + 1) };
  });
  const houses = Array.from({ length: 12 }, (_, i) => {
    const sign = mod(pos.As.sign + i, 12), lord = lordOf(sign);
    return { house: i + 1, sign, lord, lordHouse: pos[lord].house,
      occupants: GRAHAS.filter((p) => pos[p].house === i + 1),
      aspectedBy: planets.filter((q) => q.aspects.includes(i + 1)).map((q) => q.planet) };
  });
  return { pos, planets, houses };
}

// ---------------------------------------------------------------- Ashtakavarga (Parashara's tables)
// For each planet: the houses, counted from each of the seven planets and the ascendant, that get a point.
const BAV = {
  Su: { Su: [1, 2, 4, 7, 8, 9, 10, 11], Mo: [3, 6, 10, 11], Ma: [1, 2, 4, 7, 8, 9, 10, 11], Me: [3, 5, 6, 9, 10, 11, 12], Ju: [5, 6, 9, 11], Ve: [6, 7, 12], Sa: [1, 2, 4, 7, 8, 9, 10, 11], As: [3, 4, 6, 10, 11, 12] },
  Mo: { Su: [3, 6, 7, 8, 10, 11], Mo: [1, 3, 6, 7, 10, 11], Ma: [2, 3, 5, 6, 9, 10, 11], Me: [1, 3, 4, 5, 7, 8, 10, 11], Ju: [1, 4, 7, 8, 10, 11, 12], Ve: [3, 4, 5, 7, 9, 10, 11], Sa: [3, 5, 6, 11], As: [3, 6, 10, 11] },
  Ma: { Su: [3, 5, 6, 10, 11], Mo: [3, 6, 11], Ma: [1, 2, 4, 7, 8, 10, 11], Me: [3, 5, 6, 11], Ju: [6, 10, 11, 12], Ve: [6, 8, 11, 12], Sa: [1, 4, 7, 8, 9, 10, 11], As: [1, 3, 6, 10, 11] },
  Me: { Su: [5, 6, 9, 11, 12], Mo: [2, 4, 6, 8, 10, 11], Ma: [1, 2, 4, 7, 8, 9, 10, 11], Me: [1, 3, 5, 6, 9, 10, 11, 12], Ju: [6, 8, 11, 12], Ve: [1, 2, 3, 4, 5, 8, 9, 11], Sa: [1, 2, 4, 7, 8, 9, 10, 11], As: [1, 2, 4, 6, 8, 10, 11] },
  Ju: { Su: [1, 2, 3, 4, 7, 8, 9, 10, 11], Mo: [2, 5, 7, 9, 11], Ma: [1, 2, 4, 7, 8, 10, 11], Me: [1, 2, 4, 5, 6, 9, 10, 11], Ju: [1, 2, 3, 4, 7, 8, 10, 11], Ve: [2, 5, 6, 9, 10, 11], Sa: [3, 5, 6, 12], As: [1, 2, 4, 5, 6, 7, 9, 10, 11] },
  Ve: { Su: [8, 11, 12], Mo: [1, 2, 3, 4, 5, 8, 9, 11, 12], Ma: [3, 5, 6, 9, 11, 12], Me: [3, 5, 6, 9, 11], Ju: [5, 8, 9, 10, 11], Ve: [1, 2, 3, 4, 5, 8, 9, 10, 11], Sa: [3, 4, 5, 8, 9, 10, 11], As: [1, 2, 3, 4, 5, 8, 9, 11] },
  Sa: { Su: [1, 2, 4, 7, 8, 10, 11], Mo: [3, 6, 11], Ma: [3, 5, 6, 10, 11, 12], Me: [6, 8, 9, 10, 11, 12], Ju: [5, 6, 11, 12], Ve: [6, 11, 12], Sa: [3, 5, 6, 11], As: [1, 3, 4, 6, 10, 11] },
};
export function ashtakavarga(chart) {
  const pos = positions(chart);
  const bav = {};
  for (const p of SEVEN) {
    const points = Array(12).fill(0);
    for (const [ref, houses] of Object.entries(BAV[p])) for (const h of houses) points[mod(pos[ref].sign + h - 1, 12)] += 1;
    bav[p] = points;
  }
  const sav = Array.from({ length: 12 }, (_, s) => SEVEN.reduce((sum, p) => sum + bav[p][s], 0));
  const houses = Array.from({ length: 12 }, (_, i) => {
    const sign = mod(pos.As.sign + i, 12);
    return { house: i + 1, sign, points: sav[sign], strength: sav[sign] >= 30 ? "strong" : sav[sign] >= 25 ? "average" : "weak" };
  });
  return { pos, bav, sav, houses, own: SEVEN.map((p) => ({ planet: p, points: bav[p][pos[p].sign] })) };
}

// ---------------------------------------------------------------- yogas
const KENDRA = [1, 4, 7, 10], TRIKONA = [1, 5, 9];
const MAHAPURUSHA = { Ma: ["Ruchaka", "courage, command, physical vigour"], Me: ["Bhadra", "intellect, speech, business sense"],
  Ju: ["Hamsa", "wisdom, respect, good conduct"], Ve: ["Malavya", "comforts, arts, a pleasing life"], Sa: ["Shasha", "authority, discipline, leadership of people"] };

export function yogas(chart) {
  const pos = positions(chart), found = [];
  const add = (name, basis, meaning, tone = "good") => found.push({ name, basis, meaning, tone });
  const from = (a, b) => nth(pos[a].sign, pos[b].sign);
  const together = (a, b) => pos[a].sign === pos[b].sign;
  const lords = (hs) => [...new Set(hs.map((h) => lordOf(pos.As.sign + h - 1)))];
  const exchange = (a, b) => ownSign(a, pos[b].sign) && ownSign(b, pos[a].sign);

  if (KENDRA.includes(from("Mo", "Ju"))) add("Gaja Kesari", `Jupiter is in the ${house(from("Mo", "Ju"))} from the Moon (a kendra).`, "Reputation, good judgement and support from others.");
  if (together("Su", "Me")) add("Budha Aditya", "Sun and Mercury are in the same sign.", "Sharp mind and skill in expressing ideas.");
  if (together("Mo", "Ma")) add("Chandra Mangala", "Moon and Mars are in the same sign.", "Drive for earning; also a quick temper.", "mixed");
  for (const [p, [name, meaning]] of Object.entries(MAHAPURUSHA)) {
    if (KENDRA.includes(pos[p].house) && (ownSign(p, pos[p].sign) || pos[p].sign === EXALT[p]))
      add(`${name} (Pancha Mahapurusha)`, `${NAME[p]} is ${dignity(p, pos[p]).toLowerCase()} in the ${house(pos[p].house)} house, a kendra.`, `${meaning[0].toUpperCase()}${meaning.slice(1)}.`);
  }
  const others = ["Ma", "Me", "Ju", "Ve", "Sa"];
  const second = others.filter((p) => from("Mo", p) === 2), twelfth = others.filter((p) => from("Mo", p) === 12);
  const names = (l) => l.map((p) => NAME[p]).join(", ");
  if (second.length && twelfth.length) add("Durudhara", `${names(second)} in the 2nd and ${names(twelfth)} in the 12th from the Moon.`, "Steady means, generosity and comfort.");
  else if (second.length) add("Sunapha", `${names(second)} in the 2nd from the Moon.`, "Self-earned wealth and intelligence.");
  else if (twelfth.length) add("Anapha", `${names(twelfth)} in the 12th from the Moon.`, "Good health of mind, dignity and ease.");
  else if (!others.some((p) => KENDRA.includes(from("Mo", p)))) add("Kemadruma", "No planet in the 2nd, 12th or a kendra from the Moon.", "Periods of feeling unsupported; effort and company help.", "care");

  const adhi = ["Me", "Ju", "Ve"].filter((p) => [6, 7, 8].includes(from("Mo", p)));
  if (adhi.length === 3) add("Adhi", "Mercury, Jupiter and Venus fall in the 6th, 7th or 8th from the Moon.", "Leadership, comfort and victory over opposition.");
  const amala = ["Me", "Ju", "Ve"].filter((p) => pos[p].house === 10 || from("Mo", p) === 10);
  if (amala.length) add("Amala", `${names(amala)} in the 10th from the ascendant or Moon.`, "A clean name through one's work.");
  if ([6, 8, 12].includes(from("Ju", "Mo")) && !KENDRA.includes(pos.Mo.house)) add("Shakata", `The Moon is in the ${house(from("Ju", "Mo"))} from Jupiter.`, "Ups and downs in fortune.", "care");

  const pairs = new Set();
  for (const a of lords(KENDRA)) for (const b of lords(TRIKONA)) {
    if (a === b || (!together(a, b) && !exchange(a, b))) continue;
    const key = [a, b].sort().join();
    if (pairs.has(key)) continue;
    pairs.add(key);
    add("Raja Yoga", `${NAME[a]} (kendra lord) and ${NAME[b]} (trikona lord) ${together(a, b) ? "are together" : "exchange signs"}.`, "Rise in position and recognition, especially in their periods.");
  }
  const wealth = new Set();
  for (const a of lords([2, 11])) for (const b of lords([1, 5, 9, 2, 11])) {
    if (a === b || (!together(a, b) && !exchange(a, b))) continue;
    const key = [a, b].sort().join();
    if (wealth.has(key)) continue;
    wealth.add(key);
    add("Dhana Yoga", `${NAME[a]} (lord of the 2nd or 11th) ${together(a, b) ? "is with" : "exchanges signs with"} ${NAME[b]}.`, "Good capacity to gather wealth.");
  }
  const mine = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"];
  for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
    const a = mine[i], b = mine[j];
    if (!together(a, b) && exchange(a, b)) add("Parivartana (exchange)", `${NAME[a]} and ${NAME[b]} sit in each other's signs.`, "The two houses involved work as one.", "mixed");
  }
  for (const h of [6, 8, 12]) {
    const p = lordOf(pos.As.sign + h - 1);
    if ([6, 8, 12].includes(pos[p].house) && pos[p].house !== h) add("Viparita Raja Yoga", `${NAME[p]}, lord of the ${house(h)}, is placed in the ${house(pos[p].house)}.`, "Gains that come out of difficulty.");
  }
  for (const p of SEVEN) {
    if (pos[p].sign !== mod(EXALT[p] + 6, 12)) continue;
    const helpers = [lordOf(pos[p].sign), SEVEN.find((q) => EXALT[q] === pos[p].sign)].filter(Boolean)
      .filter((q) => KENDRA.includes(pos[q].house) || KENDRA.includes(from("Mo", q)));
    if (helpers.length) add("Neecha Bhanga", `${NAME[p]} is debilitated, but ${names([...new Set(helpers)])} stands in a kendra.`, "The weakness is cancelled and can turn into strength.");
    else add("Debilitated planet", `${NAME[p]} is debilitated in ${SIGNS[pos[p].sign]}.`, "Its matters need patience and care.", "care");
  }
  const arc = SEVEN.map((p) => mod(pos[p].lon - pos.Ra.lon, 360));
  if (arc.every((a) => a < 180) || arc.every((a) => a > 180)) add("Kala Sarpa", "All seven planets lie on one side of the Rahu–Ketu axis.", "Tradition reads delays and sudden turns; judge with the rest of the chart.", "care");
  const kuja = kujaDosha(pos);
  if (kuja.present) add("Kuja (Mangal) Dosha", kuja.basis, kuja.cancel || "Weighed in marriage matching.", kuja.cancel ? "mixed" : "care");
  return { pos, yogas: found };
}

// Saturn's 7½ years: transit Saturn in the 12th, 1st or 2nd from the natal Moon.
export function sadeSati(natal, transit) {
  const moon = positions(natal).Mo.sign, saturn = positions(transit).Sa.sign, h = nth(moon, saturn);
  const phase = { 12: "first phase (12th from the Moon)", 1: "peak phase (over the Moon sign)", 2: "last phase (2nd from the Moon)", 4: "Ardhashtama (4th from the Moon)", 8: "Ashtama Shani (8th from the Moon)" }[h];
  return { moon, saturn, house: h, active: [12, 1, 2].includes(h), phase: phase || "" };
}

// ---------------------------------------------------------------- Jaimini
const KARAKAS = [["AK", "Atma Karaka", "the soul, the self"], ["AmK", "Amatya Karaka", "career and advisers"], ["BK", "Bhratri Karaka", "brothers, sisters, guru"],
  ["MK", "Matri Karaka", "mother"], ["PuK", "Putra Karaka", "children"], ["GK", "Gnati Karaka", "rivals, illness, relatives"], ["DK", "Dara Karaka", "spouse"]];
const FORWARD = [0, 1, 2, 6, 7, 8]; // signs counted forward in K.N. Rao's Chara Dasha
const CHARA_KARAKAMSHA = { Su: "public life, government, authority", Mo: "arts, comfort, public dealing", Ma: "engineering, fire, courage, defence",
  Me: "trade, writing, calculation", Ju: "teaching, counsel, scripture", Ve: "vehicles, luxury, relationships, arts", Sa: "steady labour, service, tradition",
  Ra: "technology, foreign things, unusual paths", Ke: "mathematics, healing, spiritual search" };

// Sign drishti: movable signs see fixed signs (except the next), fixed see movable (except the previous), dual see each other.
export function signAspects(s) {
  return Array.from({ length: 12 }, (_, t) => t).filter((t) => t !== s && (modality(s) === 2 ? modality(t) === 2
    : modality(s) === 0 ? modality(t) === 1 && t !== mod(s + 1, 12) : modality(t) === 0 && t !== mod(s - 1, 12)));
}

// Scorpio and Aquarius have two lords: use the one joined by more planets, then the one further advanced.
function strongLord(pos, sign) {
  if (sign !== 7 && sign !== 10) return lordOf(sign);
  const [a, b] = sign === 7 ? ["Ma", "Ke"] : ["Sa", "Ra"];
  if (pos[a].sign === sign && pos[b].sign !== sign) return b;
  if (pos[b].sign === sign && pos[a].sign !== sign) return a;
  const company = (p) => GRAHAS.filter((q) => q !== p && pos[q].sign === pos[p].sign).length;
  if (company(a) !== company(b)) return company(a) > company(b) ? a : b;
  return pos[a].deg >= pos[b].deg ? a : b;
}

function charaYears(pos, sign) {
  if (sign === 7 || sign === 10) {
    const [a, b] = sign === 7 ? ["Ma", "Ke"] : ["Sa", "Ra"];
    if (pos[a].sign === sign && pos[b].sign === sign) return { years: 12, lord: a };
  }
  const lord = strongLord(pos, sign);
  const count = FORWARD.includes(sign) ? nth(sign, pos[lord].sign) : nth(pos[lord].sign, sign);
  return { years: count === 1 ? 12 : count - 1, lord };
}

const addYears = (date, years) => { const d = new Date(date.getTime()); d.setUTCFullYear(d.getUTCFullYear() + Math.floor(years)); return new Date(d.getTime() + (years % 1) * 365.2425 * 86400000); };

export function jaimini(chart, birthDate, today = new Date()) {
  const pos = positions(chart), d9 = varga(pos, 9);
  const karakas = SEVEN.slice().sort((a, b) => pos[b].deg - pos[a].deg)
    .map((p, i) => ({ code: KARAKAS[i][0], name: KARAKAS[i][1], about: KARAKAS[i][2], planet: p, deg: pos[p].deg, sign: pos[p].sign }));
  const ak = karakas[0].planet, karakamsha = d9[ak];
  const inKarakamsha = Array.from({ length: 12 }, (_, i) => ({ house: i + 1, sign: mod(karakamsha + i, 12),
    planets: GRAHAS.filter((p) => d9[p] === mod(karakamsha + i, 12)) })).filter((h) => h.planets.length);
  const careerHints = GRAHAS.filter((p) => p !== ak && (d9[p] === karakamsha || signAspects(karakamsha).includes(d9[p])))
    .map((p) => ({ planet: p, joined: d9[p] === karakamsha, meaning: CHARA_KARAKAMSHA[p] }));
  const arudhas = Array.from({ length: 12 }, (_, i) => {
    const sign = mod(pos.As.sign + i, 12), lord = strongLord(pos, sign);
    let a = mod(pos[lord].sign + nth(sign, pos[lord].sign) - 1, 12);
    const moved = a === sign || a === mod(sign + 6, 12);
    if (moved) a = mod(a + 9, 12);
    return { house: i + 1, label: i === 0 ? "AL" : i === 11 ? "UL" : "A" + (i + 1), sign: a, lord, moved };
  });
  const lagna = pos.As.sign, step = FORWARD.includes(mod(lagna + 8, 12)) ? 1 : -1;
  const born = new Date(birthDate + "T12:00:00Z");
  const dashas = [];
  let start = born;
  // one full round of twelve signs, repeated as long as needed to reach the next few years
  for (let i = 0; i < 48 && (i < 12 || start <= addYears(today, 5)); i++) {
    const sign = mod(lagna + step * i, 12), { years, lord } = charaYears(pos, sign), end = addYears(start, years);
    const subs = Array.from({ length: 12 }, (_, k) => ({ sign: mod(sign + step * (k + 1), 12),
      start: addYears(start, (years * k) / 12), end: addYears(start, (years * (k + 1)) / 12) }));
    dashas.push({ sign, lord, years, start, end, current: today >= start && today < end, antar: subs,
      planets: GRAHAS.filter((p) => pos[p].sign === sign), houseFromLagna: nth(lagna, sign) });
    start = end;
  }
  return { pos, d9, karakas, karakamsha, inKarakamsha, careerHints, arudhas, dashas, direction: step };
}

// ---------------------------------------------------------------- Bhrigu Nandi Nadi (R.G. Rao's sign-relation method)
export const BNN_KARAKA = {
  Su: "father, soul, authority, government", Mo: "mother, mind, travel, change", Ma: "brothers, courage, land, energy (husband in a woman's chart)",
  Me: "education, speech, trade, friends", Ju: "the self (jiva), wisdom, children, guidance", Ve: "wife, wealth, vehicles, comfort (the self in a woman's chart)",
  Sa: "work and profession, duty, delay", Ra: "foreign matters, ambition, paternal grandfather", Ke: "detachment, healing, obstacles, maternal grandfather" };
const BNN_TRAIT = { Su: "authority and recognition", Mo: "movement, change and the public", Ma: "energy, technical work, property or quarrels",
  Me: "learning, trade and communication", Ju: "growth, respect and good counsel", Ve: "money, comfort, art and partnership",
  Sa: "hard work, structure and slow results", Ra: "foreign links, technology and sudden expansion", Ke: "breaks, research and spiritual turns" };
const BNN_LINKS = [[1, "same sign", 1], [5, "5th (same direction)", 2], [9, "9th (same direction)", 2], [2, "2nd (next in line)", 3], [12, "12th (just behind)", 4], [7, "7th (facing)", 5]];

export function bhriguNandi(chart, birthDate, gender = "", today = new Date()) {
  const pos = positions(chart);
  // a retrograde planet also acts from the previous sign
  const seats = (p) => (pos[p].retro ? [pos[p].sign, mod(pos[p].sign - 1, 12)] : [pos[p].sign]);
  const exchanged = {};
  for (const a of SEVEN) for (const b of SEVEN) if (a !== b && ownSign(a, pos[b].sign) && ownSign(b, pos[a].sign) && pos[a].sign !== pos[b].sign) exchanged[a] = b;
  const linksFrom = (signs, self) => {
    const out = [];
    for (const [h, label, rank] of BNN_LINKS) {
      for (const q of GRAHAS) {
        if (q === self || out.some((x) => x.planet === q)) continue;
        const hit = signs.find((s) => seats(q).some((t) => nth(s, t) === h));
        if (hit !== undefined) out.push({ planet: q, house: h, label, rank, trait: BNN_TRAIT[q] });
      }
    }
    return out.sort((a, b) => a.rank - b.rank);
  };
  const planets = GRAHAS.map((p) => ({ planet: p, sign: pos[p].sign, retro: pos[p].retro, karaka: BNN_KARAKA[p],
    exchange: exchanged[p] || "", links: linksFrom(seats(p), p) }));
  const self = gender === "female" ? "Ve" : "Ju";
  const main = [[self, "Self"], ["Sa", "Profession"], [gender === "female" ? "Ma" : "Ve", gender === "female" ? "Husband" : "Wife and wealth"],
    ["Su", "Father"], ["Mo", "Mother"], ["Me", "Education"]];
  // Progression: Jupiter moves one sign for each year of age, starting in its birth sign.
  const born = new Date(birthDate + "T12:00:00Z");
  const age = Math.max(0, Math.floor((today - born) / (365.2425 * 86400000)));
  const progression = Array.from({ length: 12 }, (_, i) => {
    const year = age + i, sign = mod(pos.Ju.sign + year, 12);
    return { age: year + 1, from: addYears(born, year), to: addYears(born, year + 1), sign,
      contacts: GRAHAS.filter((q) => seats(q).some((t) => [1, 5, 9, 2].includes(nth(sign, t)))) };
  });
  return { pos, planets, main: main.map(([p, topic]) => ({ topic, ...planets.find((x) => x.planet === p) })), progression, self, traits: BNN_TRAIT };
}

// ---------------------------------------------------------------- Nakshatra Nadi: the general star-lord principle
const DASHA = ["Ke", "Ve", "Su", "Mo", "Ma", "Ra", "Ju", "Sa", "Me"];
const YEARS = [7, 20, 6, 10, 7, 18, 16, 19, 17];
export function subLordOf(lon) {
  const span = 360 / 27, star = Math.floor(mod(lon, 360) / span);
  let frac = (mod(lon, 360) - star * span) / span, i = star % 9;
  for (let step = 0; step < 8; step++, i = (i + 1) % 9) {
    if (frac < YEARS[i] / 120) break;
    frac -= YEARS[i] / 120;
  }
  return DASHA[i];
}
const HOUSE_WORDS = { 1: "self and health", 2: "money and family", 3: "effort and siblings", 4: "home and property", 5: "children and creativity",
  6: "service, debts and competition", 7: "marriage and partners", 8: "sudden change and obstacles", 9: "fortune and higher learning",
  10: "career and standing", 11: "gains and wishes", 12: "expense, travel abroad and rest" };
const SUPPORT = [1, 2, 3, 6, 10, 11], TESTING = [8, 12];

export function nakshatraNadi(chart) {
  const pos = positions(chart);
  const houses = (p) => {
    const owned = Array.from({ length: 12 }, (_, i) => i + 1).filter((h) => lordOf(pos.As.sign + h - 1) === p);
    // Rahu and Ketu own no sign: they carry the houses of their sign lord
    const carried = p === "Ra" || p === "Ke" ? Array.from({ length: 12 }, (_, i) => i + 1).filter((h) => lordOf(pos.As.sign + h - 1) === lordOf(pos[p].sign)) : owned;
    return [...new Set([pos[p].house, ...carried])];
  };
  const rows = GRAHAS.map((p) => {
    const starLord = DASHA[pos[p].star % 9], subLord = subLordOf(pos[p].lon);
    const source = houses(p), result = houses(starLord), quality = houses(subLord);
    const good = quality.filter((h) => SUPPORT.includes(h)).length, hard = quality.filter((h) => TESTING.includes(h)).length;
    return { planet: p, star: pos[p].star, pada: pos[p].pada, deity: DEITIES[pos[p].star], symbol: SYMBOLS[pos[p].star], starLord, subLord,
      source, result, quality, verdict: good > hard ? "supportive" : hard > good ? "testing" : "mixed",
      words: result.map((h) => HOUSE_WORDS[h]) };
  });
  const moon = pos.Mo.star;
  return { pos, rows, janma: { star: moon, pada: pos.Mo.pada, deity: DEITIES[moon], symbol: SYMBOLS[moon], lord: DASHA[moon % 9] }, houseWords: HOUSE_WORDS };
}

// ---------------------------------------------------------------- marriage matching
const GANA = "DMRMDMDDRRMMDRDRDRRMMDRRMMD"; // Deva, Manushya, Rakshasa by nakshatra
const GANA_NAME = { D: "Deva", M: "Manushya", R: "Rakshasa" };
const YONI_NAMES = ["Horse", "Elephant", "Sheep", "Serpent", "Dog", "Cat", "Rat", "Cow", "Buffalo", "Tiger", "Deer", "Monkey", "Mongoose", "Lion"];
const YONI_OF = [0, 1, 2, 3, 3, 4, 5, 2, 5, 6, 6, 7, 8, 9, 8, 9, 10, 10, 4, 11, 12, 11, 13, 0, 13, 7, 1];
export const YONI_POINTS = [
  [4, 2, 2, 3, 2, 2, 2, 1, 0, 1, 3, 3, 2, 1], [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0], [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2], [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1], [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [2, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2], [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1], [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 0, 1, 4, 1, 1, 2, 1], [3, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1], [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2], [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4]];
export const MAITRI_POINTS = { // moon-sign lords, in the order Su Mo Ma Me Ju Ve Sa
  Su: [5, 5, 5, 4, 5, 0, 0], Mo: [5, 5, 4, 1, 4, 0.5, 0.5], Ma: [5, 4, 5, 0.5, 5, 3, 0.5], Me: [4, 1, 0.5, 5, 0.5, 5, 4],
  Ju: [5, 4, 5, 0.5, 5, 0.5, 3], Ve: [0, 0.5, 3, 5, 0.5, 5, 5], Sa: [0, 0.5, 0.5, 4, 3, 5, 5] };
const VARNA = ["Kshatriya", "Vaishya", "Shudra", "Brahmin"]; // by element of the sign
const VARNA_RANK = { Brahmin: 4, Kshatriya: 3, Vaishya: 2, Shudra: 1 };
const VASHYA_NAMES = ["Chatushpada", "Manava", "Jalachara", "Vanachara", "Keeta"];
const VASHYA_POINTS = [[2, 1, 1, 0, 1], [1, 2, 0.5, 0, 1], [1, 0.5, 2, 1, 1], [0, 0, 0, 2, 0], [1, 1, 1, 0, 2]]; // girl row, boy column
function vashya(x) {
  if (x.sign === 8) return x.deg < 15 ? 1 : 0;
  if (x.sign === 9) return x.deg < 15 ? 0 : 2;
  return [0, 0, 1, 2, 3, 1, 1, 4, 1, 0, 1, 2][x.sign];
}
const NADI_NAMES = ["Adi", "Madhya", "Antya"];
const nadiOf = (star) => [0, 1, 2, 2, 1, 0][star % 6];
const GANA_POINTS = { DD: 6, MM: 6, RR: 6, DM: 6, MD: 5, DR: 1, RD: 1, MR: 0, RM: 0 }; // key: boy then girl
const RAJJU_NAMES = ["Pada (feet)", "Kati (waist)", "Nabhi (navel)", "Kantha (neck)", "Shiro (head)"];
const rajju = (star) => [0, 1, 2, 3, 4, 3, 2, 1, 0][star % 9];
const VEDHA = [[0, 17], [1, 16], [2, 15], [3, 14], [5, 21], [6, 20], [7, 19], [8, 18], [9, 26], [10, 25], [11, 24], [12, 23], [4, 13], [4, 22], [13, 22]];
const VASYA_SIGNS = [[4, 7], [3, 6], [5], [7, 8], [6], [11, 2], [9, 5], [3], [11], [0, 10], [0], [9]];

export function kujaDosha(pos) {
  const bad = [1, 2, 4, 7, 8, 12];
  const from = [["the ascendant", "As"], ["the Moon", "Mo"], ["Venus", "Ve"]]
    .map(([label, r]) => [label, nth(pos[r].sign, pos.Ma.sign)]).filter(([, h]) => bad.includes(h));
  const present = from.length > 0;
  const strong = ownSign("Ma", pos.Ma.sign) || pos.Ma.sign === EXALT.Ma;
  const jupiter = pos.Ju.sign === pos.Ma.sign || [5, 7, 9].includes(nth(pos.Ju.sign, pos.Ma.sign));
  return { present, from, basis: present ? `Mars is in the ${from.map(([l, h]) => `${house(h)} from ${l}`).join(", ")}.` : "Mars is not in the 1st, 2nd, 4th, 7th, 8th or 12th from the ascendant, Moon or Venus.",
    cancel: present && strong ? "Softened: Mars is in its own or exaltation sign." : present && jupiter ? "Softened: Jupiter joins or aspects Mars." : "" };
}

export function matchCharts(brideChart, groomChart) {
  const f = positions(brideChart), m = positions(groomChart); // f = bride, m = groom
  const fm = f.Mo, mm = m.Mo, fl = lordOf(fm.sign), ml = lordOf(mm.sign);
  const kootas = [];
  const add = (name, max, score, bride, groom, note) => kootas.push({ name, max, score, bride, groom, note });

  const fv = VARNA[fm.sign % 4], mv = VARNA[mm.sign % 4];
  add("Varna", 1, VARNA_RANK[mv] >= VARNA_RANK[fv] ? 1 : 0, fv, mv, "Temperament of the Moon signs: the groom's should equal or exceed the bride's.");
  const fva = vashya(fm), mva = vashya(mm);
  add("Vashya", 2, VASHYA_POINTS[fva][mva], VASHYA_NAMES[fva], VASHYA_NAMES[mva], "Mutual influence. Traditions differ on some half points.");
  const count = (a, c) => mod(c - a, 27) + 1;
  const tara = (a, c) => ![3, 5, 7].includes(count(a, c) % 9);
  add("Tara", 3, (tara(fm.star, mm.star) ? 1.5 : 0) + (tara(mm.star, fm.star) ? 1.5 : 0), STARS[fm.star], STARS[mm.star], "Birth stars counted both ways; the 3rd, 5th and 7th groups are unfavourable.");
  const fy = YONI_OF[fm.star], my = YONI_OF[mm.star];
  add("Yoni", 4, YONI_POINTS[fy][my], YONI_NAMES[fy], YONI_NAMES[my], "Physical and instinctive harmony.");
  add("Graha Maitri", 5, MAITRI_POINTS[fl][SEVEN.indexOf(ml)], NAME[fl], NAME[ml], "Friendship between the Moon-sign lords.");
  const fg = GANA[fm.star], mg = GANA[mm.star];
  add("Gana", 6, GANA_POINTS[mg + fg], GANA_NAME[fg], GANA_NAME[mg], "Nature and outlook. Some tables score mixed pairs differently.");
  const apart = nth(fm.sign, mm.sign), friendly = fl === ml || (relation(fl, ml) > 0 && relation(ml, fl) > 0);
  const bhakootBad = [2, 12, 5, 9, 6, 8].includes(apart);
  add("Bhakoot", 7, bhakootBad ? 0 : 7, SIGNS[fm.sign], SIGNS[mm.sign],
    bhakootBad ? `Moon signs are ${apart}/${nth(mm.sign, fm.sign)} apart.${friendly ? " Exception: the sign lords are the same or mutual friends, so tradition treats the dosha as cancelled." : ""}` : "Moon-sign distance is favourable.");
  const fn = nadiOf(fm.star), mn = nadiOf(mm.star);
  const nadiExcused = fn === mn && ((fm.sign === mm.sign && fm.star !== mm.star) || (fm.star === mm.star && (fm.sign !== mm.sign || fm.pada !== mm.pada)));
  add("Nadi", 8, fn === mn ? 0 : 8, NADI_NAMES[fn], NADI_NAMES[mn],
    fn === mn ? `Same Nadi.${nadiExcused ? " A common exception applies (same sign with different stars, or same star with different sign or pada)." : ""}` : "Different Nadis: favourable.");
  const total = kootas.reduce((s, k) => s + k.score, 0);

  const n = count(fm.star, mm.star), por = [];
  const p = (name, result, why) => por.push({ name, result, why });
  p("Dina", [2, 4, 6, 8, 0].includes(n % 9) ? "yes" : "no", `The groom's star is ${n} from the bride's.`);
  p("Gana", fg === "R" && mg !== "R" ? "no" : fg === mg ? "yes" : "partial", `Bride ${GANA_NAME[fg]}, groom ${GANA_NAME[mg]}.`);
  p("Mahendra", [4, 7, 10, 13, 16, 19, 22, 25].includes(n) ? "yes" : "no", `Count ${n}; 4, 7, 10 … 25 give Mahendra.`);
  p("Stree Deergha", n > 13 ? "yes" : n >= 9 ? "partial" : "no", `Count ${n}; more than 13 is good.`);
  p("Yoni", YONI_POINTS[fy][my] === 0 ? "no" : YONI_POINTS[fy][my] === 1 ? "partial" : "yes", `Bride ${YONI_NAMES[fy]}, groom ${YONI_NAMES[my]}.`);
  p("Rasi", [6, 8, 12].includes(apart) ? "no" : apart === 2 ? "partial" : "yes", `The groom's sign is ${apart} from the bride's.`);
  const friendship = relation(fl, ml) + relation(ml, fl);
  p("Rasi Adhipati", fl === ml || friendship > 0 ? "yes" : friendship === 0 ? "partial" : "no", `Sign lords ${NAME[fl]} and ${NAME[ml]}.`);
  p("Vasya", VASYA_SIGNS[fm.sign].includes(mm.sign) || VASYA_SIGNS[mm.sign].includes(fm.sign) ? "yes" : "no", `${SIGNS[fm.sign]} and ${SIGNS[mm.sign]}.`);
  p("Rajju", rajju(fm.star) === rajju(mm.star) ? "no" : "yes", `Bride ${RAJJU_NAMES[rajju(fm.star)]}, groom ${RAJJU_NAMES[rajju(mm.star)]}. They should differ.`);
  const vedha = VEDHA.some(([x, y]) => (x === fm.star && y === mm.star) || (y === fm.star && x === mm.star));
  p("Vedha", vedha ? "no" : "yes", vedha ? "These two stars obstruct each other." : "No obstruction between the stars.");

  const fk = kujaDosha(f), mk = kujaDosha(m);
  const kuja = { bride: fk, groom: mk, verdict: fk.present === mk.present
    ? (fk.present ? "Both charts carry Kuja dosha; tradition treats it as balanced." : "Neither chart carries Kuja dosha.")
    : `Only the ${fk.present ? "bride's" : "groom's"} chart carries Kuja dosha${(fk.cancel || mk.cancel) ? ", and it is softened" : ""}.` };
  const grade = total >= 32 ? "Excellent" : total >= 24 ? "Good" : total >= 18 ? "Acceptable" : "Below the usual minimum of 18";
  return { bride: f, groom: m, kootas, total, grade, poruthams: por, agreed: por.filter((x) => x.result === "yes").length, kuja };
}
