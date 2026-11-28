"""Turn the desktop interface (astroagent/web) into the phone/laptop app interface (webapp/).

Run after changing astroagent/web/*:  python tools/make_webapp_ui.py
The desktop files are copied and the few server-specific parts are replaced.
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC, DST = ROOT / "astroagent" / "web", ROOT / "webapp"


def patch(text, old, new, where):
    if text.count(old) != 1:
        raise SystemExit("make_webapp_ui: cannot find the expected text in %s:\n%s" % (where, old[:120]))
    return text.replace(old, new)


def build_js():
    js = (SRC / "app.js").read_text(encoding="utf-8")
    js = patch(js, '"use strict";\nconst TOKEN = document.querySelector(\'meta[name="astro-token"]\').content;\n',
               'import { api as localApi, init, VERSION } from "./js/services.js";\n', "app.js header")
    js = patch(js, '''async function api(name, body = {}) {
  const res = await fetch("/api/" + name, { method: "POST", headers: { "Content-Type": "application/json", "X-Astro-Token": TOKEN }, body: JSON.stringify(body) });
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (!res.ok) throw new Error(data.error || "Request failed (" + res.status + ")");
  return data;
}''', '''async function api(name, body = {}, progress) {
  // everything runs inside the app: no server
  return localApi(name, JSON.parse(JSON.stringify(body, (k, v) => (v instanceof File ? undefined : v))), progress);
}
window.api = api;
window.astroState = state; // for troubleshooting from the browser console''', "api()")
    # uploads: hand the File objects straight to the engine
    js = patch(js, '''    const payload = await Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) })));
    const res = await api("documents", { files: payload, use_ai: $("#docAI").checked });''',
               '''    const res = await localApi("documents", { files, use_ai: $("#docAI").checked });''', "upload")
    # report: build in the app, open in a new tab with a print button
    js = patch(js, '''$("#rMake").addEventListener("click", (e) => busy(e.target, async () => {
  $("#rLinks").hidden = true;
  const { job } = await api("report", { details: state.details, options: state.options, use_ai: $("#rAI").checked, share_documents: $("#rDocs").checked,
    documents: state.docs.map((d) => d.id), notes: $("#rNotes").value });
  for (;;) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const s = await api("job", { job });
    $("#rStatus").innerHTML = `<p class="progress">${esc(s.message)}</p>`;
    if (s.state === "done") {
      $("#rStatus").innerHTML = "<p>The report is ready.</p>";
      $("#rOpen").href = `/report/${s.report}.html`; $("#rPrint").href = `/report/${s.report}.html?print=1`;
      $("#rPdf").href = `/report/${s.report}.pdf`; $("#rLinks").hidden = false;
      window.open($("#rOpen").href, "_blank", "noopener"); return;
    }
    if (s.state === "failed") throw new Error(s.message);
  }
}));
$("#rPdf").addEventListener("click", (e) => { e.target.textContent = "Preparing PDF…"; setTimeout(() => { e.target.textContent = "Download PDF"; }, 6000); });''',
               '''let reportUrl = null;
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
});''', "report")
    js = patch(js, '''  if (!s.pdf) $("#rPdf").title = "No Edge/Chrome found: use Print and choose Save as PDF.";\n''', "", "pdf title")
    js = patch(js, '''$("#rbFile").addEventListener("change", async (e) => {
  const file = e.target.files[0]; if (!file) return;
  $("#rbOut").innerHTML = `<p class="progress">Converting the rule book…</p>`;
  try { const r = await api("rulebook", { data: await toBase64(file) }); renderStatus(Object.assign(state.status, { rulebook: r.rulebook })); $("#rbOut").innerHTML = "<p class='found'>Rules loaded. Cast the chart again to see predictions.</p>"; }
  catch (err) { $("#rbOut").innerHTML = ""; banner(err.message, true); }
  e.target.value = "";
});\n''', "", "xlsx import")
    js = patch(js, '''$("#rbGo").addEventListener("click", (e) => busy(e.target, async () => {
  const r = await api("unlock",''', '''$("#rbGo").addEventListener("click", (e) => busy(e.target, async () => {
  $("#rbOut").innerHTML = `<p class="progress">Unlocking the rules…</p>`;
  const r = await api("unlock",''', "unlock progress")
    # updates: the service worker fetches the new version; reloading switches to it
    js = patch(js, '''  if (state.status.update.developer) throw new Error("This is the developer copy (a git folder). Update it with: git pull");
  if (!confirm("Update Astro Agent now? A window opens, downloads the new version and starts it again. Your rule book, settings, API key and reports are kept.")) return;
  await api("update-run");
  banner("Updating… follow the new window. This page will reload when the new version starts.");
  setTimeout(() => location.reload(), 45000);''', '''  banner("Updating… the app will restart in a moment. Your rule book, settings and API key are kept.");
  const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
  if (reg) { await reg.update(); if (reg.waiting) reg.waiting.postMessage("activate"); }
  setTimeout(() => location.reload(), 2500);''', "update now")
    js = patch(js, '''      banner(state.status.rulebook.locked ? "Welcome! Enter the passphrase you were given in Settings → Rule book to unlock the rules."
        : "Welcome! First load the Prediction ToolKit rule book in Settings.", true);''',
               '''      banner("Welcome! Enter the passphrase you were given in Settings → Rule book to unlock the rules (once only).", true);''', "welcome")
    js = patch(js, '''(async () => {
  try {
    await refresh();''', '''(async () => {
  try {
    await init((m) => { $("#loading p").textContent = m; });
    $("#loading").hidden = true;
    await refresh();
    localApi("update-check").then((u) => { state.status.update = u; renderUpdate(u); }).catch(() => {});''', "start")
    js = patch(js, '''  } catch (e) { banner(e.message, true); }
})();''', '''  } catch (e) { $("#loading").hidden = true; banner(e.message, true); }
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
}''', "end")
    return js


def build_html():
    html = (SRC / "index.html").read_text(encoding="utf-8")
    html = patch(html, '<meta name="astro-token" content="__TOKEN__">\n', '''<meta name="theme-color" content="#1d1140">
<meta name="description" content="KP astrology agent: JPL-accurate charts, rule-book predictions, AI-written reports">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Astro Agent">
''', "head")
    html = html.replace('href="/app.css"', 'href="app.css"')
    html = patch(html, '<script src="/app.js"></script>', '<script type="module" src="app.js"></script>', "script")
    html = patch(html, '<div class="sky" aria-hidden="true"></div>', '''<div class="sky" aria-hidden="true"></div>
<div id="loading" class="loading"><div class="om">ॐ</div><p>Opening Astro Agent…</p></div>''', "loading")
    html = patch(html, '<div id="person" class="person muted">No chart yet</div>', '''<div class="topright"><button id="installBtn" class="install" hidden>⤓ Install app</button><div id="person" class="person muted">No chart yet</div></div>''', "install button")
    html = patch(html, '<div id="update-bar"', '''<div id="iosHint" class="banner" hidden>To install on iPhone: tap the <b>Share</b> button <b>⎋</b>, then <b>Add to Home Screen</b>.</div>
<div id="update-bar"''', "ios hint")
    html = patch(html, '''      <p class="muted">Or load the Prediction ToolKit (.xlsx) directly. The rules are converted and stored inside the agent, so the file is not needed afterwards.</p>
      <label class="drop"><input type="file" id="rbFile" accept=".xlsx" hidden><span>⇪ Choose the ToolKit .xlsx</span></label>''',
                 '''      <p class="muted">The rules come inside the app, locked. After unlocking they stay on this device.</p>''', "rule book card")
    html = patch(html, '''<p class="muted">The AI never decides a prediction. It reads documents and turns the rule results into readable commentary. Your key is saved on this computer only (encrypted with your Windows login on Windows).</p>''',
                 '''<p class="muted">The AI never decides a prediction. It reads documents and turns the rule results into readable commentary. Your key is kept only in this app on this device and is sent only to the provider you choose.</p>''', "key note")
    html = patch(html, '''<p class="muted">The rule engine judges every area of life, then (optionally) your AI writes the commentary from those results only. The report opens as a printable page and can be saved as PDF.</p>''',
                 '''<p class="muted">The rule engine judges every area of life, then (optionally) your AI writes the commentary from those results only. Open the report and use <b>Print / Save as PDF</b> to keep or share it.</p>''', "report note")
    html = patch(html, '''      <a id="rPrint" target="_blank" rel="noopener">Print</a>
      <a id="rPdf">Download PDF</a>''', '''      <a id="rPrint" href="#">Print / Save as PDF</a>
      <a id="rPdf">Download</a>''', "report links")
    html = patch(html, '<footer>Astro Agent runs only on this computer. Astrology offers perspective, not certainty.</footer>',
                 '<footer>Astro Agent runs on this device; only AI requests leave it. Astrology offers perspective, not certainty.</footer>', "footer")
    return html


EXTRA_CSS = """
/* ---- app additions: loading screen, install button, phones ---- */
.loading { position: fixed; inset: 0; z-index: 50; display: flex; flex-direction: column; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at top, #2c1a63 0%, #120a2a 70%); color: #f0cf75; font-family: var(--serif); }
.loading .om { font-size: 64px; animation: pulse 1.6s ease-in-out infinite; } .loading p { color: #e9d9b0; }
@keyframes pulse { 50% { opacity: .45; } }
.topright { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
.install { background: linear-gradient(180deg, #f0cf75, #c99a2e); color: #2b1d0e; border-color: #a8791c; }
@media (max-width: 700px) {
  .top { padding: 12px 12px 4px; } .brand h1 { font-size: 22px; } .brand p { font-size: 10px; letter-spacing: .5px; } .wheel { width: 42px; height: 42px; }
  .person { font-size: 12px; text-align: left; }
  .tabs { padding: 8px 6px 0; overflow-x: auto; flex-wrap: nowrap; -webkit-overflow-scrolling: touch; scrollbar-width: none;
    -webkit-mask-image: linear-gradient(90deg, #000 85%, transparent); mask-image: linear-gradient(90deg, #000 85%, transparent); }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs.end { -webkit-mask-image: none; mask-image: none; }
  .tabs button { padding: 8px 11px; font-size: 13px; white-space: nowrap; flex: 0 0 auto; }
  main { margin: 0 4px; padding: 10px; border-radius: 0 0 12px 12px; }
  .card { padding: 12px; } .grid.two, .chart-grid { grid-template-columns: 1fr !important; }
  .row > * { min-width: 100%; } .row.buttons > * { min-width: 0; }
  table { font-size: 12px; } th, td { padding: 4px; }
  input, select, textarea { font-size: 16px; } /* stops phones zooming into fields */
  .banner, .update-bar { margin: 8px 6px 0; }
}
"""

REPORT_CSS = """
.toolbar { position: sticky; top: 0; z-index: 5; text-align: center; padding: 8px; background: #241547; }
.toolbar button { font: 600 15px "Segoe UI", Arial, sans-serif; padding: 10px 18px; border-radius: 8px; border: 1px solid #c99a2e; background: #f0cf75; color: #2b1d0e; }
@media print { .toolbar { display: none; } }
@media (max-width: 700px) { main { padding: 4mm; } .cover { padding: 20mm 6mm; min-height: auto; } table { font-size: 8pt; } }
"""


def main():
    (DST / "app.js").write_text(build_js(), encoding="utf-8")
    (DST / "index.html").write_text(build_html(), encoding="utf-8")
    (DST / "app.css").write_text((SRC / "app.css").read_text(encoding="utf-8") + EXTRA_CSS, encoding="utf-8")
    (DST / "report.css").write_text((SRC / "report.css").read_text(encoding="utf-8") + REPORT_CSS, encoding="utf-8")
    print("webapp interface rebuilt from astroagent/web")


if __name__ == "__main__":
    main()
