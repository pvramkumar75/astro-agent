import { api as localApi, init, VERSION } from "./js/services.js?v=1.6.1";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const N = { Su: "Sun", Mo: "Moon", Ma: "Mars", Me: "Mercury", Ju: "Jupiter", Ve: "Venus", Sa: "Saturn", Ra: "Rahu", Ke: "Ketu", Ur: "Uranus", Ne: "Neptune", Pl: "Pluto" };
const PL = ["Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Ra", "Ke"];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const state = { analysis: null, details: null, options: null, status: null, docs: [], cusp: 1 };
const loadSystems = () => import("./js/systems.js?v=1.6.1");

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

document.addEventListener("click", (e) => { if (e.target.id === "banner") e.target.hidden = true; });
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

// ---------------------------------------------------------------- screens: the home page and one screen at a time
const TITLES = { home: "Home", details: "Birth Details", today: "Panchangam", tarabalam: "Tara Balam", rectify: "Birth Time", chart: "KP Kundali",
  predictions: "Predictions", cusps: "Cusp Reading", ask: "Ask the Agent", timing: "Event Timing", report: "Life Report", settings: "Settings",
  parashara: "Parashara Kundali", ashtaka: "Ashtaka Varga", yogas: "Yogas", jaimini: "Jaimini", bnn: "Bhrigu Nandi Nadi", nadi: "Nakshatra Nadi",
  numerology: "Numerology", matching: "Marriage Matching", palm: "Palm Reading", face: "Face Reading" };
const NEEDS_CHART = ["chart", "predictions", "cusps", "ask", "timing", "report", "parashara", "ashtaka", "yogas", "jaimini", "bnn", "nadi", "numerology"];
const SYSTEM_SCREENS = ["home", "parashara", "ashtaka", "yogas", "jaimini", "bnn", "nadi", "numerology", "matching", "palm", "face"];
let current = "home", wanted = "", systemsModule = null;
const systems = () => (systemsModule ||= loadSystems().then((m) => { m.setup({ state, api, esc, table, banner, busy }); return m; }));

function showTab(name, push = true) {
  if (!TITLES[name] || name === "tarabalam") name = "home";
  if (NEEDS_CHART.includes(name) && !state.analysis) return needChart(name);
  if (current !== name && systemsModule) systemsModule.then((m) => m.leave());
  if (push && (location.hash.slice(1) || "home") !== name) history.pushState(null, "", "#" + name);
  current = name;
  $$(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + name));
  $("#crumb").classList.toggle("athome", name === "home");
  $("#crumbTitle").textContent = TITLES[name];
  window.scrollTo(0, 0);
  if (SYSTEM_SCREENS.includes(name)) {
    systems().then((m) => { const el = $("#tab-" + name); if (name === "home") m.home(el); else m.render(name, el); })
      .catch((e) => { console.error(e); banner("This screen could not be loaded. Reload the app.", true); });
  }
  if (name === "today" && !pcData) loadPanchang();
}

// Screens that work from a chart: cast it from the saved details, or ask for them first.
function needChart(name) {
  const ask = () => { showTab("details"); wanted = name; banner(`Enter the birth details and tap “Cast the chart” to open ${TITLES[name]}.`); };
  if (!form.date.value || !form.time.value || !form.lat.value || !form.tz.value) return ask();
  wanted = name;
  banner("Casting your chart…");
  castChart().then(() => banner("")).catch((e) => { banner(e.message, true); showTab("details"); });
}

function openItem(id) {
  banner("");
  wanted = "";
  if (id === "horary") {
    form.kind.value = "horary"; $(".horary").hidden = false; showTab("details");
    return banner("Prashna: choose a horary number from 1 to 249, give the time and place of the question, then cast the chart.");
  }
  if (id === "tarabalam") {
    if (!state.analysis) return needChart("tarabalam");
    showTab("today");
    return loadPanchang().then(() => { const card = $("#pcOut .personal"); if (card) card.scrollIntoView({ behavior: "smooth" }); });
  }
  showTab(id);
}
$("#goHome").addEventListener("click", () => { wanted = ""; banner(""); showTab("home"); });
document.addEventListener("click", (e) => { const t = e.target.closest("[data-go]"); if (t) openItem(t.dataset.go); });
window.addEventListener("popstate", () => showTab(location.hash.slice(1) || "home", false));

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

async function castChart() {
  const { details, options } = readForm();
  const a = await api("chart", { details, options });
  state.analysis = a; state.details = details; state.options = options;
  localStorage.setItem("astro-last", JSON.stringify({ details, options }));
  renderAll();
  const next = wanted || "chart";
  wanted = "";
  if (next === "tarabalam") openItem(next); else showTab(next);
}
form.addEventListener("submit", (e) => {
  e.preventDefault();
  busy($("button[type=submit]", form), castChart);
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
  $("#pick").innerHTML = ""; $("#reading").innerHTML = "";
  if (pcData && pcData.personal === undefined) pcData = null; // Panchangam can now add Tarabalam for this chart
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

// ---------------------------------------------------------------- predictions, grouped by life area
const CAREER_WORDS = /job|promotion|salary|recognition|profession|service|consulting|resign|termination|suspension/i;
const HEALTH_WORDS = /health|disease|illness|surgery|accident|hospital|recovery|depression|addiction|blind|insan|madness|lagna|cure/i;
const AREAS = [
  { id: "marriage", label: "Marriage", icon: "💍", cusp: 7, test: (m) => m.category === "Marriage" },
  { id: "career", label: "Career", icon: "💼", cusp: 10, test: (m) => m.category === "Career" || CAREER_WORDS.test(m.name) },
  { id: "wealth", label: "Wealth", icon: "💰", cusp: 2, test: (m) => m.category === "Income" || m.category === "Losses" },
  { id: "children", label: "Children", icon: "👶", cusp: 5, test: (m) => m.category === "Child Birth" },
  { id: "property", label: "Property", icon: "🏠", cusp: 4, test: (m) => m.category === "Property" },
  { id: "travel", label: "Travel", icon: "✈️", cusp: 12, test: (m) => m.category === "Travel" },
  { id: "health", label: "Health", icon: "🩺", cusp: 6, test: (m) => HEALTH_WORDS.test(m.name) },
  { id: "education", label: "Education", icon: "📚", cusp: 9, test: (m) => /school|education|studies|degree/i.test(m.name) },
  { id: "other", label: "Other", icon: "✦", cusp: 1, test: () => true },
];
const areaOf = (m) => AREAS.find((a) => a.test(m)).id;
const GOODV = ["Promised", "Promised with Difficulty", "Delayed"];
state.area = state.area || "marriage";

function renderMatters(a) {
  if (!a.matters) { $("#mAreas").innerHTML = ""; $("#matters").innerHTML = "<p class='muted'>Unlock the rule book in Settings to see predictions.</p>"; return; }
  for (const m of a.matters) m.area = areaOf(m);
  const vs = [...new Set(a.matters.map((m) => m.verdict))];
  $("#mVerdict").innerHTML = `<option value="">All verdicts</option>` + vs.map((v) => `<option>${esc(v)}</option>`).join("");
  $("#mAreas").innerHTML = AREAS.map((ar) => {
    const ms = a.matters.filter((m) => m.area === ar.id);
    const good = ms.filter((m) => !m.adverse && GOODV.includes(m.verdict)).length;
    return `<button role="tab" data-area="${ar.id}" class="chip${state.area === ar.id ? " on" : ""}">${ar.icon} ${ar.label}<small>${good}/${ms.length}</small></button>`;
  }).join("");
  drawMatters();
}
$("#mAreas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-area]"); if (!b) return;
  state.area = b.dataset.area; $$("#mAreas .chip").forEach((c) => c.classList.toggle("on", c === b));
  b.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  drawMatters();
});
["input", "change"].forEach((t) => { $("#mFilter").addEventListener(t, drawMatters); $("#mVerdict").addEventListener(t, drawMatters); });

const hs = (h) => (h && h.length ? h.join(", ") : "none");
// "house 6, which works" / "houses 6, 8, which work"
const housesWork = (h) => (h.length === 1 ? `house ${h[0]}, which works` : `houses ${h.join(", ")}, which work`);
function basisLine(m) {
  const P = state.analysis.chart.planets, sl = P[m.sl];
  return `<b>${nthText(m.house)} cusp</b> → sub lord <b>${N[m.csl]}</b> → star lord <b>${N[m.sl]}</b> (in house ${sl.house}${sl.owns.length ? ", owns " + sl.owns.join(", ") : ""}) · rule needs <b>${hs(m.target)}</b> · chain gives <b>${hs(m.met)}</b>`;
}
function why(m) {
  if (m.adverse) {
    if (m.verdict === "Indicated") return `This difficulty is shown: the deciding star lord connects to its houses ${hs(m.met_dep.concat(m.met_own))}.`;
    if (m.verdict === "Mildly Indicated") return `Only partly shown: some of its houses (${hs(m.met)}) are connected, not all of them firmly.`;
    return `Not shown: the houses this difficulty needs (${hs(m.target)}) are not firmly connected${m.cautions.length ? "; " + m.cautions[0].replace(/\.$/, "") : ""}.`;
  }
  switch (m.verdict) {
    case "Promised": return m.met_dep.length ? `Promised: the star lord is placed in house ${hs(m.met_dep)}, which the rule needs (placement decides).`
      : `Promised: the star lord owns house ${hs(m.met_own)}, which the rule needs (ownership supports).`;
    case "Promised with Difficulty": return `Promised, with difficulty: the rule houses ${hs(m.met)} are connected, but so is ${housesWork(m.against)} against this matter.`;
    case "Delayed": return `Promised but delayed: ${(m.cautions.find((c) => /Delay/.test(c)) || "a retrograde planet in the chain slows it").replace(/\.$/, "")}.`;
    case "Weak": return `Weak: the rule houses (${hs(m.met_other)}) come only through planets conjunct or opposite, not through the star lord itself.`;
    case "Difficult": return `Difficult: the star lord is placed in ${housesWork(m.against)} against this matter.`;
    case "Denied": return `Denied: the star lord ${N[m.sl]} is retrograde; the toolkit reads a retrograde star lord as denial.`;
    case "Not Promised": return `Not promised: none of the houses the rule needs (${hs(m.target)}) connect to this cusp's chain.`;
    default: return "";
  }
}
const nthText = (n) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n] || "th");

function matterBody(m) {
  return `<h4>Full chain</h4><div class="chain">${m.chain.map((l) => `<p>${esc(l)}</p>`).join("")}</div>
    <p><b>Rule:</b> cusp ${m.house}${m.house !== m.primary ? ` (rotated from ${m.primary})` : ""} → ${esc(m.rule)}</p>
    ${m.cautions.map((c) => `<p class="muted">⚠ ${esc(c)}</p>`).join("")}${m.notes.map((c) => `<p class="muted">• ${esc(c)}</p>`).join("")}
    <button data-periods="${m.id}" data-adverse="${m.adverse ? 1 : ""}">When? Find periods and checklist</button><div class="periods"></div>`;
}

function drawMatters() {
  const a = state.analysis; if (!a || !a.matters) return;
  const ar = AREAS.find((x) => x.id === state.area) || AREAS[0];
  const q = $("#mFilter").value.toLowerCase(), v = $("#mVerdict").value;
  const inArea = a.matters.filter((m) => m.area === ar.id);
  const shown = inArea.filter((m) => (!q || m.name.toLowerCase().includes(q)) && (!v || m.verdict === v))
    // the general matter first ("Marriage" before "Marriage through advertisement"), difficulties last
    .sort((x, y) => (x.adverse - y.adverse) || (x.name.length - y.name.length));
  const reading = a.cusp_readings && a.cusp_readings[ar.cusp - 1];
  const tally = {};
  for (const m of inArea) tally[m.verdict] = (tally[m.verdict] || 0) + 1;
  $("#mAreaHead").innerHTML = `<div class="area-head"><h3>${ar.icon} ${ar.label}</h3>
    <p class="muted">${Object.entries(tally).map(([k, n]) => `${n} ${esc(k.toLowerCase())}`).join(" · ")}</p>
    ${reading ? `<details class="area-basis"><summary>Basis for ${ar.label.toLowerCase()}: the ${nthText(ar.cusp)} cusp chain</summary><div class="chain">${reading.chain.map((l) => `<p>${esc(l)}</p>`).join("")}</div></details>` : ""}</div>`;
  $("#matters").innerHTML = (shown.length ? "" : "<p class='muted'>No matters match.</p>") +
    shown.map((m) => `<details class="matter v-${m.adverse ? "adv" : GOODV.includes(m.verdict) ? "ok" : "no"}"><summary><span class="id">${m.id}</span><span class="nm">${esc(m.name)}</span><span class="cat">cusp ${m.house}</span>${pill(m.verdict, m.adverse)}
      <span class="basis">${basisLine(m)}</span><span class="why">${esc(why(m))}</span><span class="more">Tap for the full chain and timing ▾</span></summary><div class="body">${matterBody(m)}</div></details>`).join("");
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
  $("#readChart").disabled = !ready;
  $("#readChart").title = ready ? "" : "Save an AI key in Settings first";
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
  state.analysis = null; // the next screen casts the chart again, now with predictions
  $("#rbOut").innerHTML = "<p class='found'>✓ Rules unlocked. You won't be asked again. Tap Home to begin.</p>";
}));

// ---------------------------------------------------------------- Panchangam (interactive day view)
const GLYPH = { Su: "☉", Mo: "☽", Ma: "♂", Me: "☿", Ju: "♃", Ve: "♀", Sa: "♄", Ra: "☊", Ke: "☋" };
const pc = Object.assign({ date: "" }, JSON.parse(localStorage.getItem("astro-pc") || "{}"));
let pcData = null;
const jdNow = () => 2440587.5 + Date.now() / 86400000;

function placeToday(tz) {
  if (/^[+-]/.test(tz)) {
    const [h, m] = tz.slice(1).split(":");
    const off = (tz[0] === "-" ? -1 : 1) * (+h * 60 + +(m || 0));
    return new Date(Date.now() + off * 60000).toISOString().slice(0, 10);
  }
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
}
function shiftDate(iso, days) {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}
function inMinutes(jd) {
  const mins = Math.round((jd - jdNow()) * 1440);
  const h = Math.floor(Math.abs(mins) / 60), m = Math.abs(mins) % 60;
  return (h ? `${h} h ` : "") + `${m} min`;
}
function savePc() { localStorage.setItem("astro-pc", JSON.stringify({ name: pc.name, lat: pc.lat, lon: pc.lon, tz: pc.tz })); }

function defaultPlace() {
  if (pc.lat !== undefined && pc.tz) return true;
  const f = new FormData(form);
  if (f.get("lat") && f.get("lon") && f.get("tz")) {
    Object.assign(pc, { name: f.get("place") || "Birth place", lat: +f.get("lat"), lon: +f.get("lon"), tz: f.get("tz") });
    return true;
  }
  return false;
}

async function loadPanchang() {
  if (!defaultPlace()) { $("#pcPlaceName").textContent = "Choose a place →"; return; }
  if (!pc.date) pc.date = placeToday(pc.tz);
  $("#pcDate").value = pc.date;
  $("#pcPlaceName").innerHTML = `<b>${esc(pc.name || "Place")}</b> <span class="muted">(${(+pc.lat).toFixed(2)}, ${(+pc.lon).toFixed(2)} · ${esc(pc.tz)})</span>`;
  $("#pcOut").innerHTML = `<p class="progress card">Calculating the Panchangam…</p>`;
  try {
    const { details } = readForm();
    pcData = await api("panchang", { date: pc.date, lat: pc.lat, lon: pc.lon, tz: pc.tz, details });
    drawPanchang();
  } catch (e) { $("#pcOut").innerHTML = ""; banner(e.message, true); }
}

function currentOf(list, now) {
  return list.find((x) => (x.since_jd === null || x.since_jd <= now) && (x.until_jd === null || now < x.until_jd)) || null;
}

function drawPanchang() {
  const p = pcData; if (!p) return;
  const now = jdNow(), live = now >= p.sunrise_jd && now < p.next_sunrise_jd;
  const limb = (key, label, icon, extra = (x) => "") => {
    const items = p[key];
    return `<div class="limb"><div class="limb-h">${icon} ${label}</div>${items.map((x) => {
      const on = live && currentOf([x], now);
      return `<div class="limb-i${on ? " now" : ""}"><b>${esc(x.name)}</b>${extra(x)}<span>${x.until ? "until " + esc(x.until) : ""}</span>${on ? "<em>now</em>" : ""}</div>`;
    }).join("")}</div>`;
  };
  let nowCard = "";
  if (live) {
    const t = currentOf(p.tithi, now), s = currentOf(p.nakshatra, now), y = currentOf(p.yoga, now), k = currentOf(p.karana, now);
    const hora = p.horas.find((x) => x.start_jd <= now && now < x.end_jd);
    const active = p.periods.filter((x) => x.start_jd <= now && now < x.end_jd);
    const next = p.periods.filter((x) => x.start_jd > now).sort((a, b) => a.start_jd - b.start_jd)[0];
    nowCard = `<div class="card now-card"><h2>Right now</h2><div class="now-grid">
      <div><small>Tithi</small><b>${esc(t ? t.name : "-")}</b>${t && t.until_jd ? `<span>changes in ${inMinutes(t.until_jd)}</span>` : ""}</div>
      <div><small>Nakshatra</small><b>${esc(s ? s.name : "-")}</b>${s && s.until_jd ? `<span>changes in ${inMinutes(s.until_jd)}</span>` : ""}</div>
      <div><small>Yoga · Karana</small><b>${esc(y ? y.name : "-")} · ${esc(k ? k.name : "-")}</b></div>
      <div><small>Hora</small><b>${hora ? GLYPH[hora.planet] + " " + esc(hora.name) : "-"}</b>${hora ? `<span>until ${esc(hora.end)}</span>` : ""}</div></div>
      ${active.map((x) => `<p class="now-alert ${x.kind}">${x.kind === "bad" ? "⚠" : "✓"} <b>${esc(x.name)}</b> is on now, ends in ${inMinutes(x.end_jd)} (${esc(x.end)})</p>`).join("")}
      ${next ? `<p class="muted">Next: <b>${esc(next.name)}</b> at ${esc(next.start)}, in ${inMinutes(next.start_jd)}.</p>` : ""}</div>`;
  }
  const span = p.next_sunrise_jd - p.sunrise_jd, pos = (jd) => Math.max(0, Math.min(100, ((jd - p.sunrise_jd) / span) * 100));
  const segs = p.periods.map((x, i) => `<button class="seg ${x.kind}" data-seg="${i}" style="left:${pos(x.start_jd)}%;width:${Math.max(0.6, pos(x.end_jd) - pos(x.start_jd))}%" title="${esc(x.name)} ${esc(x.start)}–${esc(x.end)}"></button>`).join("");
  const timeline = `<div class="card"><h2>The day at a glance</h2>
    ${live ? `<div class="tl-top"><span style="left:${pos(now)}%">▼ now</span></div>` : ""}
    <div class="tl"><div class="tl-day" style="width:${pos(p.sunset_jd)}%"></div>${segs}${live ? `<div class="tl-now" style="left:${pos(now)}%"></div>` : ""}</div>
    <div class="tl-scale"><span>☀ ${esc(p.sunrise)}</span><span style="left:${pos(p.sunset_jd)}%">🌇 ${esc(p.sunset)}</span><span class="r">☀ ${esc(p.next_sunrise)}</span></div>
    <p id="segInfo" class="muted">Tap a coloured block to see what it is.</p>
    <div class="legend"><span class="bad">Rahu, Yama, Gulika, Durmuhurtam</span><span class="good">Abhijit</span></div>
    ${table(["Period", "From", "To", ""], p.periods.map((x) => [`<span class="dot ${x.kind}"></span>${esc(x.name)}`, esc(x.start), esc(x.end),
      live && x.start_jd <= now && now < x.end_jd ? "<b>now</b>" : live && x.start_jd > now ? `in ${inMinutes(x.start_jd)}` : esc(x.note || "")]))}</div>`;
  const horaNow = live ? p.horas.findIndex((x) => x.start_jd <= now && now < x.end_jd) : -1;
  const horas = `<div class="card"><h2>Hora (planetary hours)</h2><div class="horas">${p.horas.map((x, i) =>
    `<div class="hora${i === horaNow ? " now" : ""}${x.night ? " night" : ""}"><span class="g">${GLYPH[x.planet]}</span><b>${esc(x.name)}</b><small>${esc(x.start)}</small></div>`).join("")}</div>
    <p class="muted">Day horas run sunrise to sunset, night horas sunset to the next sunrise; the first hora belongs to the weekday's lord.</p></div>`;
  const cal = `<div class="card"><h2>Calendar</h2><div class="kv">
    <b>Weekday</b><span>${esc(p.vara)}</span><b>Month (Amanta)</b><span>${esc(p.masa)} · ${esc(p.paksha)} paksha</span>
    <b>Month (Purnimanta)</b><span>${esc(p.masa_purnimanta)}</span><b>Samvatsara</b><span>${esc(p.samvatsara)} · Shaka ${p.shaka} · Vikram ${p.vikram}</span>
    <b>Ayana · Ritu</b><span>${esc(p.ayana)} · ${esc(p.ritu)}</span><b>Sun · Moon sign</b><span>${esc(p.sun_sign)} · ${esc(p.moon_sign)} (at sunrise)</span>
    <b>Sunrise · Sunset</b><span>${esc(p.sunrise)} · ${esc(p.sunset)}</span><b>Ayanamsa</b><span>${esc(p.ayanamsa)}</span></div>
    ${p.polar ? "<p class='banner'>The Sun does not rise or set here on this date; a 6 am – 6 pm day is used.</p>" : ""}</div>`;
  let mine = "";
  if (p.personal) {
    const q = p.personal;
    mine = `<div class="card personal"><h2>For ${esc((state.details && state.details.name) || "you")}</h2>
      <p class="muted">Birth star ${esc(q.birth_star)}, Moon sign ${esc(q.birth_sign)} (from Birth details).</p>
      ${q.taras.map((t, i) => {
        const st = p.nakshatra[i], past = live && st && st.until_jd && st.until_jd < now, on = live && st && currentOf([st], now);
        return `<p class="tara${past ? " past" : ""}${on ? " now" : ""}"><span class="pill ${t.good ? "v-good" : "v-bad"}">${esc(t.tara)} tara</span> while the Moon is in <b>${esc(t.star)}</b>${t.until ? " until " + esc(t.until) : ""}: ${esc(t.meaning)}${on ? " <em>now</em>" : past ? " <small>(over)</small>" : ""}</p>`;
      }).join("")}
      <p><span class="pill ${q.chandrabalam ? "v-good" : "v-bad"}">Chandrabalam ${q.chandrabalam ? "good" : "weak"}</span> The Moon is in the ${nthText(q.chandra_house)} sign from your Moon.</p></div>`;
  }
  $("#pcOut").innerHTML = nowCard + `<div class="card"><h2>Pancha Anga</h2><div class="limbs">
    ${limb("tithi", "Tithi", "🌗")}${limb("nakshatra", "Nakshatra", "✨", (x) => ` <small>pada ${x.pada} · lord ${N[x.lord]}</small>`)}
    ${limb("yoga", "Yoga", "🔗")}${limb("karana", "Karana", "◐")}
    <div class="limb"><div class="limb-h">📅 Vara</div><div class="limb-i"><b>${esc(p.vara)}</b><span>lord ${N[p.vara_lord]}</span></div></div></div></div>`
    + mine + timeline + horas + cal;
}
$("#pcOut").addEventListener("click", (e) => {
  const s = e.target.closest("[data-seg]"); if (!s) return;
  const x = pcData.periods[+s.dataset.seg];
  $("#segInfo").innerHTML = `<b>${esc(x.name)}</b>: ${esc(x.start)} – ${esc(x.end)}${x.note ? " · " + esc(x.note) : ""}`;
});
$("#pcPrev").addEventListener("click", () => { pc.date = shiftDate(pc.date || placeToday(pc.tz || "UTC"), -1); loadPanchang(); });
$("#pcNext").addEventListener("click", () => { pc.date = shiftDate(pc.date || placeToday(pc.tz || "UTC"), 1); loadPanchang(); });
$("#pcToday").addEventListener("click", () => { pc.date = pc.tz ? placeToday(pc.tz) : ""; loadPanchang(); });
$("#pcDate").addEventListener("change", (e) => { if (e.target.value) { pc.date = e.target.value; loadPanchang(); } });
let pcItems = [], pcTimer = null;
$("#pcPlace").addEventListener("input", () => {
  clearTimeout(pcTimer);
  pcTimer = setTimeout(async () => {
    const q = $("#pcPlace").value.trim();
    if (q.length < 2) { $("#pcPlaceList").hidden = true; return; }
    pcItems = (await api("places", { q })).places;
    $("#pcPlaceList").innerHTML = pcItems.map((p, i) => `<li data-i="${i}">${esc(p.name)}, ${esc(p.country)}</li>`).join("");
    $("#pcPlaceList").hidden = !pcItems.length;
  }, 250);
});
$("#pcPlaceList").addEventListener("mousedown", (e) => {
  const li = e.target.closest("li"); if (!li) return;
  const p = pcItems[li.dataset.i];
  Object.assign(pc, { name: `${p.name}, ${p.country}`, lat: p.lat, lon: p.lon, tz: p.tz, date: "" });
  savePc(); $("#pcPlace").value = ""; $("#pcPlaceList").hidden = true; loadPanchang();
});
$("#pcPlace").addEventListener("blur", () => setTimeout(() => { $("#pcPlaceList").hidden = true; }, 150));
$("#pcHere").addEventListener("click", () => {
  if (!navigator.geolocation) return banner("This device cannot share its location.", true);
  banner("Finding your location…");
  navigator.geolocation.getCurrentPosition((pos) => {
    Object.assign(pc, { name: "My location", lat: +pos.coords.latitude.toFixed(4), lon: +pos.coords.longitude.toFixed(4),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", date: "" });
    savePc(); banner(""); loadPanchang();
  }, () => banner("Location was not shared. Type a city instead.", true), { timeout: 15000 });
});
setInterval(() => { if ($("#tab-today").classList.contains("on") && pcData) {
  if (jdNow() >= pcData.next_sunrise_jd && pc.date === placeToday(pc.tz)) loadPanchang(); else drawPanchang(); } }, 60000);

// ---------------------------------------------------------------- chart: tap a planet or house
$("#svg").addEventListener("click", (e) => {
  const g = e.target.closest("[data-pick]"); if (!g || !state.analysis) return;
  $$("#svg .pick.sel").forEach((x) => x.classList.remove("sel")); g.classList.add("sel");
  showPick(g.dataset.pick);
});
function showPick(id) {
  const a = state.analysis, c = a.chart;
  let html;
  if (id[0] === "c") {
    const h = +id.slice(1), cu = c.cusps[h - 1], r = a.cusp_readings && a.cusp_readings[h - 1];
    html = `<h3>House ${ROMAN[h - 1]} (${nthText(h)} cusp)</h3>
      <p>${esc(cu.sign_name)} ${dms(cu.deg)} · star ${esc(cu.star_name)} · sign lord ${N[cu.sign_lord]}, star lord ${N[cu.star_lord]}, <b>sub lord ${N[cu.sub_lord]}</b></p>
      ${r ? `<p class="muted">${esc(r.meaning.slice(0, 220))}…</p><div class="chain">${r.chain.map((l) => `<p>${esc(l)}</p>`).join("")}</div>
      ${r.matches.filter((m) => m.grade === "decides").slice(0, 4).map((m) => `<p>• ${esc(m.promise)} <span class="muted">[${m.id}]</span></p>`).join("")}
      <button data-gocusp="${h}">All rules for this house →</button>` : ""}`;
  } else if (id === "Fo") {
    const f = c.fortuna;
    html = `<h3>Fortuna (Part of Fortune)</h3><p>${esc(f.sign_name)} ${dms(f.deg)} · ${esc(f.star_name)} · star lord ${N[f.star_lord]}, sub lord ${N[f.sub_lord]} · house ${f.house}</p>
      <p class="muted">Lagna + Moon − Sun. The toolkit reads its house as where fortune and money flow.</p>`;
  } else {
    const p = c.planets[id], s = p.signification;
    const lv = p.levels ? [1, 2, 3, 4].map((l) => { const hh = Object.keys(p.levels).filter((x) => p.levels[x] === l); return hh.length ? `L${l}: ${hh.join(", ")}` : ""; }).filter(Boolean).join(" · ") : "";
    html = `<h3>${GLYPH[id] || ""} ${N[id]}${p.retro ? ' <span class="retro">retrograde</span>' : ""}</h3>
      <p>${esc(p.sign_name)} ${dms(p.deg)} · ${esc(p.star_name)} pada ${p.pada} · house ${p.house}${p.owns && p.owns.length ? " · owns " + p.owns.join(", ") : ""}</p>
      <p>Sign lord ${N[p.sign_lord]} · star lord ${N[p.star_lord]} · sub lord ${N[p.sub_lord]} · sub-sub ${N[p.ssub_lord]}</p>
      ${s ? `<div class="kv"><b>Through star lord</b><span>placed ${hs(s.star.dep)} · owns ${hs(s.star.own)}</span><b>Through sub lord</b><span>placed ${hs(s.sub.dep)} · owns ${hs(s.sub.own)}</span>
      ${s.conj.planets.length ? `<b>Conjunct</b><span>${s.conj.planets.map((x) => N[x]).join(", ")} → ${hs(s.conj.dep)}</span>` : ""}${s.opp.planets.length ? `<b>Opposed</b><span>${s.opp.planets.map((x) => N[x]).join(", ")} → ${hs(s.opp.dep)}</span>` : ""}
      <b>Signifies</b><span>${lv || "-"}</span><b>Nature</b><span>${esc(p.nature)}${p.untenanted ? " · untenanted (no planet in its star)" : ""}</span></div>` : ""}`;
  }
  $("#pick").innerHTML = `<div class="pick-card">${html}<button class="close" aria-label="Close">✕</button></div>`;
  $("#pick").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
$("#pick").addEventListener("click", (e) => {
  if (e.target.classList.contains("close")) { $("#pick").innerHTML = ""; $$("#svg .pick.sel").forEach((x) => x.classList.remove("sel")); }
  const h = e.target.dataset && e.target.dataset.gocusp;
  if (h) { state.cusp = +h; renderCusps(state.analysis); showTab("cusps"); }
});

// ---------------------------------------------------------------- chart: AI reading
function lightMarkdown(text) {
  return String(text).split(/\n{2,}/).map((blockText) => {
    const t = esc(blockText.trim()).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    return t.startsWith("#") ? `<h4>${t.replace(/^#+\s*/, "")}</h4>` : `<p>${t.replace(/\n/g, "<br>")}</p>`;
  }).join("");
}
$("#readChart").addEventListener("click", (e) => busy(e.target, async () => {
  $("#reading").innerHTML = `<p class="progress">Your AI is reading the chart…</p>`;
  try {
    const r = await api("chart-reading", { details: state.details, options: state.options });
    $("#reading").innerHTML = `<div class="reading">${lightMarkdown(r.text)}</div><p class="muted">Written by ${esc(r.provider)} from the rule results.${r.checks.length ? " Automatic check: " + esc(r.checks.join("; ")) + "." : ""}</p>`;
  } catch (err) { $("#reading").innerHTML = ""; throw err; }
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
    } else {
      showTab(location.hash.slice(1) || "home", false);
    }
  } catch (e) { $("#loading").hidden = true; banner(e.message, true); }
})();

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
