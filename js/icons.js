// Round icons for the home screen, drawn for this app.
const line = (d, extra = "") => `<path d="${d}" fill="none" stroke="#fff6dc" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const dot = (x, y, r, fill = "#fff6dc") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const ring = (x, y, r, w = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff6dc" stroke-width="${w}"/>`;
const word = (t, y = 41, size = 24) => `<text x="32" y="${y}" text-anchor="middle" font-size="${size}" font-weight="700" fill="#fff6dc" font-family="Georgia, serif">${t}</text>`;
const rays = (n, r1, r2) => Array.from({ length: n }, (_, i) => {
  const a = (i * 2 * Math.PI) / n, f = (r) => `${(32 + r * Math.cos(a)).toFixed(1)} ${(32 + r * Math.sin(a)).toFixed(1)}`;
  return line(`M${f(r1)}L${f(r2)}`);
}).join("");

const GLYPHS = {
  details: ["#c2410c", "#f59e0b", ring(32, 24, 8) + line("M18 48c2-10 26-10 28 0")],
  today: ["#b91c1c", "#ef4444", ring(32, 32, 9) + rays(12, 14, 20)],
  tarabalam: ["#1e3a8a", "#6366f1", line("M32 14l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1z")],
  chart: ["#7c2d12", "#d97706", line("M17 17h30v30H17zM17 17l30 30M47 17L17 47M32 17l15 15-15 15-15-15z")],
  predictions: ["#4c1d95", "#8b5cf6", line("M38 15a18 18 0 1 0 11 27a15 15 0 0 1-11-27z") + dot(45, 21, 2.5)],
  cusps: ["#115e59", "#14b8a6", line("M16 31l16-14 16 14M21 29v18h22V29M28 47V36h8v11")],
  ask: ["#1d4ed8", "#38bdf8", word("?", 44, 34)],
  timing: ["#9d174d", "#f472b6", ring(32, 32, 17) + line("M32 21v12l8 6")],
  rectify: ["#374151", "#9ca3af", line("M46 24a16 16 0 1 0 2 12M47 14v11H36") + dot(32, 32, 3)],
  report: ["#854d0e", "#eab308", line("M21 15h16l8 8v26H21zM37 15v9h8M26 31h13M26 38h13")],
  parashara: ["#9a3412", "#fb923c", line("M16 16h32v32H16zM27 16v32M37 16v32M16 27h32M16 37h32", 'opacity=".95"')],
  ashtaka: ["#065f46", "#34d399", ring(32, 32, 18, 2) + rays(8, 8, 18) + dot(32, 32, 5)],
  yogas: ["#a21caf", "#e879f9", line("M32 18c8 8 8 20 0 28c-8-8-8-20 0-28zM32 46c-12 0-17-8-17-16c10 0 15 6 17 16zm0 0c12 0 17-8 17-16c-10 0-15 6-17 16z")],
  jaimini: ["#0e7490", "#22d3ee", line("M32 14l18 32H14zM32 52L14 22h36z")],
  bnn: ["#92400e", "#fbbf24", ring(22, 38, 8) + ring(42, 38, 8) + ring(32, 22, 8)],
  nadi: ["#312e81", "#a5b4fc", line("M16 44l10-20 12 12 10-18") + dot(16, 44, 4) + dot(26, 24, 4) + dot(38, 36, 4) + dot(48, 18, 4)],
  numerology: ["#166534", "#84cc16", word("1·9", 40, 22)],
  horary: ["#6b21a8", "#c084fc", line("M22 15h20M22 49h20M24 15c0 12 16 12 16 17s-16 5-16 17M40 15c0 12-16 12-16 17s16 5 16 17")],
  matching: ["#be123c", "#fb7185", ring(25, 34, 12) + ring(39, 34, 12) + line("M32 14l3 4-3 4-3-4z")],
  palm: ["#b45309", "#fcd34d", line("M22 34V21a3 3 0 0 1 6 0v10-14a3 3 0 0 1 6 0v14-11a3 3 0 0 1 6 0v13-7a3 3 0 0 1 6 0v12c0 10-6 14-13 14-8 0-10-5-18-16a3 3 0 0 1 5-3z")],
  face: ["#0f766e", "#5eead4", line("M32 13c11 0 16 8 16 18c0 12-9 21-16 21s-16-9-16-21c0-10 5-18 16-18zM26 40c4 3 8 3 12 0M32 29v6") + dot(25, 28, 2.5) + dot(39, 28, 2.5)],
  settings: ["#1f2937", "#6b7280", ring(32, 32, 7) + ring(32, 32, 14, 2) + rays(8, 15, 20)],
};

export function icon(name) {
  const [c1, c2, art] = GLYPHS[name] || GLYPHS.chart;
  return `<svg class="ico" viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="g-${name}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></radialGradient></defs><circle cx="32" cy="32" r="30" fill="url(#g-${name})" stroke="#c99a2e" stroke-width="2"/>${art}</svg>`;
}

export const GROUPS = [
  ["Your chart", [["details", "Birth Details"], ["chart", "KP Kundali"], ["predictions", "Predictions"], ["cusps", "Cusp Reading"],
    ["ask", "Ask the Agent"], ["timing", "Event Timing"], ["report", "Life Report"], ["rectify", "Birth Time"]]],
  ["Vedic systems", [["parashara", "Parashara Kundali"], ["ashtaka", "Ashtaka Varga"], ["yogas", "Yogas"], ["jaimini", "Jaimini"],
    ["bnn", "Bhrigu Nandi Nadi"], ["nadi", "Nakshatra Nadi"], ["numerology", "Numerology"], ["matching", "Marriage Matching"]]],
  ["Daily and camera", [["today", "Panchangam"], ["tarabalam", "Tara Balam"], ["horary", "Prashna (Horary)"], ["palm", "Palm Reading"],
    ["face", "Face Reading"], ["settings", "Settings"]]],
];
