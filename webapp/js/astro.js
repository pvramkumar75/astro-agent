// Astronomy core: JPL DE440 positions, nutation, precession, houses, KP divisions, time zones.
// A line-by-line port of astroagent/ephem.py, houses.py and kp.py (checked against them).

export const J2000 = 2451545.0;
const C_KM_S = 299792.458;
const ARCSEC = Math.PI / (180 * 3600);
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const mod = (a, n) => ((a % n) + n) % n;

export const BODY_IDS = { Su: 10, Mo: 301, Me: 1, Ve: 2, Ma: 4, Ju: 5, Sa: 6, Ur: 7, Ne: 8, Pl: 9 };

// ---------------------------------------------------------------- ephemeris file
let K = null;

export function loadKernel(buffer) {
  const bytes = new Uint8Array(buffer);
  const magic = String.fromCharCode(...bytes.slice(0, 6));
  if (magic !== "AEPH1\n") throw new Error("The planet data file is damaged.");
  const view = new DataView(buffer);
  const size = view.getUint32(6, true);
  const meta = JSON.parse(new TextDecoder().decode(bytes.slice(10, 10 + size)));
  const segments = {};
  for (const s of meta.segments) segments[s.target] = s;
  K = { view, head: meta.head, base: 10 + size, segments, cache: new Map() };
}

export const kernelReady = () => K !== null;

function record(seg, index) {
  const key = seg.target * 1e7 + index;
  let rec = K.cache.get(key);
  if (rec) return rec;
  const head = K.head, n = seg.ncoef;
  const part = head * 8 + (n - head) * 4;
  const off = K.base + seg.offset + index * part * 3;
  rec = [];
  for (let axis = 0; axis < 3; axis++) {
    const start = off + axis * part;
    const c = new Float64Array(n);
    for (let i = 0; i < head; i++) c[i] = K.view.getFloat64(start + i * 8, true);
    for (let i = head; i < n; i++) c[i] = K.view.getFloat32(start + head * 8 + (i - head) * 4, true);
    rec.push(c);
  }
  if (K.cache.size > 4000) K.cache.clear();
  K.cache.set(key, rec);
  return rec;
}

function state(target, et) {
  if (!K) throw new Error("The planet data has not been downloaded yet. Check the internet connection, then close and reopen the app.");
  const seg = K.segments[target];
  const index = Math.floor((et - seg.init) / seg.intlen);
  if (!(index >= 0 && index < seg.n)) throw new Error("Dates from 1900 to 2100 are supported.");
  const n = seg.ncoef, radius = seg.intlen / 2;
  const x = (et - (seg.init + index * seg.intlen + radius)) / radius;
  const t = [1, x], dt = [0, 1];
  for (let k = 2; k < n; k++) {
    t.push(2 * x * t[k - 1] - t[k - 2]);
    dt.push(2 * t[k - 1] + 2 * x * dt[k - 1] - dt[k - 2]);
  }
  const rec = record(seg, index);
  const pos = [], vel = [];
  for (let axis = 0; axis < 3; axis++) {
    const c = rec[axis];
    let p = 0, v = 0;
    for (let i = 0; i < n; i++) { p += c[i] * t[i]; v += c[i] * dt[i]; }
    pos.push(p); vel.push(v / radius);
  }
  return [pos, vel];
}

function barycentric(body, et) {
  if (body === 301 || body === 399) {
    const [p1, v1] = state(3, et), [p2, v2] = state(body, et);
    return [p1.map((a, i) => a + p2[i]), v1.map((a, i) => a + v2[i])];
  }
  return state(body, et);
}

// ---------------------------------------------------------------- time scales
const DT_TABLE = [[1900, -2.8], [1910, 10.4], [1920, 21.2], [1930, 24.0], [1940, 24.3], [1950, 29.1], [1955, 31.1],
  [1960, 33.2], [1965, 35.7], [1970, 40.2], [1975, 45.5], [1980, 50.5], [1985, 54.3], [1990, 56.9], [1995, 60.8],
  [2000, 63.8], [2005, 64.7], [2010, 66.1], [2015, 67.7], [2020, 69.4], [2023, 69.2], [2026, 69.1], [2035, 70.5],
  [2050, 75.0], [2075, 95.0], [2101, 130.0]];

export function deltaT(jdUt) {
  const year = 2000 + (jdUt - J2000) / 365.25;
  if (year <= DT_TABLE[0][0]) return DT_TABLE[0][1];
  for (let i = 0; i < DT_TABLE.length - 1; i++) {
    const [y0, v0] = DT_TABLE[i], [y1, v1] = DT_TABLE[i + 1];
    if (year <= y1) return v0 + (v1 - v0) * (year - y0) / (y1 - y0);
  }
  return DT_TABLE[DT_TABLE.length - 1][1];
}

export const centuriesTT = (jdUt) => (jdUt + deltaT(jdUt) / 86400 - J2000) / 36525;

export const meanObliquity = (t) => (84381.406 - 46.836769 * t - 0.0001831 * t * t + 0.0020034 * t ** 3) * ARCSEC;

const NUT = [
  [0, 0, 0, 0, 1, -171996, -174.2, 92025, 8.9], [-2, 0, 0, 2, 2, -13187, -1.6, 5736, -3.1],
  [0, 0, 0, 2, 2, -2274, -0.2, 977, -0.5], [0, 0, 0, 0, 2, 2062, 0.2, -895, 0.5],
  [0, 1, 0, 0, 0, 1426, -3.4, 54, -0.1], [0, 0, 1, 0, 0, 712, 0.1, -7, 0],
  [-2, 1, 0, 2, 2, -517, 1.2, 224, -0.6], [0, 0, 0, 2, 1, -386, -0.4, 200, 0],
  [0, 0, 1, 2, 2, -301, 0, 129, -0.1], [-2, -1, 0, 2, 2, 217, -0.5, -95, 0.3],
  [-2, 0, 1, 0, 0, -158, 0, 0, 0], [-2, 0, 0, 2, 1, 129, 0.1, -70, 0],
  [0, 0, -1, 2, 2, 123, 0, -53, 0], [2, 0, 0, 0, 0, 63, 0, 0, 0],
  [0, 0, 1, 0, 1, 63, 0.1, -33, 0], [2, 0, -1, 2, 2, -59, 0, 26, 0],
  [0, 0, -1, 0, 1, -58, -0.1, 32, 0], [0, 0, 1, 2, 1, -51, 0, 27, 0],
  [-2, 0, 2, 0, 0, 48, 0, 0, 0], [0, 0, -2, 2, 1, 46, 0, -24, 0],
  [2, 0, 0, 2, 2, -38, 0, 16, 0], [0, 0, 2, 2, 2, -31, 0, 13, 0],
  [0, 0, 2, 0, 0, 29, 0, 0, 0], [-2, 0, 1, 2, 2, 29, 0, -12, 0],
  [0, 0, 0, 2, 0, 26, 0, 0, 0]];

export function nutation(t) {
  const args = [
    297.85036 + 445267.111480 * t - 0.0019142 * t * t + t ** 3 / 189474,
    357.52772 + 35999.050340 * t - 0.0001603 * t * t - t ** 3 / 300000,
    134.96298 + 477198.867398 * t + 0.0086972 * t * t + t ** 3 / 56250,
    93.27191 + 483202.017538 * t - 0.0036825 * t * t + t ** 3 / 327270,
    125.04452 - 1934.136261 * t + 0.0020708 * t * t + t ** 3 / 450000].map((v) => v * D2R);
  let psi = 0, eps = 0;
  for (const r of NUT) {
    const a = r[0] * args[0] + r[1] * args[1] + r[2] * args[2] + r[3] * args[3] + r[4] * args[4];
    psi += (r[5] + r[6] * t) * Math.sin(a);
    eps += (r[7] + r[8] * t) * Math.cos(a);
  }
  return [psi * 1e-4 * ARCSEC, eps * 1e-4 * ARCSEC];
}

function precess(v, t) {
  const zeta = (2.650545 + 2306.083227 * t + 0.2988499 * t * t + 0.01801828 * t ** 3) * ARCSEC;
  const z = (-2.650545 + 2306.077181 * t + 1.0927348 * t * t + 0.01826837 * t ** 3) * ARCSEC;
  const theta = (2004.191903 * t - 0.4294934 * t * t - 0.04182264 * t ** 3) * ARCSEC;
  let [x, y, w] = v;
  [x, y] = [x * Math.cos(zeta) - y * Math.sin(zeta), x * Math.sin(zeta) + y * Math.cos(zeta)];
  [x, w] = [x * Math.cos(theta) - w * Math.sin(theta), x * Math.sin(theta) + w * Math.cos(theta)];
  [x, y] = [x * Math.cos(z) - y * Math.sin(z), x * Math.sin(z) + y * Math.cos(z)];
  return [x, y, w];
}

// Apparent ecliptic longitude (degrees) on the mean equinox of date.
export function longitude(body, jdUt) {
  const t = centuriesTT(jdUt);
  const et = t * 36525 * 86400;
  const [earth, earthVel] = barycentric(399, et);
  let light = 0, rel = null, dist = 0;
  for (let i = 0; i < 3; i++) {
    const [target] = barycentric(BODY_IDS[body], et - light);
    rel = target.map((a, k) => a - earth[k]);
    dist = Math.hypot(rel[0], rel[1], rel[2]);
    light = dist / C_KM_S;
  }
  const unit = rel.map((c, k) => c / dist + earthVel[k] / C_KM_S);
  const [x, y, z] = precess(unit, t);
  const eps = meanObliquity(t);
  return mod(Math.atan2(y * Math.cos(eps) + z * Math.sin(eps), x) * R2D, 360);
}

export function meanNode(jdUt) {
  const t = centuriesTT(jdUt);
  return mod(125.0445479 - 1934.1362891 * t + 0.0020754 * t * t + t ** 3 / 467441.0 - t ** 4 / 60616000.0, 360);
}

export function speed(body, jdUt, step = 0.5) {
  let a, b;
  if (body === "Ra" || body === "Ke") { a = meanNode(jdUt - step); b = meanNode(jdUt + step); }
  else { a = longitude(body, jdUt - step); b = longitude(body, jdUt + step); }
  return (mod(b - a + 180, 360) - 180) / (2 * step);
}

// ---------------------------------------------------------------- houses
export function siderealTime(jdUt) {
  const t = centuriesTT(jdUt);
  const era = 360 * (0.7790572732640 + 1.00273781191135448 * (jdUt - J2000));
  const gmst = era + (0.014506 + 4612.156534 * t + 1.3915817 * t * t - 0.00000044 * t ** 3) / 3600;
  const dpsi = nutation(t)[0];
  return mod(gmst + dpsi * Math.cos(meanObliquity(t)) * R2D, 360);
}

export function trueObliquity(jdUt) {
  const t = centuriesTT(jdUt);
  return meanObliquity(t) + nutation(t)[1];
}

const eclFromRa = (ra, eps) => mod(Math.atan2(Math.sin(ra), Math.cos(ra) * Math.cos(eps)) * R2D, 360);

export function ascendant(ramc, lat, eps) {
  const r = ramc * D2R, p = lat * D2R;
  const y = Math.cos(r);
  const x = -(Math.sin(r) * Math.cos(eps) + Math.tan(p) * Math.sin(eps));
  return mod(Math.atan2(y, x) * R2D, 360);
}

function placidusCusp(ramc, lat, eps, house) {
  const offset = { 11: 30, 12: 60, 2: 120, 3: 150 }[house];
  let ra = ramc + offset;
  for (let i = 0; i < 60; i++) {
    const lam = eclFromRa(ra * D2R, eps) * D2R;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const ad = Math.asin(Math.max(-1, Math.min(1, Math.tan(lat * D2R) * Math.tan(dec)))) * R2D;
    let next;
    if (house === 11) next = ramc + (90 + ad) / 3;
    else if (house === 12) next = ramc + 2 * (90 + ad) / 3;
    else if (house === 2) next = ramc + 180 - 2 * (90 - ad) / 3;
    else next = ramc + 180 - (90 - ad) / 3;
    if (Math.abs(next - ra) < 1e-9) { ra = next; break; }
    ra = next;
  }
  return eclFromRa(ra * D2R, eps);
}

export function cuspsFromRamc(ramc, lat, eps) {
  let asc = ascendant(ramc, lat, eps);
  const mc = eclFromRa(ramc * D2R, eps);
  const c = new Array(13).fill(0);
  let note = null;
  c[1] = asc; c[10] = mc;
  if (Math.abs(lat) < 90 - eps * R2D - 0.1) {
    for (const h of [11, 12, 2, 3]) c[h] = placidusCusp(ramc, lat, eps, h);
  } else {
    note = "Placidus houses are undefined inside the polar circle; Porphyry houses were used.";
    if (mod(asc - mc, 360) > 180) { asc = mod(asc + 180, 360); c[1] = asc; }
    const q1 = mod(asc - mc, 360), q2 = mod(mc + 180 - asc, 360);
    c[11] = mc + q1 / 3; c[12] = mc + 2 * q1 / 3; c[2] = asc + q2 / 3; c[3] = asc + 2 * q2 / 3;
  }
  for (const h of [1, 2, 3, 10, 11, 12]) {
    c[h] = mod(c[h], 360);
    c[((h + 5) % 12) + 1] = mod(c[h] + 180, 360);
  }
  return [c.slice(1), note];
}

export function tropicalCusps(jdUt, lat, lon) {
  const ramc = mod(siderealTime(jdUt) + lon, 360);
  return cuspsFromRamc(ramc, lat, trueObliquity(jdUt));
}

export function ramcForAscendant(target, lat, eps) {
  const diff = (r) => mod(ascendant(r, lat, eps) - target + 180, 360) - 180;
  let prevR = 0, prev = diff(0);
  for (let step = 1; step <= 1440; step++) {
    const r = step * 0.25, cur = diff(r);
    if (prev <= 0 && 0 <= cur && cur - prev < 180) {
      let lo = prevR, hi = r;
      for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (diff(mid) <= 0) lo = mid; else hi = mid; }
      return mod(lo, 360);
    }
    prevR = r; prev = cur;
  }
  throw new Error("This horary ascendant cannot rise at this latitude.");
}

// ---------------------------------------------------------------- KP divisions
export const PLANETS = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Ra", "Ke"];
export const NODES = ["Ra", "Ke"];
export const OUTER = ["Ur", "Ne", "Pl"];
export const NAMES = { Su: "Sun", Mo: "Moon", Ma: "Mars", Me: "Mercury", Ju: "Jupiter", Ve: "Venus", Sa: "Saturn",
  Ra: "Rahu", Ke: "Ketu", Fo: "Fortuna", Ur: "Uranus", Ne: "Neptune", Pl: "Pluto" };
export const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius",
  "Capricorn", "Aquarius", "Pisces"];
export const SIGN_LORDS = ["Ma", "Ve", "Me", "Mo", "Su", "Me", "Ve", "Ma", "Ju", "Sa", "Sa", "Ju"];
export const STARS = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya",
  "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha",
  "Jyeshtha", "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha",
  "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"];
export const DASHA_ORDER = ["Ke", "Ve", "Su", "Mo", "Ma", "Ra", "Ju", "Sa", "Me"];
export const DASHA_YEARS = { Ke: 7, Ve: 20, Su: 6, Mo: 10, Ma: 7, Ra: 18, Ju: 16, Sa: 19, Me: 17 };
export const WEEKDAY_LORDS = ["Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Su"]; // Monday first
export const STAR_SPAN = 360 / 27;
export const MOVABLE = [0, 3, 6, 9], FIXED = [1, 4, 7, 10], COMMON = [2, 5, 8, 11];
export const BARREN_SIGNS = [0, 2, 4, 5];

const AYANAMSA_ANCHOR_T = (2450897.98194 - J2000) / 36525;
const AYANAMSA_ANCHOR = 23.741872;

export function ayanamsa(jdUt) {
  const t = centuriesTT(jdUt);
  const prec = (c) => (5028.796195 * c + 1.1054348 * c * c) / 3600;
  return AYANAMSA_ANCHOR + prec(t) - prec(AYANAMSA_ANCHOR_T);
}

export function subChain(lon, depth = 3) {
  lon = mod(lon, 360);
  const star = Math.floor(lon / STAR_SPAN);
  let lordIndex = star % 9;
  let frac = (lon - star * STAR_SPAN) / STAR_SPAN;
  const lords = [DASHA_ORDER[lordIndex]];
  for (let d = 0; d < depth - 1; d++) {
    let acc = 0;
    for (let step = 0; step < 9; step++) {
      const idx = (lordIndex + step) % 9;
      const width = DASHA_YEARS[DASHA_ORDER[idx]] / 120;
      if (frac < acc + width || step === 8) { frac = (frac - acc) / width; lordIndex = idx; break; }
      acc += width;
    }
    lords.push(DASHA_ORDER[lordIndex]);
  }
  return lords;
}

export function describe(lon) {
  lon = mod(lon, 360);
  const sign = Math.floor(lon / 30), star = Math.floor(lon / STAR_SPAN);
  const [starLord, subLord, ssubLord] = subChain(lon);
  return { lon, sign, sign_name: SIGNS[sign], deg: lon - sign * 30, star, star_name: STARS[star],
    pada: Math.floor((lon - star * STAR_SPAN) / (STAR_SPAN / 4)) + 1,
    sign_lord: SIGN_LORDS[sign], star_lord: starLord, sub_lord: subLord, ssub_lord: ssubLord };
}

export function dms(value) {
  const s = Math.round(value * 3600);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}°${p(Math.floor(s / 60) % 60)}'${p(s % 60)}"`;
}

let HORARY = null;
export function horaryTable() {
  if (HORARY) return HORARY;
  const rows = [];
  let start = 0;
  for (let star = 0; star < 27; star++) {
    const first = star % 9;
    for (let step = 0; step < 9; step++) {
      const lord = DASHA_ORDER[(first + step) % 9];
      const end = start + STAR_SPAN * DASHA_YEARS[lord] / 120;
      const pieces = [start];
      const boundary = (Math.floor(start / 30 + 1e-7) + 1) * 30;
      if (start + 1e-7 < boundary && boundary < end - 1e-7) pieces.push(boundary);
      pieces.push(end);
      for (let i = 0; i < pieces.length - 1; i++) {
        rows.push({ number: rows.length + 1, from: pieces[i], to: pieces[i + 1],
          sign: Math.floor((pieces[i] + 1e-7) / 30) % 12, star, star_lord: DASHA_ORDER[first], sub_lord: lord });
      }
      start = end;
    }
  }
  HORARY = rows;
  return rows;
}

export function horaryNumberOf(lon) {
  lon = mod(lon, 360);
  for (const r of horaryTable()) if (r.from - 1e-9 <= lon && lon < r.to - 1e-9) return r.number;
  return 249;
}

// ---------------------------------------------------------------- calendar and time zones
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
export const toJulian = (ms) => J2000 + (ms - J2000_MS) / 86400000;
export const fromJulian = (jd) => J2000_MS + (jd - J2000) * 86400000;

const fmtCache = new Map();
function zoneFormatter(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric",
      month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  }
  return fmtCache.get(tz);
}

// A zone is an IANA name ("Asia/Kolkata") or a fixed offset ("+05:30").
export function zone(tz) {
  const text = String(tz || "").trim();
  if (/^[+-]/.test(text)) {
    const sign = text[0] === "-" ? -1 : 1;
    const [hh, mm] = text.slice(1).split(":");
    const minutes = sign * (parseInt(hh, 10) * 60 + parseInt(mm || "0", 10));
    if (!Number.isFinite(minutes)) throw new Error(`Unknown time zone: ${tz}`);
    return { name: text, offset: () => minutes };
  }
  try { zoneFormatter(text).format(0); } catch (e) {
    throw new Error(`Unknown time zone: "${tz}". Use a name like Asia/Kolkata or an offset like +05:30.`);
  }
  return {
    name: text,
    offset(ms) { // minutes east of UTC at this instant
      const parts = {};
      for (const p of zoneFormatter(text).formatToParts(new Date(ms))) parts[p.type] = p.value;
      const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
      return (local - Math.floor(ms / 1000) * 1000) / 60000; // keeps old seconds-level offsets (LMT)
    },
  };
}

// Local wall-clock fields -> UTC milliseconds (first valid reading, like Python's fold=0).
export function localToUtc(y, mo, d, h, mi, s, z) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let ms = guess - z.offset(guess) * 60000;
  ms = guess - z.offset(ms) * 60000;
  return ms;
}

export function localParts(ms, z) {
  const shifted = new Date(ms + z.offset(ms) * 60000);
  return { y: shifted.getUTCFullYear(), mo: shifted.getUTCMonth() + 1, d: shifted.getUTCDate(),
    h: shifted.getUTCHours(), mi: shifted.getUTCMinutes(), s: shifted.getUTCSeconds(), wd: (shifted.getUTCDay() + 6) % 7 };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const pad = (n) => String(n).padStart(2, "0");
export function fmtDate(ms, z) { const p = localParts(ms, z); return `${pad(p.d)} ${MONTHS[p.mo - 1]} ${p.y}`; }
export function fmtMonth(ms, z) { const p = localParts(ms, z); return `${MONTHS[p.mo - 1]} ${p.y}`; }
export function fmtISODate(ms, z) { const p = localParts(ms, z); return `${p.y}-${pad(p.mo)}-${pad(p.d)}`; }
export function fmtTime(ms, z) { const p = localParts(ms, z); return `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`; }
export function fmtWhen(ms, z) {
  const p = localParts(ms, z);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${pad(p.d)} ${MONTHS[p.mo - 1]} ${p.y}, ${pad(h12)}:${pad(p.mi)} ${p.h < 12 ? "AM" : "PM"}`;
}

export function parseMoment(date, time, tz) {
  const z = zone(tz);
  const [y, mo, d] = String(date).split("-").map((v) => parseInt(v, 10));
  const parts = String(time).split(":").map((v) => parseInt(v, 10));
  while (parts.length < 3) parts.push(0);
  if (![y, mo, d, ...parts].every(Number.isFinite)) throw new Error("Please enter a valid date and time.");
  return { ms: localToUtc(y, mo, d, parts[0], parts[1], parts[2], z), z, y };
}
