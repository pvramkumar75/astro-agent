// Checks the classical systems:  node tools/test_classical.mjs   (run tools/make_webapp_ui.py first)
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const A = await load("webapp/js/astro.js"), E = await load("webapp/js/engine.js"), P = await load("webapp/js/panchang.js");
const C = await load("astroagent/web/classical.js").catch(() => load("webapp/js/classical.js"));
const bin = readFileSync(path.join(ROOT, "astroagent/data/de440_1900_2100.bin"));
A.loadKernel(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

const cases = JSON.parse(readFileSync(path.join(ROOT, "tools/parity_cases.json"), "utf8"));
const charts = cases.map((c) => c.details).filter((d) => (d.kind || "birth") === "birth").map((d) => ({ d, chart: E.build(d) }));
assert.ok(charts.length >= 2);

// Lahiri positions agree with the Panchangam's own ayanamsa
for (const { chart } of charts) {
  const diff = C.positions(chart).Mo.lon - P.sunMoon(chart.jd)[1];
  assert.ok(Math.abs(diff) < 0.001, "Lahiri Moon differs by " + diff);
}

// matching tables are well formed
for (let i = 0; i < 14; i++) {
  assert.equal(C.YONI_POINTS[i].length, 14);
  assert.equal(C.YONI_POINTS[i][i], 4);
  for (let j = 0; j < 14; j++) assert.equal(C.YONI_POINTS[i][j], C.YONI_POINTS[j][i], `yoni ${i},${j}`);
}
assert.equal(C.YONI_POINTS.flat().filter((v) => v === 0).length, 14, "seven enemy pairs");
const lords = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa"];
lords.forEach((a, i) => lords.forEach((b, j) => assert.equal(C.MAITRI_POINTS[a][j], C.MAITRI_POINTS[b][i], a + b)));

// divisional charts
const at = (lon) => ({ sign: Math.floor(lon / 30), deg: lon % 30 });
const fake = (lon) => Object.fromEntries(["As", ...C.GRAHAS].map((k) => [k, at(lon)]));
for (let lon = 0.0137; lon < 360; lon += 0.3719) {
  assert.equal(C.varga(fake(lon), 9).As, Math.floor(lon / (10 / 3)) % 12, "navamsha at " + lon);
  for (const v of C.VARGAS) { const s = C.varga(fake(lon), v.d).As; assert.ok(Number.isInteger(s) && s >= 0 && s < 12, `D${v.d} at ${lon}`); }
}
assert.equal(C.varga(fake(5), 2).As, 4); assert.equal(C.varga(fake(35), 2).As, 3);
assert.equal(C.varga(fake(25), 3).As, 8); assert.equal(C.varga(fake(2), 30).As, 0); assert.equal(C.varga(fake(32), 30).As, 1);

// star-lord sub lords agree with the engine's
for (let lon = 0.003; lon < 360; lon += 0.211) assert.equal(C.subLordOf(lon), A.describe(lon).sub_lord, "sub lord at " + lon);

for (const { d, chart } of charts) {
  const av = C.ashtakavarga(chart);
  assert.deepEqual(Object.fromEntries(Object.entries(av.bav).map(([p, v]) => [p, v.reduce((a, b) => a + b)])),
    { Su: 48, Mo: 49, Ma: 39, Me: 54, Ju: 56, Ve: 52, Sa: 39 });
  assert.equal(av.sav.reduce((a, b) => a + b), 337);
  const pa = C.parashara(chart);
  assert.equal(pa.planets.length, 9);
  assert.equal(pa.houses.flatMap((h) => h.occupants).length, 9);
  const y = C.yogas(chart);
  assert.ok(y.yogas.every((x) => x.name && x.basis && x.meaning && !/undefined/.test(x.basis + x.meaning)));
  const j = C.jaimini(chart, d.date);
  assert.equal(j.karakas.length, 7);
  assert.equal(new Set(j.dashas.map((x) => x.sign)).size, 12);
  assert.equal(j.dashas.filter((x) => x.current).length, new Date(d.date) < new Date() ? 1 : 0, "one Chara Dasha is running for " + d.date);
  assert.ok(j.dashas.every((x) => x.years >= 1 && x.years <= 12));
  assert.ok(j.arudhas.every((x) => x.sign !== (j.pos.As.sign + x.house - 1) % 12), "arudha never in its own house");
  assert.ok(j.arudhas.every((x) => (x.sign - j.pos.As.sign - x.house + 1 + 24) % 12 !== 6), "arudha never in the 7th");
  const b = C.bhriguNandi(chart, d.date, d.gender);
  assert.equal(b.progression.length, 12); assert.equal(b.main.length, 6);
  assert.ok(b.planets.every((p) => new Set(p.links.map((l) => l.planet)).size === p.links.length));
  const n = C.nakshatraNadi(chart);
  assert.equal(n.rows.length, 9);
  assert.ok(n.rows.every((r) => r.starLord && r.subLord && r.result.length));
  C.sadeSati(chart, charts[0].chart);
}

// every pair of test charts, both ways
for (const a of charts) for (const b of charts) {
  const m = C.matchCharts(a.chart, b.chart);
  assert.deepEqual(m.kootas.map((k) => k.max), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(m.kootas.every((k) => k.score >= 0 && k.score <= k.max && Number.isFinite(k.score)));
  assert.ok(m.total >= 0 && m.total <= 36);
  assert.equal(m.poruthams.length, 10);
  if (a === b) { assert.equal(m.kootas[4].score, 5); assert.equal(m.kootas[5].score, 6); assert.equal(m.kootas[7].score, 0); }
}
console.log(`classical systems: all checks passed on ${charts.length} charts`);
