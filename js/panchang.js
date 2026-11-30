// Daily Panchangam: a line-by-line port of astroagent/panchang.py (checked against it by tools/parity_compare.py).
import * as A from "./astro.js?v=1.6.1";

const mod = (a, n) => ((a % n) + n) % n;
const D2R = Math.PI / 180, R2D = 180 / Math.PI;

const TITHIS = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami",
  "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi"];
const YOGAS = ["Vishkambha", "Priti", "Ayushman", "Saubhagya", "Shobhana", "Atiganda", "Sukarma", "Dhriti",
  "Shula", "Ganda", "Vriddhi", "Dhruva", "Vyaghata", "Harshana", "Vajra", "Siddhi", "Vyatipata",
  "Variyan", "Parigha", "Shiva", "Siddha", "Sadhya", "Shubha", "Shukla", "Brahma", "Indra", "Vaidhriti"];
const KARANAS_MOVING = ["Bava", "Balava", "Kaulava", "Taitila", "Gara", "Vanija", "Vishti (Bhadra)"];
const MONTHS = ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashwayuja",
  "Kartika", "Margashira", "Pushya", "Magha", "Phalguna"];
const RITUS = ["Vasanta (spring)", "Grishma (summer)", "Varsha (monsoon)", "Sharad (autumn)",
  "Hemanta (pre-winter)", "Shishira (winter)"];
const WEEKDAYS = ["Somavara (Monday)", "Mangalavara (Tuesday)", "Budhavara (Wednesday)", "Guruvara (Thursday)",
  "Shukravara (Friday)", "Shanivara (Saturday)", "Ravivara (Sunday)"];
const SAMVATSARAS = ["Prabhava", "Vibhava", "Shukla", "Pramoda", "Prajapati", "Angirasa", "Shrimukha", "Bhava", "Yuva",
  "Dhatu", "Ishvara", "Bahudhanya", "Pramathi", "Vikrama", "Vrisha", "Chitrabhanu", "Svabhanu", "Tarana",
  "Parthiva", "Vyaya", "Sarvajit", "Sarvadhari", "Virodhi", "Vikriti", "Khara", "Nandana", "Vijaya",
  "Jaya", "Manmatha", "Durmukhi", "Hevilambi", "Vilambi", "Vikari", "Sharvari", "Plava", "Shubhakrit",
  "Shobhakrit", "Krodhi", "Vishvavasu", "Parabhava", "Plavanga", "Kilaka", "Saumya", "Sadharana",
  "Virodhikrit", "Paridhavi", "Pramadicha", "Ananda", "Rakshasa", "Nala", "Pingala", "Kalayukti",
  "Siddharthi", "Raudri", "Durmati", "Dundubhi", "Rudhirodgari", "Raktakshi", "Krodhana", "Akshaya"];
const TARAS = [["Janma", "mixed: your own star, take care with new starts"], ["Sampat", "good: wealth and gains"],
  ["Vipat", "unfavourable: obstacles"], ["Kshema", "good: well-being"],
  ["Pratyak", "unfavourable: opposition"], ["Sadhana", "good: achievement"],
  ["Naidhana", "unfavourable: avoid important starts"], ["Mitra", "good: friendly"],
  ["Parama Mitra", "very good: most friendly"]];
const GOOD_CHANDRA = [1, 3, 6, 7, 10, 11];
const RAHU = [2, 7, 5, 6, 4, 3, 8], YAMAGANDA = [4, 3, 2, 1, 7, 6, 5], GULIKA = [6, 5, 4, 3, 2, 1, 7];
const DURMUHURTA = [[[9, 12], []], [[4], [7]], [[8], []], [[6, 12], []], [[4, 9], []], [[1, 2], []], [[14], []]];
const CHALDEAN = ["Sa", "Ju", "Ma", "Su", "Ve", "Me", "Mo"];
const LAHIRI_T0 = 2435553.5, LAHIRI_AT_T0 = 23.245524743;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function lahiri(jd) {
  const t = A.centuriesTT(jd), t0 = (LAHIRI_T0 - A.J2000) / 36525;
  const prec = (c) => (5028.796195 * c + 1.1054348 * c * c) / 3600;
  return LAHIRI_AT_T0 + prec(t) - prec(t0);
}
export function sunMoon(jd) {
  const ay = lahiri(jd);
  return [mod(A.longitude("Su", jd) - ay, 360), mod(A.longitude("Mo", jd) - ay, 360)];
}
const elongation = (jd) => { const [s, m] = sunMoon(jd); return mod(m - s, 360); };
const moonLon = (jd) => sunMoon(jd)[1];
const yogaLon = (jd) => { const [s, m] = sunMoon(jd); return mod(s + m, 360); };

function crossing(func, jd0, span, size, limit) {
  const start = func(jd0);
  const target = (Math.floor(start / size) + 1) * size;
  const progress = (jd) => mod(func(jd) - start, 360);
  const need = target - start;
  let lo = jd0, hi = jd0;
  while (progress(hi) < need) {
    lo = hi; hi = hi + span;
    if (hi - jd0 > limit) return null;
  }
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (progress(mid) < need) lo = mid; else hi = mid; }
  return hi;
}

function sunEvent(y, mo, d, z, lat, lon, rising) {
  let jd = A.toJulian(A.localToUtc(y, mo, d, rising ? 6 : 18, 0, 0, z));
  for (let i = 0; i < 5; i++) {
    const t = A.centuriesTT(jd);
    const lam = A.longitude("Su", jd) * D2R + A.nutation(t)[0];
    const eps = A.trueObliquity(jd);
    const ra = mod(Math.atan2(Math.sin(lam) * Math.cos(eps), Math.cos(lam)) * R2D, 360);
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const phi = lat * D2R;
    const cosH = (Math.sin(-0.833 * D2R) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (Math.abs(cosH) > 1) return null;
    const h = Math.acos(cosH) * R2D;
    const target = rising ? mod(ra - h, 360) : mod(ra + h, 360);
    const local = mod(A.siderealTime(jd) + lon, 360);
    jd += (mod(target - local + 180, 360) - 180) / 360.98565;
  }
  return jd;
}

function newMoonBefore(jd) {
  const e = elongation(jd);
  const guess = jd - e / 12.19;
  let lo = guess - 1.5, hi = guess + 1.5;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (mod(elongation(mid) + 180, 360) - 180 < 0) lo = mid; else hi = mid; }
  return hi <= jd + 1e-9 ? hi : newMoonBefore(jd - 25);
}

function clock(jd, z, date = null) {
  const ms = A.fromJulian(jd) + 30000; // nearest minute
  const p = A.localParts(ms, z);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  let text = `${h12}:${A.pad(p.mi)} ${p.h < 12 ? "AM" : "PM"}`;
  if (date && `${p.y}-${A.pad(p.mo)}-${A.pad(p.d)}` !== date) text += `, ${MON[p.mo - 1]} ${A.pad(p.d)}`;
  return text;
}
const span = (name, a, b, z, date, extra = {}) => Object.assign({ name, start: clock(a, z, date), end: clock(b, z, date), start_jd: a, end_jd: b }, extra);

function tithiName(i) {
  const paksha = i < 15 ? "Shukla" : "Krishna", n = i % 15;
  if (n === 14) return [paksha, i === 14 ? "Purnima" : "Amavasya"];
  return [paksha, TITHIS[n]];
}
function karanaName(i) {
  if (i === 0) return "Kimstughna";
  if (i >= 57) return ["Shakuni", "Chatushpada", "Naga"][i - 57];
  return KARANAS_MOVING[(i - 1) % 7];
}

function sequence(func, size, names, jd0, jd1, z, step, date) {
  const out = [], count = Math.round(360 / size);
  let jd = jd0, index = Math.floor(func(jd0) / size), begun = null;
  while (jd < jd1) {
    const end = crossing(func, jd, step, size, 3.5);
    out.push({ index, name: names(index), until_jd: end, until: end ? clock(end, z, date) : "", since_jd: begun });
    if (end === null) break;
    begun = end; jd = end + 1e-7; index = (index + 1) % count;
  }
  return out;
}

export function compute(date, lat, lon, tzName, birth = null) {
  const z = A.zone(tzName);
  const [y, m, d] = date.split("-").map(Number);
  lat = parseFloat(lat); lon = parseFloat(lon);
  let rise = sunEvent(y, m, d, z, lat, lon, true);
  let sset = sunEvent(y, m, d, z, lat, lon, false);
  const nd = A.localParts(A.localToUtc(y, m, d + 1, 12, 0, 0, z), z);
  let rise2 = sunEvent(nd.y, nd.mo, nd.d, z, lat, lon, true);
  const polar = rise === null || sset === null || rise2 === null;
  if (polar) { rise = A.toJulian(A.localToUtc(y, m, d, 6, 0, 0, z)); sset = rise + 0.5; rise2 = rise + 1; }
  const weekday = A.localParts(A.fromJulian(rise), z).wd;
  const tithis = sequence(elongation, 12, (i) => tithiName(i % 30).join(" "), rise, rise2, z, 0.25, date);
  const stars = sequence(moonLon, 360 / 27, (i) => A.STARS[i % 27], rise, rise2, z, 0.25, date);
  const yogas = sequence(yogaLon, 360 / 27, (i) => YOGAS[i % 27], rise, rise2, z, 0.25, date);
  const karanas = sequence(elongation, 6, (i) => karanaName(i % 60), rise, rise2, z, 0.125, date);
  for (const s of stars) s.lord = A.DASHA_ORDER[s.index % 9];
  const [sun, moon] = sunMoon(rise);
  for (const s of stars) {
    const when = s.since_jd === null ? rise : s.since_jd + 1e-6;
    s.pada = Math.floor(mod(moonLon(when), 360 / 27) / (360 / 108)) + 1;
  }
  const new1 = newMoonBefore(rise);
  const new2 = crossing(elongation, new1 + 1, 0.5, 360, 40);
  const s1 = Math.floor(sunMoon(new1)[0] / 30), s2 = Math.floor(sunMoon(new2)[0] / 30);
  const monthIndex = (s1 + 1) % 12, adhika = s1 === s2;
  const tithiNow = Math.floor(elongation(rise) / 12);
  const purnimanta = tithiNow < 15 ? monthIndex : (monthIndex + 1) % 12;
  const shaka = monthIndex >= 9 && m <= 4 ? y - 79 : y - 78;
  const dayLen = sset - rise, nightLen = rise2 - sset, part = dayLen / 8;
  const eighth = (n, label, kind) => span(label, rise + (n - 1) * part, rise + n * part, z, null, { kind });
  const periods = [eighth(RAHU[weekday], "Rahu Kalam", "bad"), eighth(YAMAGANDA[weekday], "Yamagandam", "bad"), eighth(GULIKA[weekday], "Gulika Kalam", "bad")];
  const muhurta = dayLen / 15;
  periods.push(span("Abhijit Muhurta", rise + 7 * muhurta, rise + 8 * muhurta, z, null, { kind: "good", note: weekday === 2 ? "Not used on Wednesdays." : "" }));
  const [days, nights] = DURMUHURTA[weekday];
  for (const n of days) periods.push(span("Durmuhurtam", rise + (n - 1) * muhurta, rise + n * muhurta, z, null, { kind: "bad" }));
  for (const n of nights) { const nm = nightLen / 15; periods.push(span("Durmuhurtam (night)", sset + (n - 1) * nm, sset + n * nm, z, date, { kind: "bad" })); }
  periods.sort((a, b) => a.start_jd - b.start_jd);
  const lord = A.WEEKDAY_LORDS[weekday], start = CHALDEAN.indexOf(lord), horas = [];
  for (let i = 0; i < 24; i++) {
    const a = i < 12 ? rise + i * dayLen / 12 : sset + (i - 12) * nightLen / 12;
    const b = a + (i < 12 ? dayLen : nightLen) / 12;
    const planet = CHALDEAN[(start + i) % 7];
    horas.push(span(A.NAMES[planet], a, b, z, date, { planet, night: i >= 12 }));
  }
  const out = { date, place: { lat, lon, tz: tzName }, polar,
    sunrise: clock(rise, z), sunset: clock(sset, z), next_sunrise: clock(rise2, z, date),
    sunrise_jd: rise, sunset_jd: sset, next_sunrise_jd: rise2, vara: WEEKDAYS[weekday], vara_lord: lord,
    tithi: tithis, nakshatra: stars, yoga: yogas, karana: karanas,
    sun_sign: A.SIGNS[Math.floor(sun / 30)], moon_sign: A.SIGNS[Math.floor(moon / 30)],
    masa: (adhika ? "Adhika " : "") + MONTHS[monthIndex], masa_purnimanta: MONTHS[purnimanta],
    paksha: tithiNow < 15 ? "Shukla" : "Krishna", samvatsara: SAMVATSARAS[(shaka + 11) % 60], shaka, vikram: shaka + 135,
    ayana: sun >= 270 || sun < 90 ? "Uttarayana" : "Dakshinayana", ritu: RITUS[Math.floor(monthIndex / 2)],
    periods, horas, ayanamsa: `Lahiri ${A.dms(lahiri(rise))}` };
  if (birth) out.personal = personal(birth, stars, moon);
  return out;
}

export function personal(birth, stars, moonLongitude) {
  const natal = birth.planets.Mo;
  const taras = stars.map((s) => {
    const [name, meaning] = TARAS[mod(s.index - natal.star, 27) % 9];
    return { star: s.name, until: s.until, tara: name, meaning, good: !/^(unfavourable|mixed)/.test(meaning) };
  });
  const house = mod(Math.floor(moonLongitude / 30) - natal.sign, 12) + 1;
  return { birth_star: natal.star_name, birth_sign: natal.sign_name, taras, chandra_house: house, chandrabalam: GOOD_CHANDRA.includes(house) };
}
