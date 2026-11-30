// Screens for the home page, the classical systems, marriage matching and palm / face reading.
import * as C from "./classical.js?v=1.6.1";
import { icon, GROUPS } from "./icons.js?v=1.6.1";

let ctx; // helpers handed over by app.js: { state, api, esc, table, banner, busy, go }
export function setup(helpers) { ctx = helpers; }

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => ctx.esc(v);
const table = (head, rows, cls) => ctx.table(head, rows, cls);
const NM = C.NAME;
const nth = (n) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n] || "th");
const dm = (d) => { const m = Math.floor(d * 60 + 1e-6); return `${Math.floor(m / 60)}°${String(m % 60).padStart(2, "0")}′`; };
const day = (d) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const names = (l) => (l.length ? l.map((p) => NM[p]).join(", ") : "–");
const tag = (text, tone) => `<span class="pill v-${tone}">${esc(text)}</span>`;
const ABBR = ["Ar", "Ta", "Ge", "Cn", "Le", "Vi", "Li", "Sc", "Sg", "Cp", "Aq", "Pi"];
const basis = (text) => `<p class="basis-note"><b>Basis:</b> ${text}</p>`;
const LAHIRI = "Lahiri ayanamsa, whole-sign houses";

// A South Indian chart: the signs stay in place, the ascendant's box is marked "Asc".
const SOUTH = [11, 0, 1, 2, 10, null, null, 3, 9, null, null, 4, 8, 7, 6, 5];
function south(cells, lagna, title, sub = "") {
  let centre = false;
  return `<div class="south">${SOUTH.map((s) => {
    if (s === null) {
      if (centre) return "";
      centre = true;
      return `<div class="south-mid"><b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
    }
    return `<div class="south-cell${s === lagna ? " asc" : ""}"><small>${ABBR[s]}${s === lagna ? " · Asc" : ""}</small>${(cells[s] || []).map((t) => `<span>${t}</span>`).join("")}</div>`;
  }).join("")}</div>`;
}
function bySign(map, pos) {
  const cells = {};
  for (const p of C.GRAHAS) (cells[map[p]] ||= []).push(`${p}${pos && pos[p].retro && p !== "Ra" && p !== "Ke" ? "ᴿ" : ""}`);
  return cells;
}

// ---------------------------------------------------------------- home
export function home(el) {
  let d = ctx.state.details;
  if (!d) { try { d = JSON.parse(localStorage.getItem("astro-last")).details; } catch (e) { d = null; } }
  el.innerHTML = `<div class="hello"><div class="hello-om">ॐ</div><div><small>Namaste 🙏</small><b>${esc((d && d.name) || "Welcome")}</b>
    <span>${d && d.date ? `${esc(d.date)} ${esc(d.time || "")} · ${esc(d.place || "")}` : "Enter your birth details to begin"}</span></div></div>` +
    GROUPS.map(([title, items]) => `<h3 class="group">${title}</h3><div class="tiles">${items.map(([id, label]) =>
      `<button class="tile" data-go="${id}">${icon(id)}<span>${label}</span></button>`).join("")}</div>`).join("");
}

// ---------------------------------------------------------------- Parashara
let vargaChosen = 9;
function parashara(el) {
  const chart = ctx.state.analysis.chart, r = C.parashara(chart), pos = r.pos;
  const draw = () => {
    const v = C.VARGAS.find((x) => x.d === vargaChosen), map = C.varga(pos, vargaChosen);
    $("#pvChart").innerHTML = south(bySign(map, pos), map.As, `D${v.d} ${v.name}`, v.about) +
      `<p class="muted">Ascendant in ${C.SIGNS[map.As]}. This chart is read for ${v.about}.</p>`;
    $$("#pvChips .chip").forEach((c) => c.classList.toggle("on", +c.dataset.d === vargaChosen));
  };
  const d1 = C.varga(pos, 1);
  el.innerHTML = `<div class="grid two"><div class="card"><h2>Rashi chart (D1)</h2>${south(bySign(d1, pos), d1.As, "D1 Rashi", "birth chart")}</div>
      <div class="card"><h2>Divisional charts</h2><div class="chips" id="pvChips">${C.VARGAS.map((v) => `<button class="chip" data-d="${v.d}">D${v.d}</button>`).join("")}</div><div id="pvChart"></div></div></div>
    <div class="card"><h2>Planets: dignity and strength</h2>${table(["Planet", "Sign", "Position", "House", "Star · pada", "Dignity", "Also", "Aspects houses", "Owns"],
      r.planets.map((p) => [`${NM[p.planet]}${p.retro && p.planet !== "Ra" && p.planet !== "Ke" ? ' <span class="retro">R</span>' : ""}`, C.SIGNS[p.sign], dm(p.deg), p.house, `${C.STARS[p.star]} ${p.pada}`,
        ["Exalted", "Moolatrikona", "Own sign"].includes(p.dignity) ? tag(p.dignity, "good") : p.dignity === "Debilitated" ? tag(p.dignity, "bad") : esc(p.dignity),
        [p.vargottama ? tag("Vargottama", "good") : "", p.combust ? tag("Combust", "warn") : ""].join(" "), p.aspects.join(", "), p.owns.join(", ") || "–"]))}</div>
    <div class="card"><h2>Houses</h2>${table(["House", "Sign", "Lord", "Lord sits in", "Planets here", "Aspected by"],
      r.houses.map((h) => [nth(h.house), C.SIGNS[h.sign], NM[h.lord], nth(h.lordHouse), names(h.occupants), names(h.aspectedBy)]))}</div>
    <div class="card" id="sade"><h2>Saturn transit (Sade Sati)</h2><p class="progress">Checking today's Saturn…</p></div>
    ${basis(`${LAHIRI}; Parashari divisions; natural friendships; Rahu and Ketu aspect only the 7th here.`)}`;
  $("#pvChips").addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (b) { vargaChosen = +b.dataset.d; draw(); } });
  draw();
  const d = ctx.state.details, now = new Date();
  ctx.api("cast", { details: Object.assign({}, d, { date: now.toISOString().slice(0, 10), time: "12:00:00", tz: "+00:00", kind: "birth" }) })
    .then(({ chart: sky }) => {
      const s = C.sadeSati(chart, sky);
      $("#sade").innerHTML = `<h2>Saturn transit (Sade Sati)</h2><p>${s.active ? tag("Sade Sati is running", "warn") : tag("Sade Sati is not running", "good")} ${esc(s.phase)}</p>
        <p class="muted">Natal Moon in ${C.SIGNS[s.moon]}; Saturn now in ${C.SIGNS[s.saturn]}, the ${nth(s.house)} from it.</p>`;
    }).catch((e) => { $("#sade").innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
}

// ---------------------------------------------------------------- Ashtakavarga
function ashtaka(el) {
  const r = C.ashtakavarga(ctx.state.analysis.chart);
  const cells = {};
  r.sav.forEach((v, s) => { cells[s] = [`<b class="big ${v >= 30 ? "hi" : v < 25 ? "lo" : ""}">${v}</b>`]; });
  el.innerHTML = `<div class="grid two"><div class="card"><h2>Sarva Ashtakavarga</h2>${south(cells, r.pos.As.sign, "SAV", "points per sign · total 337")}
      <p class="muted">28 is the average. 30 or more is strong; below 25 needs care. Transits through strong signs tend to give better results.</p></div>
    <div class="card"><h2>Houses by strength</h2>${table(["House", "Sign", "Points", ""], r.houses.map((h) =>
      [nth(h.house), C.SIGNS[h.sign], `<b>${h.points}</b>`, tag(h.strength, h.strength === "strong" ? "good" : h.strength === "weak" ? "bad" : "warn")]))}</div></div>
    <div class="card"><h2>Bhinna Ashtakavarga (each planet)</h2>${table(["Planet", ...ABBR, "In own sign"], Object.entries(r.bav).map(([p, pts]) =>
      [NM[p], ...pts.map((v, s) => (r.pos[p].sign === s ? `<b class="own">${v}</b>` : v)), `<b>${pts[r.pos[p].sign]}</b> / 8`]), "tight")}
      <p class="muted">A planet with 5 or more points in its own sign gives its results well; 3 or fewer, with effort.</p></div>
    ${basis(`Parashara's benefic-point tables for the seven planets and the ascendant; ${LAHIRI}. No reductions (shodhana) applied.`)}`;
}

// ---------------------------------------------------------------- yogas
function yogas(el) {
  const r = C.yogas(ctx.state.analysis.chart);
  const tone = { good: ["good", "Favourable"], mixed: ["warn", "Mixed"], care: ["bad", "Needs care"] };
  el.innerHTML = `<div class="card"><h2>Yogas in this chart (${r.yogas.length})</h2>${r.yogas.length ? r.yogas.map((y) =>
    `<div class="yoga ${y.tone}"><h3>${esc(y.name)} ${tag(tone[y.tone][1], tone[y.tone][0])}</h3><p>${esc(y.meaning)}</p><p class="muted">Why: ${esc(y.basis)}</p></div>`).join("")
    : "<p class='muted'>None of the yogas checked here is formed.</p>"}</div>
    ${basis(`${LAHIRI}. Checked: Gaja Kesari, Budha Aditya, Chandra Mangala, Pancha Mahapurusha, lunar yogas, Adhi, Amala, Shakata, Raja, Dhana, exchange, Viparita, Neecha Bhanga, Kala Sarpa and Kuja dosha. A yoga's real strength depends on the planets' dignity and Dasa.`)}`;
}

// ---------------------------------------------------------------- Jaimini
function jaimini(el) {
  const a = ctx.state.analysis, r = C.jaimini(a.chart, ctx.state.details.date);
  const arudha = {};
  for (const x of r.arudhas) (arudha[x.sign] ||= []).push(x.label);
  const ul = r.arudhas[11], al = r.arudhas[0];
  el.innerHTML = `<div class="grid two"><div class="card"><h2>Chara Karakas</h2>${table(["Karaka", "Planet", "Degree", "Signifies"],
      r.karakas.map((k) => [`<b>${k.code}</b> ${k.name}`, NM[k.planet], dm(k.deg), esc(k.about)]))}
      <p class="muted">Seven-karaka scheme: planets ranked by degree within their sign.</p></div>
    <div class="card"><h2>Karakamsha</h2>${south(bySign(r.d9, r.pos), r.karakamsha, "Navamsha", "marked: Karakamsha")}
      <p>The Atma Karaka <b>${NM[r.karakas[0].planet]}</b> falls in <b>${C.SIGNS[r.karakamsha]}</b> in the Navamsha.</p>
      ${r.careerHints.length ? `<h3>Influences on the Karakamsha (calling and skill)</h3><ul>${r.careerHints.map((h) => `<li><b>${NM[h.planet]}</b> ${h.joined ? "joins" : "aspects"}: ${esc(h.meaning)}</li>`).join("")}</ul>` : "<p class='muted'>No planet joins or aspects the Karakamsha.</p>"}</div></div>
    <div class="grid two"><div class="card"><h2>Arudha Padas</h2>${south(arudha, r.pos.As.sign, "Arudhas", "AL image · UL marriage")}</div>
      <div class="card"><h2>What they show</h2><p><b>Arudha Lagna (AL)</b> in ${C.SIGNS[al.sign]}: how the world sees the person.</p>
      <p><b>Upapada (UL)</b> in ${C.SIGNS[ul.sign]}: marriage and the spouse's family. Planets there: ${names(C.GRAHAS.filter((p) => r.pos[p].sign === ul.sign))}.</p>
      ${table(["Pada", "Of house", "Sign", "Lord used"], r.arudhas.map((x) => [`<b>${x.label}</b>`, nth(x.house), C.SIGNS[x.sign] + (x.moved ? " *" : ""), NM[x.lord]]))}
      <p class="muted">* moved to the 10th from the computed sign (it fell on the house or its 7th).</p></div></div>
    <div class="card"><h2>Chara Dasha</h2><p class="muted">Sign periods, running ${r.direction > 0 ? "forward" : "backward"} from the ascendant; the round of twelve signs repeats.</p>${r.dashas.map((m) =>
      `<details class="matter${m.current ? " v-ok" : ""}"${m.current ? " open" : ""}><summary><span class="nm"><b>${C.SIGNS[m.sign]}</b> · ${m.years} yr${m.current ? " · <em class='now-tag'>now</em>" : ""}</span><span class="cat">${day(m.start)} → ${day(m.end)}</span></summary><div class="body">
        <p>Activates the ${nth(m.houseFromLagna)} house. Lord ${NM[m.lord]}. Planets in the sign: ${names(m.planets)}. Aspected by planets in: ${C.signAspects(m.sign).map((s) => C.SIGNS[s]).join(", ")}.</p>
        ${table(["Sub-period", "From", "To"], m.antar.map((x) => [C.SIGNS[x.sign], day(x.start), day(x.end)]))}</div></details>`).join("")}</div>
    ${basis(`${LAHIRI}. Chara Dasha by K.N. Rao's method (no exaltation or debilitation adjustment); for Scorpio and Aquarius the stronger of the two lords is used.`)}`;
}

// ---------------------------------------------------------------- Bhrigu Nandi Nadi
function bnn(el) {
  const d = ctx.state.details, r = C.bhriguNandi(ctx.state.analysis.chart, d.date, d.gender);
  const card = (x) => `<div class="yoga mixed"><h3>${esc(x.topic)}: ${NM[x.planet]} in ${C.SIGNS[x.sign]}${x.retro && x.planet !== "Ra" && x.planet !== "Ke" ? " (retrograde: also read from the previous sign)" : ""}</h3>
    ${x.exchange ? `<p>Exchange with <b>${NM[x.exchange]}</b>: read each from the other's sign as well.</p>` : ""}
    ${x.links.length ? `<ul class="links-list">${x.links.map((l) => `<li><b>${NM[l.planet]}</b> <span class="muted">${l.label}</span>: ${NM[x.planet]} matters come with ${esc(l.trait)}.</li>`).join("")}</ul>` : "<p class='muted'>No planet is linked: this matter runs on its own.</p>"}</div>`;
  el.innerHTML = `<div class="card"><h2>Main threads of life</h2><p class="muted">Jiva (self) is ${NM[r.self]} for this chart. Planets in the 1st, 5th and 9th work together most; the 2nd shows what comes next, the 12th what lies behind, the 7th what stands opposite.</p>${r.main.map(card).join("")}</div>
    <div class="card"><h2>Every planet</h2>${table(["Planet", "Sign", "Signifies", "Linked planets (strongest first)"], r.planets.map((p) =>
      [NM[p.planet], C.SIGNS[p.sign], esc(p.karaka), p.links.map((l) => `${NM[l.planet]} <small>(${l.house})</small>`).join(", ") || "–"]))}</div>
    <div class="card"><h2>Jupiter progression, the next 12 years</h2>${table(["Age", "Period", "Jupiter moves to", "Contacts", "Themes"], r.progression.map((y) =>
      [y.age, `${day(y.from)} → ${day(y.to)}`, C.SIGNS[y.sign], names(y.contacts), y.contacts.map((p) => esc(r.traits[p])).join("; ") || "quiet year"]))}
      <p class="muted">Jupiter advances one sign for each year of life from its birth sign.</p></div>
    ${basis(`${LAHIRI} signs only (no houses or degrees), following R.G. Rao's Bhrigu Nandi Nadi principle of planet-to-planet sign relations.`)}`;
}

// ---------------------------------------------------------------- Nakshatra Nadi (general star-lord view)
function nadi(el) {
  const a = ctx.state.analysis, r = C.nakshatraNadi(a.chart), j = r.janma;
  const houses = (l) => l.map((h) => `<span class="hs" title="${esc(r.houseWords[h])}">${h}</span>`).join("");
  const tone = { supportive: "good", testing: "bad", mixed: "warn" };
  const run = (a.running || []).slice(0, 3).map((p, i) => ({ level: ["Dasa", "Bhukti", "Antara"][i], row: r.rows.find((x) => x.planet === p.lords[p.lords.length - 1]), until: p.end }));
  el.innerHTML = `<div class="card"><h2>Birth star</h2><div class="kv"><b>Nakshatra</b><span>${C.STARS[j.star]}, pada ${j.pada}</span><b>Star lord</b><span>${NM[j.lord]}</span><b>Deity</b><span>${esc(j.deity)}</span><b>Symbol</b><span>${esc(j.symbol)}</span></div></div>
    ${run.length ? `<div class="card"><h2>The period now running</h2>${run.map((x) => `<p><b>${x.level}: ${NM[x.row.planet]}</b> (to ${esc(x.until)}) ${tag(x.row.verdict, tone[x.row.verdict])}<br>It brings matters of ${esc(x.row.words.join("; "))}.</p>`).join("")}</div>` : ""}
    <div class="card"><h2>Planet → star lord → sub lord</h2><p class="muted">The planet is the source, its star lord decides which matters are delivered, and the sub lord shows whether they come easily. Tap or hover a house number to see its meaning.</p>
    ${r.rows.map((x) => `<div class="yoga ${x.verdict === "supportive" ? "good" : x.verdict === "testing" ? "care" : "mixed"}"><h3>${NM[x.planet]} in ${C.STARS[x.star]} ${x.pada} ${tag(x.verdict, tone[x.verdict])}</h3>
      <div class="flow"><div><small>Source: ${NM[x.planet]}</small>${houses(x.source)}</div><i>→</i><div><small>Result: ${NM[x.starLord]}</small>${houses(x.result)}</div><i>→</i><div><small>Outcome: ${NM[x.subLord]}</small>${houses(x.quality)}</div></div>
      <p>Delivers: ${esc(x.words.join("; "))}.</p></div>`).join("")}</div>
    ${basis(`${LAHIRI}. This is the <b>general</b> star-lord principle of Nakshatra Nadi. It is not Dr Dinesh Guruji's own Nakshatra Nadi (Goldnadi) rule set, which is not published. Houses 1, 2, 3, 6, 10, 11 count as supportive and 8, 12 as testing. Dasa periods come from the KP chart.`)}`;
}

// ---------------------------------------------------------------- numerology (from the rule book)
function numerology(el) {
  const n = ctx.state.analysis.numerology;
  if (!n) { el.innerHTML = "<div class='card'><p class='muted'>Unlock the rule book in Settings to see numerology.</p></div>"; return; }
  const meaning = (o) => (typeof o === "string" ? `<p>${esc(o)}</p>` : Object.entries(o || {}).map(([k, v]) =>
    `<p><b>${esc(k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()))}:</b> ${esc(Array.isArray(v) ? v.join(", ") : v)}</p>`).join(""));
  el.innerHTML = `<div class="numbers"><div><b>${n.birth_number}</b><span>Birth number</span></div><div><b>${n.destiny_number}</b><span>Destiny number</span></div>
      <div><b>${n.name_number || "–"}</b><span>Name number</span></div><div><b>${n.compound || "–"}</b><span>Name compound</span></div></div>
    <div class="grid two"><div class="card"><h2>Birth number ${n.birth_number}</h2>${meaning(n.birth)}</div><div class="card"><h2>Destiny number ${n.destiny_number}</h2>${meaning(n.destiny)}</div></div>
    <div class="card"><h2>Name</h2><p>Letters add up to <b>${n.name_total}</b>.</p><p>${esc(n.compound_text || "No note for this compound number.")}</p></div>
    ${basis("The numerology tables of the rule book. Change the spelling on the Birth details screen to compare names.")}`;
}

// ---------------------------------------------------------------- marriage matching
const PERSON = [["name", "Name", "text", "Full name"], ["date", "Date", "date", ""], ["time", "Time", "time", ""]];
function personForm(id, title, v) {
  return `<fieldset class="card" data-person="${id}"><h2>${title}</h2>
    <div class="row">${PERSON.map(([k, label, type, ph]) => `<label>${label}<input data-k="${k}" type="${type}"${type === "time" ? ' step="1"' : ""} placeholder="${ph}" value="${esc(v[k] || "")}"></label>`).join("")}</div>
    <label class="place">Place of birth<input data-k="place" placeholder="Start typing a city" value="${esc(v.place || "")}" autocomplete="off"><ul class="suggest" hidden></ul></label>
    <div class="row">${[["lat", "Latitude"], ["lon", "Longitude"], ["tz", "Time zone"]].map(([k, label]) => `<label>${label}<input data-k="${k}" value="${esc(v[k] ?? "")}"></label>`).join("")}</div>
    <button type="button" data-fill="${id}">Use the current chart</button></fieldset>`;
}
const readPerson = (el, id) => Object.fromEntries($$(`[data-person="${id}"] [data-k]`, el).map((i) => [i.dataset.k, i.value.trim()]));
function writePerson(el, id, v) { for (const i of $$(`[data-person="${id}"] [data-k]`, el)) if (v[i.dataset.k] !== undefined) i.value = v[i.dataset.k]; }

function matching(el) {
  if (el.dataset.ready) return;
  el.dataset.ready = "1";
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("astro-match") || "{}"); } catch (e) { saved = {}; }
  const d = ctx.state.details;
  if (d && !saved.bride && !saved.groom && d.gender) saved[d.gender === "female" ? "bride" : "groom"] = d;
  el.innerHTML = `<div class="grid two">${personForm("bride", "Bride", saved.bride || {})}${personForm("groom", "Groom", saved.groom || {})}</div>
    <p><button class="primary" id="mRun">Match the horoscopes</button></p><div id="mOut"></div>`;
  let timer = null, items = [];
  el.addEventListener("input", (e) => {
    if (e.target.dataset.k !== "place") return;
    const input = e.target, list = input.nextElementSibling;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (input.value.trim().length < 2) { list.hidden = true; return; }
      items = (await ctx.api("places", { q: input.value.trim() })).places;
      list.innerHTML = items.map((p, i) => `<li data-i="${i}">${esc(p.name)}, ${esc(p.country)}</li>`).join("");
      list.hidden = !items.length;
    }, 250);
  });
  el.addEventListener("mousedown", (e) => {
    const li = e.target.closest(".suggest li"); if (!li) return;
    const p = items[li.dataset.i], id = li.closest("[data-person]").dataset.person;
    writePerson(el, id, { place: `${p.name}, ${p.country}`, lat: p.lat, lon: p.lon, tz: p.tz });
    li.parentElement.hidden = true;
  });
  el.addEventListener("focusout", (e) => { if (e.target.dataset.k === "place") setTimeout(() => { e.target.nextElementSibling.hidden = true; }, 150); });
  el.addEventListener("click", (e) => {
    const fill = e.target.dataset.fill;
    if (fill) {
      if (!ctx.state.details) return ctx.banner("Cast a chart on the Birth details screen first.", true);
      writePerson(el, fill, Object.assign({ place: "" }, ctx.state.details));
    }
    if (e.target.id !== "mRun") return;
    ctx.busy(e.target, async () => {
      const people = {};
      for (const id of ["bride", "groom"]) {
        const v = readPerson(el, id);
        const missing = ["date", "time", "lat", "lon", "tz"].filter((k) => !v[k]);
        if (missing.length) throw new Error(`${id === "bride" ? "Bride" : "Groom"}: please fill in ${missing.join(", ")}.`);
        if (v.time.length === 5) v.time += ":00";
        v.gender = id === "bride" ? "female" : "male";
        people[id] = v;
      }
      localStorage.setItem("astro-match", JSON.stringify(people));
      const [bride, groom] = await Promise.all(["bride", "groom"].map((id) => ctx.api("cast", { details: people[id] })));
      showMatch($("#mOut"), people, bride.chart, groom.chart);
      // the KP marriage promise of each chart, when the rule book is unlocked
      const kp = await Promise.all(["bride", "groom"].map((id) => ctx.api("chart", { details: people[id], options: {} })));
      if (!kp[0].matters) return;
      const rows = kp.map((a, i) => {
        const m = a.matters.filter((x) => x.category === "Marriage" && !x.adverse).sort((x, y) => x.name.length - y.name.length)[0];
        return m ? [i ? "Groom" : "Bride", esc(m.name), tag(m.verdict, ["Promised", "Indicated"].includes(m.verdict) ? "good" : ["Denied", "Not Promised", "Difficult"].includes(m.verdict) ? "bad" : "warn"), `7th sub lord ${NM[a.chart.cusps[6].sub_lord]} → star lord ${NM[m.sl]} · rule ${m.id}`] : null;
      }).filter(Boolean);
      $("#mKP").innerHTML = `<h2>KP marriage promise</h2>${table(["", "Matter", "Verdict", "Basis"], rows)}`;
    });
  });
}
function showMatch(out, people, brideChart, groomChart) {
  const r = C.matchCharts(brideChart, groomChart);
  const mark = { yes: tag("Agrees", "good"), partial: tag("Partly", "warn"), no: tag("Does not", "bad") };
  const who = (x) => `${C.SIGNS[x.Mo.sign]} Moon · ${C.STARS[x.Mo.star]} pada ${x.Mo.pada}`;
  out.innerHTML = `<div class="score ${r.total >= 18 ? "ok" : "low"}"><b>${r.total}<small>/36</small></b><div><h3>${esc(r.grade)}</h3>
      <p>${esc(people.bride.name || "Bride")}: ${who(r.bride)}<br>${esc(people.groom.name || "Groom")}: ${who(r.groom)}</p></div></div>
    <div class="card"><h2>Ashtakoota (Guna Milan)</h2>${table(["Koota", "Points", "Bride", "Groom"], r.kootas.map((k) =>
      [`<b>${k.name}</b>`, tag(`${k.score} / ${k.max}`, k.score === k.max ? "good" : k.score === 0 ? "bad" : "warn"), esc(k.bride), esc(k.groom)]))}
      <details class="more"${r.kootas.some((k) => k.score === 0) ? " open" : ""}><summary>What each koota means</summary>${r.kootas.map((k) => `<p><b>${k.name}:</b> ${esc(k.note)}</p>`).join("")}</details></div>
    <div class="card"><h2>Ten Poruthams (${r.agreed} of 10 agree)</h2>${table(["Porutham", "Result", "Basis"], r.poruthams.map((p) => [`<b>${p.name}</b>`, mark[p.result], esc(p.why)]))}</div>
    <div class="card"><h2>Kuja (Mangal) Dosha</h2><p><b>${esc(r.kuja.verdict)}</b></p>
      <p>Bride: ${esc(r.kuja.bride.basis)} ${esc(r.kuja.bride.cancel)}</p><p>Groom: ${esc(r.kuja.groom.basis)} ${esc(r.kuja.groom.cancel)}</p></div>
    <div class="card" id="mKP"><h2>KP marriage promise</h2><p class="muted">Unlock the rule book to include it.</p></div>
    ${basis("Lahiri Moon positions. The common North Indian point tables and South Indian porutham rules; regional almanacs differ on some points, so confirm important matches with your astrologer.")}`;
  out.scrollIntoView({ behavior: "smooth" });
}

// ---------------------------------------------------------------- palm and face reading
let stream = null;
export function leave() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  $$(".camera video").forEach((v) => { v.srcObject = null; v.closest(".live").hidden = true; });
}
function shrink(source, width, height) {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.88);
}
function markdown(text) {
  return String(text).split(/\n+/).map((line) => {
    const t = esc(line.trim()).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    if (!t) return "";
    if (/^#+\s*/.test(t)) return `<h4>${t.replace(/^#+\s*/, "")}</h4>`;
    return `<p>${t.replace(/^[-*]\s+/, "• ")}</p>`;
  }).join("");
}
function camera(el, kind) {
  const ai = ctx.state.status && ctx.state.status.ai;
  const provider = ai && ai.providers.find((p) => p.id === ai.provider);
  if (el.dataset.ready) { $(".provider", el).textContent = provider ? provider.label : "your AI provider"; return; }
  el.dataset.ready = "1";
  const palm = kind === "palm";
  let image = "", facing = palm ? "environment" : "user";
  el.innerHTML = `<div class="card camera"><h2>${palm ? "Palm reading (Hasta Samudrika)" : "Face reading (Mukha Samudrika)"}</h2>
    <ul class="tips">${(palm ? ["Open the hand flat, fingers slightly apart.", "Use bright, even light; avoid shadows across the lines.", "Fill the frame with the whole palm and keep the camera steady."]
      : ["Look straight at the camera with a relaxed face.", "Use soft light from the front; remove caps and dark glasses.", "Only photograph your own face, or someone who has agreed."]).map((t) => `<li>${t}</li>`).join("")}</ul>
    ${palm ? `<label>Which hand? <select data-c="hand"><option value="right">Right hand</option><option value="left">Left hand</option></select></label>` : ""}
    <div class="row buttons"><button data-c="open">📷 Open camera</button><label class="filebtn">🖼 Choose or take a photo<input type="file" accept="image/*" data-c="file" hidden></label></div>
    <div class="live" hidden><video playsinline muted autoplay></video><div class="row buttons"><button class="primary" data-c="snap">Capture</button><button data-c="flip">Switch camera</button><button data-c="close">Close</button></div></div>
    <div class="shot" hidden><img alt="Your photo"></div>
    <label class="check"><input type="checkbox" data-c="agree"> <span>Send this photo to <b class="provider">${esc(provider ? provider.label : "your AI provider")}</b> to be read. The app does not keep it.</span></label>
    <button class="primary" data-c="read" disabled>${palm ? "Read the palm" : "Read the face"}</button>
    <div class="reading" data-c="out"></div></div>
    <p class="basis-note">A traditional reading written by AI from the photo, for reflection only. It is not a scientific, medical or personality assessment and has no link to the chart rules.</p>`;
  const q = (name) => $(`[data-c="${name}"]`, el), live = $(".live", el), video = $("video", el), shot = $(".shot", el);
  const ready = () => { q("read").disabled = !(image && q("agree").checked); };
  const use = (data) => { image = data; $("img", shot).src = data; shot.hidden = false; q("out").innerHTML = ""; ready();
    setTimeout(() => q("read").scrollIntoView({ behavior: "smooth", block: "center" }), 150); };
  const open = async () => {
    leave();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("The camera cannot be opened here. Use “Choose or take a photo”.");
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false }); }
    catch (e) { throw new Error("The camera was not opened. Allow camera access, or use “Choose or take a photo”."); }
    video.srcObject = stream; live.hidden = false;
    await video.play().catch(() => {});
  };
  q("open").addEventListener("click", (e) => ctx.busy(e.target, open));
  q("flip").addEventListener("click", (e) => { facing = facing === "user" ? "environment" : "user"; ctx.busy(e.target, open); });
  q("close").addEventListener("click", leave);
  q("snap").addEventListener("click", () => {
    if (!video.videoWidth) return ctx.banner("The camera is still starting. Try again in a moment.", true);
    use(shrink(video, video.videoWidth, video.videoHeight)); leave();
  });
  q("file").addEventListener("change", (e) => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file), img = new Image();
    const fail = () => ctx.banner("That picture could not be opened. Use a JPG or PNG photo.", true);
    img.onload = () => { try { use(shrink(img, img.naturalWidth, img.naturalHeight)); } catch (err) { fail(); } URL.revokeObjectURL(url); };
    img.onerror = () => { fail(); URL.revokeObjectURL(url); };
    // data: address, which the desktop page's security policy allows
    const reader = new FileReader();
    reader.onload = () => { img.src = reader.result; };
    reader.readAsDataURL(file);
  });
  q("agree").addEventListener("change", ready);
  q("read").addEventListener("click", (e) => ctx.busy(e.target, async () => {
    q("out").innerHTML = `<p class="progress">Your AI is looking at the photo…</p>`;
    try {
      const r = await ctx.api("vision-reading", { kind, image: image.split(",")[1], hand: palm ? q("hand").value : "" });
      q("out").innerHTML = markdown(r.text) + `<p class="muted">Written by ${esc(r.provider)}. Traditional reading, for reflection only.</p>`;
    } catch (err) {
      q("out").innerHTML = `<p class="banner err"><b>The photo could not be read.</b><br>${esc(err.message)}<br>
        Check the key and plan in Settings. The provider must have a model that accepts photos.</p>`;
    }
    q("out").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }));
}

const SCREENS = { parashara, ashtaka, yogas, jaimini, bnn, nadi, numerology, matching, palm: (el) => camera(el, "palm"), face: (el) => camera(el, "face") };
export function render(name, el) {
  try { SCREENS[name](el); } catch (e) { console.error(e); ctx.banner("This screen could not be shown: " + e.message, true); }
}
