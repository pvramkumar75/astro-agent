import { api as localApi, init, VERSION } from "./js/services.js";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const N = { Su: "Sun", Mo: "Moon", Ma: "Mars", Me: "Mercury", Ju: "Jupiter", Ve: "Venus", Sa: "Saturn", Ra: "Rahu", Ke: "Ketu", Ur: "Uranus", Ne: "Neptune", Pl: "Pluto" };
const PL = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Ra", "Ke"];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const state = { analysis: null, details: null, options: null, status: null, docs: [], cusp: 1 };

// decorative wheel
$("#spokes").innerHTML = Array.from({ length: 12 }, (_, i) => {
  const a = (i * 30 * Math.PI) / 180;
  return `<line x1="${50 + 30 * Math.cos(a)}" y1="${50 + 30 * Math.sin(a)}" x2="${50 + 46 * Math.cos(a)}" y2="${50 + 46 * Math.sin(a)}"/>`;
}).join("");

async function api(name, body = {}, progress) {
  // everything runs inside the app: no server
  return localApi(name, JSON.parse(JSON.stringify(body, (k, v) => (v instanceof File ? undefined : v))), progress);
}
window.api = api;
window.astroState = state; // for troubleshooting from the browser console

function banner(text, error = false) {
  const b = $("#banner");
  b.hidden = !text; b.textContent = text || ""; b.className = "banner" + (error ? " err" : "");
  if (text && !error) setTimeout(() => { if (b.textContent === text) b.hidden = true; }, 6000);
}

async function busy(button, fn) {
  const label = button.textContent; button.disabled = true; button.textContent = "Working…";
  try { return await fn(); } catch (e) { banner(e.message, true); } finally { button.disabled = false; button.textContent = label; }
}

function verdictClass(v, adverse) {
  if (["Promised", "Indicated"].includes(v)) return adverse ? "v-bad" : "v-good";
  if (["Promised with Difficulty", "Delayed", "Mildly Indicated", "Weak"].includes(v)) return "v-warn";
  if (["Denied", "Not Promised", "Difficult"].includes(v)) return "v-bad";
  return "v-none";
}
const pill = (v, adverse) => `<span class="pill ${verdictClass(v, adverse)}">${esc(v)}</span>`;
const list = (a) => (a && a.length ? a.join(", ") : "–");
const lords = (a) => a.map((p) => N[p]).join(" – ");
function table(head, rows, cls = "") {
  return `<div class="scroll"><table class="${cls}"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const dms = (d) => { const s = Math.round(d * 3600); return `${String(Math.floor(s / 3600)).padStart(2, "0")}°${String(Math.floor(s / 60) % 60).padStart(2, "0")}′${String(s % 60).padStart(2, "0")}″`; };

// ---------------------------------------------------------------- tabs
$$(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
function showTab(name) {
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  $$(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + name));
}

// ---------------------------------------------------------------- form
const form = $("#form");
form.kind.addEventListener("change", () => { $(".horary").hidden = form.kind.value !== "horary"; });

let placeTimer = null, placeItems = [];
form.place.addEventListener("input", () => {
  clearTimeout(placeTimer);
  placeTimer = setTimeout(async () => {
    const q = form.place.value.trim();
    if (q.length < 2) { $("#placeList").hidden = true; return; }
    try {
      placeItems = (await api("places", { q })).places;
      $("#placeList").innerHTML = placeItems.map((p, i) => `<li data-i="${i}">${esc(p.name)}, ${esc(p.country)} <span class="muted">(${p.lat}, ${p.lon} · ${esc(p.tz)})</span></li>`).join("");
      $("#placeList").hidden = !placeItems.length;
    } catch (e) { /* ignore */ }
  }, 250);
});
$("#placeList").addEventListener("mousedown", (e) => {
  const li = e.target.closest("li"); if (!li) return;
  const p = placeItems[li.dataset.i];
  form.place.value = `${p.name}, ${p.country}`; form.lat.value = p.lat; form.lon.value = p.lon; form.tz.value = p.tz;
  $("#placeList").hidden = true;
});
form.place.addEventListener("blur", () => setTimeout(() => { $("#placeList").hidden = true; }, 150));

function readForm() {
  const f = new FormData(form);
  const d = {};
  for (const k of ["name", "gender", "date", "time", "tz", "lat", "lon", "place", "kind", "horary_number"]) d[k] = (f.get(k) || "").toString().trim();
  if (d.time && d.time.length === 5) d.time += ":00";
  return { details: d, options: { practitioner: form.practitioner.checked, relation: form.relation.value } };
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  busy($("button[type=submit]", form), async () => {
    const { details, options } = readForm();
    const a = await api("chart", { details, options });
    state.analysis = a; state.details = details; state.options = options;
    localStorage.setItem("astro-last", JSON.stringify({ details, options }));
    $$(".tabs button").forEach((b) => (b.disabled = false));
    renderAll();
    showTab("chart");
  });
});

// ---------------------------------------------------------------- documents
const drop = $("#drop");
["dragover", "dragenter"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); upload([...e.dataTransfer.files]); });
$("#files").addEventListener("change", (e) => { upload([...e.target.files]); e.target.value = ""; });

const toBase64 = (file) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => fail(new Error("Could not read " + file.name)); r.readAsDataURL(file);
});

async function upload(files) {
  if (!files.length) return;
  if (files.some((f) => f.size > 20 * 1024 * 1024)) return banner("Files up to 20 MB are accepted.", true);
  $("#docFound").innerHTML = `<p class="progress">Reading ${files.length} file(s)…</p>`;
  try {
    const res = await localApi("documents", { files, use_ai: $("#docAI").checked });
    state.docs.push(...res.documents);
    renderDocs(); showFound(res.found, res.warning);
  } catch (e) { $("#docFound").innerHTML = ""; banner(e.message, true); }
}

function renderDocs() {
  $("#docList").innerHTML = state.docs.map((d) => `<div class="doc"><b>${esc(d.name)}</b> · ${(d.size / 1024).toFixed(0)} KB · ${esc(d.status)}
    <button data-forget="${d.id}" style="float:right;padding:2px 8px">✕</button>
    ${d.note ? `<div class="muted">${esc(d.note)}</div>` : ""}${d.preview ? `<details><summary>Text read</summary><pre>${esc(d.preview)}</pre></details>` : ""}</div>`).join("");
}
$("#docList").addEventListener("click", async (e) => {
  const id = e.target.dataset.forget; if (!id) return;
  await api("forget", { id }); state.docs = state.docs.filter((d) => d.id !== id); renderDocs();
});

const FIELD = { name: "Name", gender: "Gender", date: "Date", time: "Time", place: "Place", lat: "Latitude", lon: "Longitude", tz: "Time zone" };
function showFound(found, warning) {
  const keys = Object.keys(FIELD).filter((k) => found[k] !== undefined && found[k] !== "");
  let html = warning ? `<p class="banner err">${esc(warning)}</p>` : "";
  if (!keys.length && !found.background) { $("#docFound").innerHTML = html + `<p class="muted">No birth details were found in these files.</p>`; return; }
  html += `<div class="found"><b>Found in the documents</b> <span class="muted">(check before using)</span><div class="kv">${keys.map((k) => `<b>${FIELD[k]}</b><span>${esc(found[k])}</span>`).join("")}</div>`;
  if (found.place_matched) html += `<p class="muted">Coordinates taken from ${esc(found.place_matched)}.</p>`;
  if (found.stated_lagna) html += `<p class="muted">The document states the Lagna as ${esc(found.stated_lagna.sign)} ${found.stated_lagna.degree}°${found.stated_lagna.minute}′; compare it with the cast chart.</p>`;
  if (found.background) html += `<p>${esc(found.background)}</p>`;
  if (found.questions && found.questions.length) html += `<p><b>Questions in the documents:</b> ${found.questions.map(esc).join("; ")}</p>`;
  html += `<button id="useFound">Use these details</button></div>`;
  $("#docFound").innerHTML = html;
  $("#useFound").addEventListener("click", () => {
    keys.forEach((k) => { if (form[k]) form[k].value = k === "time" ? String(found[k]).slice(0, 8) : found[k]; });
    if (found.questions && found.questions.length) $("#rNotes").value = "Questions: " + found.questions.join("; ");
    banner("Details copied into the form. Check them, then cast the chart.");
  });
}

// ---------------------------------------------------------------- rendering
function renderAll() {
  const a = state.analysis, c = a.chart, d = state.details;
  $("#person").innerHTML = `<b>${esc(d.name || "Native")}</b><br>${esc(d.date)} ${esc(d.time)} · ${esc(d.place || "")}<br>${esc(c.cusps[0].sign_name)} ascendant · Moon in ${esc(c.planets.Mo.star_name)}`;
  if (c.note) banner(c.note);
  if (!a.rulebook.loaded) banner("The chart is ready, but predictions need the rule book. Load it in Settings.", true);
  $("#svg").innerHTML = a.svg;
  renderTables(a); renderPeriods(a);
  renderMatters(a); renderCusps(a); renderTimingSelect(a);
}

function renderTables(a) {
  const c = a.chart;
  $("#planetTable").innerHTML = table(["Planet", "Sign", "Position", "Star", "Pada", "Sign L", "Star L", "Sub L", "S-Sub", "Nature", "House", "Owns"],
    PL.concat(["Ur", "Ne", "Pl"]).map((p) => {
      const x = c.planets[p];
      const name = `${N[p]}${x.retro ? ' <span class="retro">R</span>' : ""}${x.untenanted ? ' <sup title="no planet in its star">U</sup>' : ""}`;
      return [name, x.sign_name, dms(x.deg), x.star_name, x.pada, x.sign_lord, x.star_lord, x.sub_lord, x.ssub_lord, x.nature ? pill(x.nature, x.nature === "Malefic") : "", x.house, list(x.owns)];
    }));
  const f = c.fortuna;
  $("#planetTable").innerHTML += `<p class="muted">Fortuna: ${esc(f.sign_name)} ${dms(f.deg)}, ${esc(f.star_name)} (${f.star_lord}/${f.sub_lord}), house ${f.house}. Ayanamsa (KP New) ${dms(c.ayanamsa)}.</p>`;
  $("#cuspTable").innerHTML = table(["House", "Sign", "Position", "Star", "Sign L", "Star L", "Sub L"],
    c.cusps.map((x, i) => [ROMAN[i], x.sign_name, dms(x.deg), x.star_name, x.sign_lord, x.star_lord, `<b>${x.sub_lord}</b>`]));
  $("#houseAbcd").innerHTML = table(["House", "A", "B", "C", "D"], c.house_abcd.map((h) => [ROMAN[h.house - 1], list(h.A), list(h.B), list(h.C), list(h.D)]));
  const sig = (s) => `${list(s.dep)} / ${list(s.own)}`;
  $("#sigTable").innerHTML = table(["Planet", "Star lord", "Sub lord", "Conjunct", "Opposed", "Self"],
    PL.map((p) => { const s = c.planets[p].signification; return [N[p], sig(s.star), sig(s.sub), s.conj.planets.length ? sig(s.conj) : "–", s.opp.planets.length ? sig(s.opp) : "–", sig(s.self)]; })) +
    `<p class="muted">Each cell: houses deposited / houses owned.</p>`;
  $("#levelTable").innerHTML = table(["Planet"].concat(Array.from({ length: 12 }, (_, i) => String(i + 1))),
    PL.map((p) => [N[p]].concat(Array.from({ length: 12 }, (_, i) => { const l = c.planets[p].levels[i + 1]; return l ? `L${l}` : ""; }))), "tight");
  const ANG = ["0", "30", "45", "60", "90", "120", "135", "150", "180"];
  $("#aspectTable").innerHTML = table(["Planet"].concat(ANG.map((x) => x + "°")), PL.map((p) => [N[p]].concat(ANG.map((g) => list(c.aspects[p][g]).replace("–", "")))));
  const pt = a.pattern;
  $("#pattern").innerHTML = `<p>Badhaka house: <b>${pt.badhaka}</b> · Maraka houses: <b>${pt.maraka.join(", ")}</b></p>` +
    table(["Planet", "Sub lord of cusps", "Star lord of cusps"], PL.filter((p) => pt.lords["sub lord"][p] || pt.lords["star lord"][p]).map((p) => [N[p], list(pt.lords["sub lord"][p]), list(pt.lords["star lord"][p])])) +
    `<h3>Cusps whose star lord touches difficult houses</h3>` + table(["House", "Cusps"], Object.entries(pt.difficult).map(([h, cs]) => [h, list(cs)])) +
    `<h3>Untenanted planets</h3><p>${a.untenanted.map((u) => `${N[u.planet]} (${u.nature})`).join(", ") || "None"}</p>` +
    `<h3>Punarpoo</h3><p>${esc(a.punarpoo.summary)}</p>` +
    (a.longevity ? `<h3>Longevity indicator (practitioner)</h3><p>${esc(a.longevity.band)}. ${esc(a.longevity.care)}</p>` : "");
}

function renderPeriods(a) {
  $("#running").innerHTML = a.running.length ? table(["Level", "Lord", "From", "To"], a.running.map((p, i) => [["Dasa", "Bhukti", "Antara", "Sukshma"][i], `<b>${N[p.lords.at(-1)]}</b>`, p.start, p.end])) : "<p class='muted'>The chart date is in the future.</p>";
  $("#maha").innerHTML = table(["Dasa", "From", "To"], a.mahadashas.map((p) => [N[p.lords[0]], p.start, p.end]));
  $("#bhuktis").innerHTML = a.dashas.map((b) => `<details class="matter"><summary><span class="nm"><b>${lords(b.lords)}</b></span><span class="cat">${b.start} → ${b.end}</span></summary><div class="body">${table(["Antara", "From", "To"], b.antaras.map((x) => [N[x.lords.at(-1)], x.start, x.end]))}</div></details>`).join("");
}

function renderMatters(a) {
  if (!a.matters) { $("#matters").innerHTML = "<p class='muted'>Load the rule book in Settings to see predictions.</p>"; return; }
  const cats = [...new Set(a.matters.map((m) => m.category))];
  $("#mCat").innerHTML = `<option value="">All areas</option>` + cats.map((c) => `<option>${esc(c)}</option>`).join("");
  const vs = [...new Set(a.matters.map((m) => m.verdict))];
  $("#mVerdict").innerHTML = `<option value="">All verdicts</option>` + vs.map((v) => `<option>${esc(v)}</option>`).join("");
  drawMatters();
}
["input", "change"].forEach((t) => { $("#mFilter").addEventListener(t, drawMatters); $("#mCat").addEventListener(t, drawMatters); $("#mVerdict").addEventListener(t, drawMatters); });

function matterBody(m) {
  return `<div class="chain">${m.chain.map((l) => `<p>${esc(l)}</p>`).join("")}</div>
    <p><b>Rule:</b> cusp ${m.house}${m.house !== m.primary ? ` (rotated from ${m.primary})` : ""} → ${esc(m.rule)} · <b>houses met:</b> ${list(m.met)}${m.against.length ? ` · <b>against:</b> ${list(m.against)}` : ""}</p>
    ${m.cautions.map((c) => `<p class="muted">⚠ ${esc(c)}</p>`).join("")}${m.notes.map((c) => `<p class="muted">• ${esc(c)}</p>`).join("")}
    <button data-periods="${m.id}" data-adverse="${m.adverse ? 1 : ""}">Find periods and checklist</button><div class="periods"></div>`;
}

function drawMatters() {
  const a = state.analysis; if (!a || !a.matters) return;
  const q = $("#mFilter").value.toLowerCase(), cat = $("#mCat").value, v = $("#mVerdict").value;
  const shown = a.matters.filter((m) => (!q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)) && (!cat || m.category === cat) && (!v || m.verdict === v));
  $("#matters").innerHTML = `<p class="muted">${shown.length} of ${a.matters.length} rule-book matters. Green = favourable promise; for difficulty rules, red means the difficulty is indicated.</p>` +
    shown.map((m) => `<details class="matter"><summary><span class="id">${m.id}</span><span class="nm">${esc(m.name)}</span><span class="cat">${esc(m.category)} · cusp ${m.house}</span>${pill(m.verdict, m.adverse)}</summary><div class="body">${matterBody(m)}</div></details>`).join("");
}

function algorithmHtml(alg) {
  return `<h3>Prediction algorithm checklist (${alg.passed}/${alg.total} yes)</h3><ul class="steps">${alg.steps.map((s) => `<li class="${s.answer ? "yes" : "no"}">${s.answer ? "✓" : "✗"} ${esc(s.question)}</li>`).join("")}</ul>`;
}
function periodsHtml(periods, adverse = false) {
  return periods.length ? `<h3>${adverse ? "Periods when this may surface" : "Supportive Dasa – Bhukti – Antara windows"}</h3>` + table(["Periods", "From", "To", "Score"], periods.map((w) => [lords(w.lords), w.start, w.end, w.score]))
    : `<p class="muted">No window in the next 20 years passes the signification and retrograde tests.</p>`;
}
document.addEventListener("click", (e) => {
  const id = e.target.dataset && e.target.dataset.periods; if (!id) return;
  const box = e.target.nextElementSibling;
  busy(e.target, async () => {
    const r = await api("periods", { details: state.details, options: state.options, matter: id });
    box.innerHTML = periodsHtml(r.periods, !!e.target.dataset.adverse) + algorithmHtml(r.algorithm);
  });
});

function renderCusps(a) {
  $("#cuspNav").innerHTML = ROMAN.map((r, i) => `<button data-cusp="${i + 1}" class="${state.cusp === i + 1 ? "on" : ""}">${r}</button>`).join("");
  drawCusp();
}
$("#cuspNav").addEventListener("click", (e) => { const n = e.target.dataset.cusp; if (n) { state.cusp = +n; renderCusps(state.analysis); } });
function drawCusp() {
  const a = state.analysis;
  if (!a.cusp_readings) { $("#cuspView").innerHTML = "<p class='muted'>Load the rule book in Settings.</p>"; return; }
  const r = a.cusp_readings[state.cusp - 1];
  const group = (g, title) => { const ms = r.matches.filter((m) => m.grade === g); return ms.length ? `<h3>${title} (${ms.length})</h3>` + table(["Rule", "Houses", "Indication"], ms.map((m) => [m.id, esc(m.condition) + (m.check ? " <span class='muted'>(confirm)</span>" : ""), esc(m.promise)])) : ""; };
  $("#cuspView").innerHTML = `<h2>${ROMAN[r.house - 1]} cusp</h2><p class="muted">${esc(r.meaning).slice(0, 600)}…</p>
    <div class="chain">${r.chain.map((l) => `<p>${esc(l)}</p>`).join("")}</div>
    ${group("decides", "Decided by the star lord's deposition")}${group("enhances", "Supported by ownership")}${group("interferes", "Through conjunction or opposition (weaker)")}`;
}

// ---------------------------------------------------------------- ask
$("#askForm").addEventListener("submit", (e) => {
  e.preventDefault();
  $("#answer").innerHTML = `<p class="progress">Judging the rules${$("#askAI").checked ? " and asking the AI to word the answer" : ""}…</p>`;
  banner("");
  busy($("#askForm button"), async () => {
    let r;
    try {
      r = await api("ask", { question: $("#question").value, details: state.details, options: state.options, use_ai: $("#askAI").checked });
    } catch (err) { $("#answer").innerHTML = ""; throw err; }
    $("#answer").innerHTML = (r.ai_error ? `<p class="banner err">${esc(r.ai_error)}</p>` : "") +
      `<div class="answer">${esc(r.answer).replace(/\n/g, "<br>")}${r.written_by ? `<p class="muted">Worded by ${esc(r.written_by)} from the rule results below.</p>` : ""}</div>` +
      r.results.map((m) => `<details class="matter" open><summary><span class="id">${m.id}</span><span class="nm">${esc(m.name)}</span>${pill(m.verdict, m.adverse)}</summary><div class="body">
        <div class="chain">${m.chain.map((l) => `<p>${esc(l)}</p>`).join("")}</div>${m.cautions.map((c) => `<p class="muted">⚠ ${esc(c)}</p>`).join("")}
        ${m.adverse ? "" : periodsHtml(m.periods)}${algorithmHtml(m.algorithm)}</div></details>`).join("");
  });
});

// ---------------------------------------------------------------- timing
function renderTimingSelect(a) {
  if (!a.matters) return;
  $("#tMatter").innerHTML = a.matters.filter((m) => !m.adverse).map((m) => `<option value="${m.id}">${esc(m.category)}: ${esc(m.name.slice(0, 80))} (${esc(m.verdict)})</option>`).join("");
}
const query = () => ({ date: $("#qDate").value, time: $("#qTime").value, lat: $("#qLat").value, lon: $("#qLon").value, tz: $("#qTz").value });
function rpHtml(rp) {
  return table(["Ruling planet", "Through", "Used?"], rp.planets.map((p) => [N[p.planet], esc(p.via), p.accepted ? `✓ ${esc(p.reason)}` : `<span class="retro">✗ ${esc(p.reason)}</span>`]));
}
$("#tRun").addEventListener("click", (e) => busy(e.target, async () => {
  const r = await api("timing", { details: state.details, options: state.options, matter: $("#tMatter").value, query: query() });
  $("#tOut").innerHTML = `<div class="answer"><b>${esc(r.window)}</b></div>
    <p>Fruitful ruling planets for houses ${r.houses.join(", ")}: <b>${r.fruitful.map((p) => N[p]).join(", ") || "none"}</b></p>
    ${r.running.length ? table(["Level", "Lord", "Supports?", "Until"], r.running.map((x) => [x.level, N[x.lord], x.supports ? "✓" : "✗", x.end])) : ""}
    ${r.dates.length ? "<h3>Candidate moments</h3>" + table(["When", "Lagna in", "Periods", "Dasa–Bhukti permit?"], r.dates.map((d) => [d.when, d.lagna, lords(d.periods), d.supported ? "✓" : "✗ (wait)"])) : "<p class='muted'>No moment in the window fits every condition.</p>"}
    ${r.stars.length ? "<h3>Fruitful stars</h3>" + table(["Sign", "Star", "Lord", "From", "To"], r.stars.map((s) => [s.sign, s.star, N[s.star_lord], s.from, s.to])) : ""}
    <h3>Ruling planets</h3>${rpHtml(r.ruling)}
    <p class="muted">Birth-time check: ${r.btr.matched.length} of 7 ruling planets match the birth chart${r.btr.passes ? " (passes)" : " (needs 4)"}.</p>`;
}));
$("#rRun").addEventListener("click", (e) => busy(e.target, async () => {
  const r = await api("ruling", { details: state.details, query: query(), expected: $("#qAmount").value });
  $("#rOut").innerHTML = rpHtml(r.ruling) + `<p>Accepted: <b>${r.ruling.accepted.map((p) => N[p]).join(", ")}</b></p>` +
    (r.quantum ? `<div class="answer">Quantum: ${r.quantum.percent}% of ${r.quantum.expected} ≈ <b>${r.quantum.indicated}</b></div>` : "") +
    `<p class="muted">Birth-time check: ${r.btr.matched.length}/7 match.</p>` + r.svg;
}));

// ---------------------------------------------------------------- report
let reportUrl = null;
$("#rMake").addEventListener("click", (e) => busy(e.target, async () => {
  $("#rLinks").hidden = true;
  const { html } = await localApi("report", { details: state.details, options: state.options, use_ai: $("#rAI").checked, share_documents: $("#rDocs").checked,
    documents: state.docs.map((d) => d.id), notes: $("#rNotes").value }, (m) => { $("#rStatus").innerHTML = `<p class="progress">${esc(m)}</p>`; });
  if (reportUrl) URL.revokeObjectURL(reportUrl);
  reportUrl = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const name = (state.details.name || "horoscope").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "horoscope";
  $("#rOpen").href = reportUrl;
  $("#rPdf").href = reportUrl; $("#rPdf").download = `${name}-report.html`;
  $("#rStatus").innerHTML = "<p>The report is ready. Open it, then use <b>Print / Save as PDF</b> at its top to keep a PDF.</p>";
  $("#rLinks").hidden = false;
}));
$("#rPrint").addEventListener("click", (e) => {
  e.preventDefault();
  if (!reportUrl) return;
  const w = window.open(reportUrl, "_blank");
  if (w) w.addEventListener("load", () => setTimeout(() => w.print(), 400));
});

// ---------------------------------------------------------------- settings
function renderStatus(s) {
  state.status = s;
  const rb = s.rulebook;
  $("#rbState").innerHTML = rb.loaded ? `<p class="found">✓ Rule book loaded (${rb.origin}): ${Object.entries(rb.counts).map(([k, v]) => `${v} ${k.replace("_", " ")}`).join(", ")}</p>` : `<p class="banner err">No rule book loaded yet.</p>`;
  $("#rbUnlock").hidden = !rb.locked;
  const ai = s.ai;
  $("#sProvider").innerHTML = ai.providers.map((p) => `<option value="${p.id}">${esc(p.label)}${p.has_key ? " ✓" : ""}</option>`).join("");
  $("#sProvider").value = ai.provider || "sarvam";
  $("#sLang").value = ai.language;
  fillProvider();
  const ready = ai.ready;
  const active = ai.providers.find((p) => p.id === ai.provider);
  for (const id of ["#rAI", "#askAI", "#docAI"]) { $(id).disabled = !ready; if (!ready) $(id).checked = false; }
  $("#rAIname").textContent = ready ? `(${active.label}, ${active.model})` : "(save an API key in Settings first)";
}
function fillProvider() {
  const p = state.status.ai.providers.find((x) => x.id === $("#sProvider").value);
  $("#sModel").value = p.model; $("#sKey").value = ""; $("#sKey").placeholder = p.has_key ? `Saved ${p.hint}` : "Paste key";
  $("#sModels").innerHTML = p.models.map((m) => `<option value="${esc(m)}">`).join("");
  $(".custom").hidden = p.id !== "custom"; $("#sBase").value = p.base_url || "";
}
$("#sProvider").addEventListener("change", fillProvider);
const settingsBody = () => ({ provider: $("#sProvider").value, model: $("#sModel").value, key: $("#sKey").value, base_url: $("#sBase").value, language: $("#sLang").value });
$("#sSave").addEventListener("click", (e) => busy(e.target, async () => { await api("settings", settingsBody()); await refresh(); $("#sOut").innerHTML = "<p class='found'>Saved.</p>"; }));
$("#sTest").addEventListener("click", (e) => busy(e.target, async () => {
  await api("settings", settingsBody()); await refresh();
  const r = await api("test-ai"); $("#sOut").innerHTML = `<p class="found">✓ ${esc(state.status.ai.providers.find((p) => p.id === $("#sProvider").value).label)} answered: “${esc(r.reply)}”</p>`;
}));
$("#sForget").addEventListener("click", (e) => busy(e.target, async () => { await api("settings", { provider: $("#sProvider").value, remove_key: true }); await refresh(); $("#sOut").innerHTML = "<p>Key removed.</p>"; }));
$("#sList").addEventListener("click", (e) => busy(e.target, async () => {
  await api("settings", settingsBody());
  const r = await api("models", { provider: $("#sProvider").value });
  $("#sModels").innerHTML = r.models.map((m) => `<option value="${esc(m)}">`).join("");
  $("#sOut").innerHTML = `<p class="muted">${r.models.length} models available. Click the Model box to pick one.</p>`;
}));
$("#rbPass").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#rbGo").click(); });
$("#rbGo").addEventListener("click", (e) => busy(e.target, async () => {
  $("#rbOut").innerHTML = `<p class="progress">Unlocking the rules…</p>`;
  const r = await api("unlock", { passphrase: $("#rbPass").value }); $("#rbPass").value = "";
  renderStatus(Object.assign(state.status, { rulebook: r.rulebook })); banner("");
  $("#rbOut").innerHTML = "<p class='found'>✓ Rules unlocked. You won't be asked again. Go to Birth details to cast a chart.</p>";
}));

// ---------------------------------------------------------------- birth-time rectification
let eventTypes = [];
function evRow(ev = {}) {
  const row = document.createElement("div");
  row.className = "ev-row";
  row.innerHTML = `<label>Event <select class="evKind">${eventTypes.map((t) => `<option value="${t.kind}">${esc(t.label)}</option>`).join("")}</select></label>
    <label>Date (optional) <input class="evDate" placeholder="2003-05, or empty if unknown"></label>
    <label>Note (optional) <input class="evNote" placeholder="e.g. joined a bank"></label>
    <button type="button" class="evDel" title="Delete this event">✕</button>`;
  if (ev.kind) row.querySelector(".evKind").value = ev.kind;
  row.querySelector(".evDate").value = ev.date || "";
  row.querySelector(".evNote").value = ev.note || "";
  row.querySelector(".evDel").onclick = () => { row.parentNode.removeChild(row); saveEvents(); };
  row.addEventListener("change", saveEvents);
  $("#evRows").appendChild(row);
}
const readEvents = () => $$("#evRows .ev-row").map((r) => ({ kind: r.querySelector(".evKind").value, date: r.querySelector(".evDate").value.trim(), note: r.querySelector(".evNote").value.trim() }));
const saveEvents = () => localStorage.setItem("astro-events", JSON.stringify(readEvents()));
$("#evAdd").addEventListener("click", () => evRow());
async function loadEventTypes() {
  eventTypes = (await api("event-types")).types;
  const saved = JSON.parse(localStorage.getItem("astro-events") || "[]");
  (saved.length ? saved : [{}, {}, {}]).forEach(evRow);
}

function bandHtml(b, i) {
  const pct = Math.round(b.score * 100);
  const range = b.from === b.to ? b.from : `${b.from} – ${b.to}`;
  return `<div class="band ${i === 0 ? "best" : ""}"><h3>${i === 0 ? "★ " : ""}${range}${b.contains_recorded ? " <span class='pill v-none'>recorded time</span>" : ""}</h3>
    <div class="meter"><i style="width:${pct}%"></i></div>
    <p>Fit <b>${pct}%</b> · Lagna ${esc(b.lagna)} · Sub lords of cusps 1–12: ${b.subs.join(" ")}</p>
    ${table(["Event", "Date", "Cusp → sub lord / star lord", "Promise", "Dasa – Bhukti – Antara", "Fit"], b.events.map((e) => [esc(e.event), e.date,
      `${e.cusp} → ${N[e.csl]} / ${N[e.sl]}`, Math.round(e.promise * 100) + "%",
      e.lords.length ? e.lords.map((l) => (l.signifies ? "✓ " : "✗ ") + N[l.lord]).join(" – ") : "<span class='muted'>no date</span>", Math.round(e.fit * 100) + "%"]))}
    <button data-usetime="${b.suggested}" data-usedate="${b.date}">Use ${b.suggested}${b.date !== state.rectDate ? " (" + b.date + ")" : ""}</button></div>`;
}
$("#evRun").addEventListener("click", (e) => busy(e.target, async () => {
  const { details } = readForm();
  if (!details.date || !details.time || !details.lat || !details.tz) throw new Error("Fill in the birth date, time and place on the Birth details tab first.");
  const events = readEvents();
  if (events.length < 3) throw new Error("Add at least three events or facts.");
  saveEvents();
  const r = await api("rectify", { details: { ...details, kind: "birth" }, events, window: +$("#evWindow").value, step: +$("#evStep").value });
  state.rectDate = details.date;
  const max = Math.max(...r.timeline.map((b) => b.score));
  const bars = r.timeline.map((b) => `<span class="${b.contains_recorded ? "rec" : ""}" style="height:${Math.max(4, Math.round((b.score / max) * 100))}%" title="${b.from}–${b.to}: ${Math.round(b.score * 100)}%"></span>`).join("");
  const top = r.bands.slice(0, 4);
  $("#evOut").innerHTML = `<div class="answer">${esc(r.verdict)}</div>
    <p class="muted">How well each time fits, from ${r.timeline[0].from} to ${r.timeline.at(-1).to} (maroon bar = recorded ${r.recorded}):</p><div class="timeline">${bars}</div>
    <h3>Best-fitting times</h3>${top.map((b, i) => bandHtml(b, i)).join("")}
    ${top.some((b) => b.contains_recorded) ? "" : "<h3>Your recorded time</h3>" + bandHtml(r.recorded_band, 9)}
    <p class="muted">Rectification narrows the time; it cannot prove it. When fits are close, prefer the time nearest the recorded one, and confirm with the ruling planets on the Timing tab when you can.</p>`;
}));
$("#evOut").addEventListener("click", (e) => {
  const t = e.target.dataset.usetime; if (!t) return;
  form.time.value = t; form.date.value = e.target.dataset.usedate;
  banner(`Birth time set to ${t}. Casting the chart again…`);
  form.requestSubmit();
});

// ---------------------------------------------------------------- updates
let updateLater = sessionStorage.getItem("astro-update-later") || "";
function renderUpdate(u) {
  $("#ver").textContent = "v" + u.current;
  $("#uAuto").checked = u.enabled;
  const show = u.available && u.available.version !== updateLater;
  $("#update-bar").hidden = !show;
  if (show) $("#update-text").textContent = `⬆ Astro Agent ${u.available.version} is available (you have ${u.current}).`;
}
$("#update-later").addEventListener("click", () => {
  updateLater = (state.status.update.available || {}).version || "";
  sessionStorage.setItem("astro-update-later", updateLater); $("#update-bar").hidden = true;
});
$("#update-now").addEventListener("click", (e) => busy(e.target, async () => {
  banner("Updating… the app will restart in a moment. Your rule book, settings and API key are kept.");
  const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
  if (reg) { await reg.update(); if (reg.waiting) reg.waiting.postMessage("activate"); }
  setTimeout(() => location.reload(), 2500);
}));
$("#uAuto").addEventListener("change", async (e) => {
  try { const u = await api("update-settings", { enabled: e.target.checked }); state.status.update = u; renderUpdate(u); banner("Saved."); }
  catch (err) { banner(err.message, true); }
});
$("#uCheck").addEventListener("click", (e) => busy(e.target, async () => {
  const u = await api("update-check"); state.status.update = u; updateLater = ""; renderUpdate(u);
  $("#uOut").innerHTML = u.available ? `<p class="found">Version ${esc(u.available.version)} is available. Use the Update now button at the top.</p>`
    : `<p class="muted">You have the latest version (${esc(u.current)}).</p>`;
}));

async function refresh() { renderStatus(await api("status")); renderUpdate(state.status.update); }
setInterval(async () => { try { const s = await api("status"); state.status.update = s.update; renderUpdate(s.update); } catch (e) { /* agent stopped */ } }, 30 * 60 * 1000);

// ---------------------------------------------------------------- start
(async () => {
  try {
    await init((m) => { $("#loading p").textContent = m; });
    $("#loading").hidden = true;
    await refresh();
    localApi("update-check").then((u) => { state.status.update = u; renderUpdate(u); }).catch(() => {});
    loadEventTypes().catch(() => {});
    const last = JSON.parse(localStorage.getItem("astro-last") || "null");
    if (last) {
      for (const [k, v] of Object.entries(last.details)) if (form[k] && v) form[k].value = v;
      form.practitioner.checked = !!last.options.practitioner; form.relation.value = last.options.relation || "1";
      $(".horary").hidden = form.kind.value !== "horary";
    }
    if (!state.status.rulebook.loaded) {
      banner("Welcome! Enter the passphrase you were given in Settings → Rule book to unlock the rules (once only).", true);
      showTab("settings");
      if (state.status.rulebook.locked) $("#rbPass").focus();
    }
  } catch (e) { $("#loading").hidden = true; banner(e.message, true); }
})();

// ---------------------------------------------------------------- phones: keep the chosen tab in view
const tabStrip = $(".tabs");
const markEnd = () => tabStrip.classList.toggle("end", tabStrip.scrollLeft + tabStrip.clientWidth >= tabStrip.scrollWidth - 4);
tabStrip.addEventListener("scroll", markEnd, { passive: true });
$$(".tabs button").forEach((b) => b.addEventListener("click", () => b.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" })));
markEnd();

// ---------------------------------------------------------------- install as an app, offline
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; $("#installBtn").hidden = false; });
$("#installBtn").addEventListener("click", async () => {
  if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; $("#installBtn").hidden = true; }
});
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $("#iosHint").hidden = false;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").then((reg) => {
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w && w.addEventListener("statechange", () => {
        if (w.state === "installed" && navigator.serviceWorker.controller) localApi("update-check").then((u) => { state.status.update = u; renderUpdate(u); });
      });
    });
  }).catch(() => {});
  // reload only when an installed copy switches to a new version, never on the very first visit
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}
