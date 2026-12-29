/* Shipsong picture page. Draws the saved report from ./data.json and changes nothing anywhere.
   Untrusted data.json is scrubbed first (hex colours only; text escaped before markup).
   Each bouncing shape is one kind of change for this repo: new, fixed, nicer, or upkeep. */
import { esc, sanitizeView, safePaint, FALLBACK_COLOR, FALLBACK_INK } from "./safe.js";

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const calm = matchMedia("(prefers-reduced-motion:reduce)");
const sum = a => a.reduce((x, y) => x + y, 0), fmt = n => n.toLocaleString("en-US"), pl = (n, w, ws) => `${fmt(n)} ${n === 1 ? w : ws || w + "s"}`;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const KIND = { n: "New", f: "Fixed", b: "Nicer", u: "Upkeep" }, KI = { n: 0, f: 1, b: 2, u: 3 };
const at12 = d => new Date(d + "T12:00:00Z");
const nice = (d, o = { month: "long", day: "numeric" }) => at12(d).toLocaleDateString("en-US", { timeZone: "UTC", ...o });
const monName = (m, o = { month: "long" }) => nice(m + "-01", o);

function boot(title, say) {
  const g = $("#boot"); g.hidden = false;
  g.innerHTML = `<h1>${esc(title)}</h1><p>${esc(say)}</p>`;
}
const offline = () => boot("No connection", "The picture couldn't be reached. Check your connection and reload.");

let D = null;
function accept(raw) {
  const j = sanitizeView(raw);
  if (!j || !Array.isArray(j.shapes) || !Array.isArray(j.rows)) {
    boot("Nothing yet", "There is no picture data yet.");
    return false;
  }
  D = j; $("#boot").hidden = true; start();
  return true;
}
async function load() {
  let j;
  try {
    if (typeof globalThis.shipsongLoadData === "function") {
      j = await globalThis.shipsongLoadData({ boot, offline });
      if (j == null) return;
    } else {
      let r;
      try { r = await fetch("./data.json", { cache: "no-store" }); j = await r.json().catch(() => ({})); }
      catch { return offline(); }
      if (!r.ok) return boot("Something broke", "The saved picture couldn't be read.");
    }
  } catch { return offline(); }
  accept(j);
}

let started = false, api = null;
function start() { if (api) api.stop(); api = app(); if (!started) { started = true; addEventListener("resize", () => api.resize()); addEventListener("keydown", e => api.key(e)); addEventListener("pointermove", e => api.look(e), { passive: true }); document.fonts?.ready.then(() => api.refit()); } }
/* Used by /view after the paste form loads a picture. */
globalThis.shipsongPaint = data => { accept(data); };

function app() {
const SHAPES = D.shapes, N = SHAPES.length, NOW = D.today, CUR = D.months[0], PREV = D.months[1] || null;
const dim = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(), last = m => m === CUR ? +NOW.slice(8) : dim(m);
const daysSince = d => Math.max(0, Math.round((at12(NOW) - at12(d)) / 864e5));
/* rows: [kindIndex, day, kind, seconds from opened to live, taken back, number, words, where the words came from] */
const cells = {}, lines = {}, waits = {}, backs = Array(N).fill(0), lastSeen = Array(N).fill(null);
for (const r of D.rows) {
  const [a, day, k, w, rev] = r, m = day.slice(0, 7), d = +day.slice(8);
  ((cells[m] ??= {})[d] ??= {})[a] = (cells[m][d][a] || 0) + 1;
  ((lines[m] ??= {})[a] ??= []).push(r);
  if (k !== "u") { if (!lastSeen[a] || day > lastSeen[a]) lastSeen[a] = day; if (m === CUR) (waits[a] ??= []).push(w); }
  if (rev && m === CUR) backs[a]++;
}
const cell = (m, d, a) => cells[m]?.[d]?.[a] || 0;
const T = {};
for (const m of D.months) {
  T[m] = SHAPES.map((_, a) => {
    let s = 0;
    for (let d = 1; d <= last(m); d++) s += cell(m, d, a);
    return { s };
  });
  T[m].s = sum(T[m].map((x, a) => a === 3 ? 0 : x.s));
  T[m].u = T[m][3]?.s || 0;
}
const YES = (D.open || []).filter(o => o.k === "yes").map((o, i) => ({ ...o, i }));
const RANK = { ready: 0, unread: 1, todo: 2, first: 3 };
YES.sort((a, b) => RANK[a.st] - RANK[b.st] || !!b.by - !!a.by || (a.by || "").localeCompare(b.by || "") || (b.undo === "hard") - (a.undo === "hard") || a.since.localeCompare(b.since));
const onYou = YES.filter(o => o.st !== "first"), ready = YES.filter(o => o.st === "ready"), unread = YES.filter(o => o.st === "unread");
const sleeps = a => !lastSeen[a] || daysSince(lastSeen[a]) >= 7;
const act = [...SHAPES.keys()].filter(a => T[CUR][a].s > 0).sort((a, b) => T[CUR][b].s - T[CUR][a].s);
const NAME = a => esc(SHAPES[a].name);
const SRC = { p: "In the builder's plain words", t: "The builder's title", w: "From the builder's notes", s: "Builder's shorthand, no plain line yet" };
const repoLink = n => D.repo && n ? `https://github.com/${D.repo.split("/").map(encodeURIComponent).join("/")}/pull/${Number(n)}` : null;
const ghLink = (n, words, cls = "") => { const u = repoLink(n); return u ? `<a ${cls} href="${u}" target="_blank" rel="noopener noreferrer">${words}</a>` : ""; };

/* ---- shapes: one outline per kind ---- */
const S = [["q", 5], ["w", 8, .09], ["p", 5], ["w", 6, .13]];
const shape = i => { const [k, n, a] = S[i % S.length]; let p = ""; for (let j = 0; j < 72; j++) { const t = j / 72 * Math.PI * 2 - Math.PI / 2; let r;
  if (k === "w") r = 48 * (1 + a * Math.cos(n * (t + Math.PI / 2))) / (1 + a * .35);
  else if (k === "q") r = 45 / Math.pow(Math.pow(Math.abs(Math.cos(t)), n) + Math.pow(Math.abs(Math.sin(t)), n), 1 / n);
  else { const s = 2 * Math.PI / n, u = ((t + Math.PI / 2) % s + s) % s - s / 2, h = Math.cos(s / 2) / Math.cos(u); r = 52 * (.45 + .55 * h); }
  p += (j ? "L" : "M") + (r * Math.cos(t)).toFixed(1) + " " + (r * Math.sin(t)).toFixed(1); } return p + "Z"; };
const PATH = S.map((_, i) => shape(i));
const fill = a => safePaint(SHAPES[a].color, FALLBACK_COLOR), INK = a => safePaint(SHAPES[a].ink, FALLBACK_INK), WHAT = a => esc(SHAPES[a].what);
const legend = () => SHAPES.map((s, a) => `<span><i class="dot" style="background:${fill(a)}"></i>${esc(s.name)}</span>`).join("");
const crit = (a, o = {}) => { const nap = o.nap ?? sleeps(a), up = o.need ?? false, ink = INK(a);
  const rows = [SHAPES[a].name];
  const fs = Math.min(17, 112 / Math.max(...rows.map(r => r.length)));
  const paint = safePaint(o.f || fill(a)), strokeInk = o.f ? "#2b0716" : ink;
  return `<svg class="crit" viewBox="-60 -60 120 120" aria-hidden="true">${up ? `<g class="arm"><path d="M34 4Q58 -8 52 -40" fill="none" stroke="var(--line)" stroke-width="13" stroke-linecap="round"/><path d="M34 4Q58 -8 52 -40" fill="none" stroke="${paint}" stroke-width="7" stroke-linecap="round"/><circle cx="52" cy="-44" r="9.5" fill="#fff" stroke="var(--line)" stroke-width="3"/></g>` : ""}<path class="body" d="${PATH[a]}" fill="${paint}"/>${nap ? `<path d="M-24 -9q9 8 18 0M6 -9q9 8 18 0" fill="none" stroke="${strokeInk}" stroke-width="4" stroke-linecap="round"/><text class="zz" x="34" y="-34">z</text>` : `<g class="lid" style="animation-delay:-${(a * 1.37 % 5).toFixed(2)}s"><circle class="eye" cx="-14" cy="-12" r="12"/><circle class="eye" cx="14" cy="-12" r="12"/><g class="look"><circle class="pup" cx="-13" cy="-10" r="5.5"/><circle class="pup" cx="15" cy="-10" r="5.5"/></g></g>`}${backs[a] && o.band !== false ? '<g class="band" transform="rotate(-28 24 -34)"><rect x="8" y="-40" width="32" height="11" rx="5" fill="#FFE2C4" stroke="#2B0716" stroke-width="2.4"/><path d="M21 -37v5M27 -37v5" stroke="#2B0716" stroke-width="2"/></g>' : ""}${o.name ? rows.map((r, k) => `<text class="nm" y="${22 + k * fs * 1.05}" font-size="${fs.toFixed(1)}" fill="${ink}">${esc(r)}</text>`).join("") : ""}</svg>`; };
const mini = (a, s) => `<svg viewBox="-56 -56 112 112" style="--s:${s}px" aria-hidden="true"><path d="${PATH[a]}" fill="${fill(a)}"/></svg>`;

const roll = (el, n) => { const t = fmt(n); if (el.dataset.f !== t.replace(/\d/g, "0")) { el.dataset.f = t.replace(/\d/g, "0"); el.innerHTML = `<span class="roll" aria-hidden="true">${[...t].map(c => /\d/.test(c) ? `<span><i>${[..."0123456789"].map(x => `<b>${x}</b>`).join("")}</i></span>` : `<span>${c}</span>`).join("")}</span>`; el.offsetWidth; }
  const ds = [...t].filter(c => /\d/.test(c)); el.querySelectorAll("i").forEach((x, j) => x.style.transform = `translateY(-${(ds[j] * 1.14).toFixed(2)}em)`); el.setAttribute("role", "img"); el.setAttribute("aria-label", t); };

/* ---- the pile ---- */
const stage = $("#stage"); let B = [], W = 0, H = 0, raf = 0, still = 0, born = 0, ts = 0, drag = null, rs = 1, floorR = 15, dead = false, inPile = [];
const target = v => v ? Math.max(floorR, rs * Math.sqrt(v)) : 0;
function size() { W = stage.clientWidth; H = stage.clientHeight; const hd = $(".head").offsetHeight, wide = W > 900, room = Math.max(170, H - hd * (wide ? .62 : .96));
  inPile = act.length ? act.slice() : [...SHAPES.keys()];
  floorR = wide ? 28 : 22; const v = inPile.map(a => Math.max(1, T[CUR][a].s)), room2 = (wide ? .5 : .62) * W * room;
  rs = Math.sqrt(room2 / (Math.PI * Math.max(1, sum(v)))); for (let k = 0; k < 6; k++) { const big = v.filter(x => rs * Math.sqrt(x) > floorR), small = (v.length - big.length) * Math.PI * floorR * floorR; rs = Math.sqrt(Math.max(room2 * .3, room2 - small) / (Math.PI * Math.max(1, sum(big)))); }
  rs = Math.min(rs, Math.min(W * .22, room * .42) / Math.sqrt(Math.max(1, ...v))); }
function build() { stage.innerHTML = ""; size();
  B = inPile.map((i, k) => { const R = target(Math.max(1, T[CUR][i].s)), e = document.createElement("button"); e.className = "c"; e.style.width = e.style.height = R * 2.2 + "px"; e.innerHTML = crit(i, { name: R > 34 });
    e.setAttribute("aria-label", `${SHAPES[i].name.replace(/["<>]/g, "")}. ${pl(T[CUR][i].s, "change")} in ${monName(CUR)}${sleeps(i) ? ", quiet for a week" : ""}`);
    stage.append(e); const b = { i, e, R, r: R, tr: R, x: W > 900 ? W * .5 + Math.random() * (W * .5 - R) : R + Math.random() * Math.max(1, W - 2 * R), y: -R - k * 30, vx: W > 900 ? -W * .6 * Math.random() : (Math.random() - .5) * 80, vy: 0, a: 0, w: 0, q: 0, qv: 0, on: true };
    e.onclick = ev => { if (b.moved) { b.moved = 0; return; } openKind(i, ev); }; e.onpointerenter = e.onfocus = () => tag(b); e.onpointerleave = e.onblur = () => { if (!film) $("#tag").hidden = true; }; grab(b); return b; }); }
function tag(b) { const t = $("#tag"); if (!b.on || b.r > 48 || drag || film) return; t.classList.remove("talk"); t.textContent = SHAPES[b.i].name; t.hidden = false; const w = t.offsetWidth / 2 + 8; t.style.left = Math.max(w, Math.min(W - w, b.x)) + "px"; t.style.top = b.y - b.r - 4 + "px"; }
function grab(b) { const e = b.e; e.onpointerdown = v => { if (v.button) return; e.setPointerCapture(v.pointerId); b.moved = 0; drag = { b, x: v.clientX, y: v.clientY, px: v.clientX, py: v.clientY, t: performance.now() }; };
  e.onpointermove = v => { if (!drag || drag.b !== b) return; if (!b.moved && Math.hypot(v.clientX - drag.x, v.clientY - drag.y) < 7) return; b.moved = 1; $("#tag").hidden = true; const n = performance.now(), dt = Math.max(8, n - drag.t) / 1000, r = stage.getBoundingClientRect(); b.vx = (v.clientX - drag.px) / dt * .6; b.vy = (v.clientY - drag.py) / dt * .6; b.x = v.clientX - r.left; b.y = v.clientY - r.top; drag.px = v.clientX; drag.py = v.clientY; drag.t = n; wake(); };
  e.onpointerup = e.onpointercancel = () => { if (drag) { drag = null; wake(); } }; }
const talking = b => film && b === talk && !$("#tag").hidden;
function step(dt) { for (const b of B) { if (!b.on) continue; b.r += (b.tr - b.r) * Math.min(1, dt * 7); if (drag?.b === b && b.moved) continue; if (talking(b)) { const hd = $(".head").offsetHeight + $("#tag").offsetHeight + b.r + 24, ty = Math.max(hd, Math.min(H - b.r - 4, ...B.filter(o => o !== b && o.on && o.y > o.r && o.vy < 300 && Math.abs(o.x - b.x) < o.r + b.r).map(o => o.y - o.r - b.r - 6))); b.y += (ty - b.y) * Math.min(1, dt * 9); b.vx = b.vy = 0; continue; } b.vy += 2300 * dt; b.vx *= .998; b.x += b.vx * dt; b.y += b.vy * dt; }
  for (let k = 0; k < 5; k++) { for (let m = 0; m < B.length; m++) { const p = B[m]; if (!p.on || talking(p)) continue; for (let n = m + 1; n < B.length; n++) { const q = B[n]; if (!q.on || talking(q)) continue; const dx = q.x - p.x, dy = q.y - p.y, R = p.r + q.r, d2 = dx * dx + dy * dy; if (d2 >= R * R || !d2) continue; const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, mp = p.r * p.r, mq = q.r * q.r, t = mp + mq, o = (R - d) * .8; const fp = drag?.b === p && p.moved, fq = drag?.b === q && q.moved, sp = fp ? 0 : fq ? 1 : mq / t, sq = fq ? 0 : fp ? 1 : mp / t; p.x -= nx * o * sp; p.y -= ny * o * sp; q.x += nx * o * sq; q.y += ny * o * sq;
    const rv = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny; if (rv < 0) { const j = -(rv < -160 ? 1.25 : 1) * rv; p.vx -= nx * j * sp; p.vy -= ny * j * sp; q.vx += nx * j * sq; q.vy += ny * j * sq; if (rv < -260 && !k) { p.qv += 2; q.qv += 2; } }
    const tv = (q.vx - p.vx) * -ny + (q.vy - p.vy) * nx; p.vx += -ny * tv * .04 * sp; p.vy += nx * tv * .04 * sp; q.vx -= -ny * tv * .04 * sq; q.vy -= nx * tv * .04 * sq; p.w += tv * .0009; q.w += tv * .0009; } }
   for (const b of B) { if (!b.on) continue; if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * .3; } const wr = W - b.r; if (b.x > wr) { b.x = wr; b.vx = -Math.abs(b.vx) * .3; } if (b.y > H - b.r - 4) { b.y = H - b.r - 4; if (b.vy > 260 && !k) b.qv += Math.min(6, b.vy / 260); b.vy = b.vy > 160 ? -b.vy * .22 : 0; b.vx *= .97; b.w += b.vx * .0004; } } }
  let v = 0; for (const b of B) { if (!b.on) continue; b.w += -b.a * 26 * dt; b.w *= .93; b.a += b.w * dt * 6; b.a = Math.max(-.34, Math.min(.34, b.a)); b.qv += -b.q * 380 * dt - b.qv * 13 * dt; b.q += b.qv * dt; v = Math.max(v, Math.hypot(b.x - (b.lx ?? 0), b.y - (b.ly ?? 0)) / dt, Math.abs(b.tr - b.r) * 30, Math.abs(b.w) * 60); b.lx = b.x; b.ly = b.y; } return v; }
const draw = () => { for (const b of B) { const s = b.on ? b.r / b.R : 0, q = Math.max(-.16, Math.min(.16, b.q)); b.e.style.transform = `translate(${(b.x - b.R * 1.1).toFixed(1)}px,${(b.y - b.R * 1.1).toFixed(1)}px) rotate(${b.a.toFixed(3)}rad) scale(${(s * (1 + q)).toFixed(3)},${(s * (1 - q)).toFixed(3)})`; b.e.style.visibility = b.on ? "" : "hidden"; } if (film && talk && !$("#tag").hidden) { const t = $("#tag"), w = t.offsetWidth / 2 + 8, x = Math.max(w, Math.min(W - w, talk.x)); t.style.left = x + "px"; t.style.top = talk.y - talk.r - 14 + "px"; t.style.setProperty("--x", talk.x - x + "px"); } };
function tick(t) { if (dead) return; const dt = Math.min(.032, (t - ts) / 1000 || .016); ts = t; step(dt / 2); const v = step(dt / 2); draw(); still = v < 8 ? still + 1 : 0; if ((still > 30 || t - born > 9000) && !film && !drag) { raf = 0; return; } raf = requestAnimationFrame(tick); }
function wake() { born = performance.now(); still = 0; if (calm.matches) { for (let k = 0; k < 500; k++) step(.014); draw(); return; } if (!raf) { ts = born; raf = requestAnimationFrame(tick); } }
const shake = () => { for (const b of B) { b.vy = -(.5 + Math.random() * .5) * Math.sqrt(4600 * Math.max(120, H * .3)); b.vx = (Math.random() - .5) * 1100; b.w += (Math.random() - .5) * 3; } wake(); };

/* ---- the month as a film ---- */
let film = null, talk = null;
const NM = monName(CUR), perDay = m => Array.from({ length: last(m) }, (_, k) => sum(Object.entries(cells[m]?.[k + 1] || {}).filter(([a]) => +a !== 3).map(([, n]) => n)));
const DAYS = perDay(CUR), PEAK = DAYS.length ? DAYS.indexOf(Math.max(...DAYS)) + 1 : 1;
const STORY = (() => { const out = {}, used = new Set(); let gap = 0; for (let d = 1; d <= last(CUR); d++) { gap++; if (gap < 3 || Object.keys(out).length >= 6) continue;
  const c = D.rows.filter(r => r[1] === `${CUR}-${String(d).padStart(2, "0")}` && r[2] === "n" && (r[7] === "p" || r[7] === "t") && r[6].length >= 24 && r[6].length <= 84 && !used.has(r[0])).sort((x, y) => (y[7] === "p") - (x[7] === "p") || T[CUR][y[0]].s - T[CUR][x[0]].s || x[6].length - y[6].length)[0];
  if (c) { out[d] = c; used.add(c[0]); gap = 0; } } return out; })();
const rest = () => {
  roll($("#num"), T[CUR].s);
  if (!D.rows.length) {
    $("#say").textContent = `Nothing shipped yet for ${esc(D.repo)}. Merged changes from the last 90 days will show up here.`;
    return;
  }
  const d = PREV ? T[CUR].s - T[PREV].s : 0;
  $("#say").textContent = `changes people would notice, shipped in ${NM} so far for ${esc(D.repo)}.` + (!PREV ? "" : d > 0 ? ` That is already ${fmt(d)} more than in all of ${monName(PREV)}.` : ` All of ${monName(PREV)} had ${fmt(T[PREV].s)}.`);
};
function stopFilm(end) { if (!film) return; film.all.forEach(clearTimeout); film = null; $("#tag").hidden = true; $("#tag").classList.remove("talk"); $("#play").textContent = `Watch ${NM}`; for (const b of B) { b.on = true; b.tr = b.R; b.e.style.zIndex = ""; b.e.classList.remove("noarm"); b.e.innerHTML = crit(b.i, { name: b.R > 34 }); b.look = null; } rest(); wake(); end?.(); }
function play(end) { if (film) { stopFilm(); return; } $("#play").textContent = "Skip to the end"; const story = STORY, cum = {}; let d = 0, tot = 0; for (const b of B) { b.on = false; b.r = 0; b.e.innerHTML = crit(b.i, { name: b.R > 34, nap: false }); } draw(); roll($("#num"), 0); film = { all: [] }; const later = (f, ms) => film.all.push(setTimeout(() => film && f(), ms));
  const drop = (b, c) => { cum[b.i] = (cum[b.i] || 0) + c; if (!b.on) { b.on = true; b.r = 8; b.x = W > 900 ? W * .5 + (Math.random() - .5) * W * .5 : 30 + Math.random() * (W - 60); b.y = -20; b.vy = 200; b.vx = 0; } b.tr = target(Math.max(1, cum[b.i])); if (b.y > 0) b.vy -= 140 + Math.min(520, c * 42); wake(); };
  const next = () => { d++; $("#tag").hidden = true; if (d > last(CUR)) { later(() => stopFilm(end), 900); return; }
    const line = story[d], hold = line ? (calm.matches ? 1100 : 2500) : calm.matches ? 900 : 400, go = B.filter(b => cell(CUR, d, b.i) > 0);
    go.forEach((b, k) => later(() => drop(b, cell(CUR, d, b.i)), line && !calm.matches ? k / go.length * (hold - 500) : 0));
    const iso = `${CUR}-${String(d).padStart(2, "0")}`;
    tot += DAYS[d - 1] || 0; roll($("#num"), tot); const best = [...go].sort((x, y) => cell(CUR, d, y.i) - cell(CUR, d, x.i))[0];
    $("#say").textContent = `${DOW[at12(iso).getUTCDay()]}, ${nice(iso)}. ` + (d === PEAK ? `The biggest day: ${DAYS[d - 1]} changes.` : line ? `${SHAPES[line[0]].name} has news.` : best ? `${SHAPES[best.i].name} shipped the most.` : "A quiet day.");
    if (line) { const b = B.find(x => x.i === line[0]); if (b) later(() => { talk && (talk.e.style.zIndex = ""); talk = b; b.e.style.zIndex = 5; $("#tag").textContent = line[6]; $("#tag").classList.add("talk"); $("#tag").hidden = false; wake(); }, b.on ? 80 : 500); } later(next, hold); }; next(); }

/* ---- days ---- */
let mon = CUR, pick = last(CUR), zoom = "m";
const UNIT = Math.max(1, Math.ceil(Math.max(1, ...D.months.flatMap(perDay)) / 46));
const beans = l => { const t = sum(l.map(x => x.n)), n = Math.max(l.length ? 1 : 0, Math.round(t / UNIT)), q = l.map(x => ({ a: x.a, k: Math.floor(x.n / UNIT), f: x.n / UNIT % 1 })); let left = n - sum(q.map(x => x.k)); [...q].sort((x, y) => y.f - x.f).forEach(x => { if (left > 0) { x.k++; left--; } }); return q.flatMap(x => Array(x.k).fill(x.a)); };
const dayList = (m, d) => Object.entries(cells[m]?.[d] || {}).map(([a, n]) => ({ a: +a, n })).filter(x => x.n).sort((x, y) => y.n - x.n);
const RS = { p: 0, t: 1, w: 2, s: 3 }, bestLine = (m, a, d) => (lines[m]?.[a] || []).filter(r => +r[1].slice(8) === d && r[6]).sort((x, y) => RS[x[7]] - RS[y[7]] || KI[x[2]] - KI[y[2]])[0];
function pane() { const l = dayList(mon, pick), s = sum(l.map(x => x.n)), iso = `${mon}-${String(pick).padStart(2, "0")}`;
  return `<h2>${nice(iso)}</h2><p>${s ? pl(s, "change") : "Nothing shipped"}. </p>` + l.map(({ a, n }) => { const t = bestLine(mon, a, pick); return `<button class="row" data-kind="${a}" data-day="${pick}">${crit(a, { need: false, nap: false, band: false })}<span><b>${NAME(a)}</b>${t ? `<small>${esc(t[6])}</small>` : ""}</span><em>${n}</em></button>`; }).join(""); }
function days(anim) { const v = $("#days");
  if (zoom === "y") { const ms = Object.keys(D.year).sort(), mx = Math.max(1, ...ms.flatMap(m => Object.values(D.year[m]).map(x => x[0]))), k = (innerWidth < 700 ? 13 : 34) / Math.sqrt(mx);
    v.innerHTML = `<div class="bar"><h1>By month</h1><p>Every dot is a day. A bigger dot shipped more, and its colour is the kind that shipped the most that day.</p><button class="btn" data-zoom="m">Back to the month</button></div><div class="key lg">${legend()}</div><div>` + ms.map(m => { const ok = D.months.includes(m), ds = D.year[m], t = sum(Object.values(ds).map(x => x[0])); return `<button class="yr" ${ok ? `data-mon="${m}"` : 'aria-disabled="true"'} aria-label="${monName(m, { month: "long", year: "numeric" })}, ${pl(t, "change")}"><b>${monName(m, { month: "short" })}</b><span>${Array.from({ length: 31 }, (_, j) => { const x = ds[j + 1]; if (!x) return "<u></u>"; const z = Math.max(3, k * Math.sqrt(x[0])).toFixed(1); return `<i style="width:${z}px;height:${z}px;background:${fill(x[1])}"></i>`; }).join("")}</span><em>${fmt(t)}</em></button>`; }).join("") + `</div><p class="note">The file goes back to ${nice(D.from, { month: "long", day: "numeric", year: "numeric" })}. Day by day details are kept for about three months.</p>`; return; }
  const first = at12(mon + "-01").getUTCDay(), u = innerWidth < 700 ? 10.5 : innerWidth < 1000 ? 14 : 15.5, i = D.months.indexOf(mon); let g = "<span></span>".repeat(first);
  for (let d = 1; d <= last(mon); d++) { const l = dayList(mon, d), s = sum(l.map(x => x.n)), today = mon === CUR && d === last(CUR); g += `<button class="day${today ? " today" : ""}" data-d="${d}" aria-pressed="${d === pick}" aria-label="${nice(`${mon}-${String(d).padStart(2, "0")}`)}, ${pl(s, "change")}"><small>${s || ""}</small><span class="stack">${beans(l).map(a => mini(a, u)).join("")}</span><b>${d}</b></button>`; }
  const btn = m => m ? `<button class="btn" data-mon="${m}">${monName(m)}</button>` : "";
  v.innerHTML = `<div class="bar"><h1>${monName(mon)}</h1><p>One small shape is ${UNIT === 1 ? "one change" : `about ${UNIT} changes`}, in the shape of its kind. Taller means busier.</p>${btn(D.months[i + 1])}${btn(D.months[i - 1])}<button class="btn" data-zoom="y">By month</button></div><div class="key lg">${legend()}</div><div class="split"><div><div class="wk">${DOW.map(d => `<span class="wd">${d}</span>`).join("")}</div><div class="wk">${g}</div></div><div class="pane side" id="pane" aria-live="polite">${pane()}</div></div>`;
  if (anim && !calm.matches && v.animate) $$(".stack").forEach((s, k) => s.animate([{ transform: `translateY(-${innerHeight * .7}px) scaleY(1.1)`, easing: "cubic-bezier(.5,0,.9,.6)" }, { transform: "scaleY(.8)", offset: .62, easing: "ease-out" }, { transform: "scaleY(1.08)", offset: .8, easing: "ease-in" }, { transform: "none" }], { duration: 640, delay: k * 40, fill: "backwards" })); }
$("#days").onclick = e => { const t = e.target.closest("button"); if (!t) return; if (t.dataset.zoom) { zoom = t.dataset.zoom; days(zoom === "m"); } else if (t.dataset.mon) { mon = t.dataset.mon; zoom = "m"; pick = last(mon); days(1); } else if (t.dataset.d) { pick = +t.dataset.d; $$(".day").forEach(x => x.setAttribute("aria-pressed", x === t)); $("#pane").innerHTML = pane(); if (innerWidth < 1000) $("#pane").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "nearest" }); } else if (t.dataset.kind) openKind(+t.dataset.kind, e, +t.dataset.day, mon); };

/* ---- one kind ---- */
let back = "pile";
const SHOWN = 12;
function openKind(i, ev, day, M = CUR) { const L = last(M); if (view !== "kind") back = view; const v = $("#kind"), t = T[M][i], all = lines[M]?.[i] || [], li = all.filter(r => r[2] !== "u" || i === 3), up = all.filter(r => r[2] === "u");
  const w = [...(waits[i] || [])].sort((a, b) => a - b), md = w.length ? w[w.length >> 1] / 3600 : null, wait = md == null ? "n/a" : md < 1 ? Math.max(1, Math.round(md * 60)) + " min" : md < 48 ? Math.round(md) + " h" : Math.round(md / 24) + " days";
  v.style.setProperty("--c", fill(i)); v.style.setProperty("--t", INK(i));
  const item = r => `<div class="li"><b>${nice(r[1], { month: "short", day: "numeric" })}</b><div>${r[6] ? esc(r[6]) : `${KIND[r[2]]} thing. Words are hidden.`}<span>${KIND[r[2]]}${r[4] ? ", taken back" : ""} <small>${r[7] ? SRC[r[7]] : ""}${repoLink(r[5]) ? " · " + ghLink(r[5], "Open on GitHub") : ""}</small></span></div></div>`;
  const list = i === 3 ? up : li;
  const mx = Math.max(1, ...Array.from({ length: L }, (_, x) => cell(M, x + 1, i)));
  v.innerHTML = `<div class="flood"><div class="in top2"><button class="btn" id="bk" style="color:var(--ink)">Back</button><div class="hero"><div id="hc">${crit(i, { f: "var(--card)" })}</div><div><h1>${NAME(i)}</h1><p style="font-weight:600;margin-bottom:12px">${WHAT(i)}</p></div></div><div class="bub" id="bub" aria-live="polite"></div><div class="track" style="grid-template-columns:repeat(${L},minmax(0,1fr))" aria-hidden="true">${Array.from({ length: L }, (_, k) => `<i data-k="${k + 1}" style="height:${cell(M, k + 1, i) / mx * 100}%"></i>`).join("")}</div><input type="range" id="sl" min="1" max="${L}" value="${day || (list[0] ? +list[0][1].slice(8) : L)}" aria-label="Day in ${monName(M)}"></div></div>
  <div class="in"><div class="two"><div class="facts"><div><b>${fmt(t.s)}</b><span>${t.s === 1 ? "change" : "changes"} of this kind in ${monName(M)}</span></div>${M === CUR && i !== 3 ? `<div><b>${wait}</b><span>usual time from opened to live</span></div><div><b>${backs[i]}</b><span>taken back</span></div>` : `<div><b>${fmt(t.s)}</b><span>in ${monName(M)}</span></div>`}</div>
  <div><h2 style="font-size:28px;margin-bottom:10px">What changed</h2>${list.length ? list.slice(0, SHOWN).map(item).join("") : `<p>Nothing of this kind in ${monName(M)}.</p>`}${list.length > SHOWN ? `<details class="rest"><summary>${pl(list.length - SHOWN, "more change")}</summary>${list.slice(SHOWN).map(item).join("")}</details>` : ""}</div></div></div>`;
  const say = () => { const d = +$("#sl").value, n = cell(M, d, i), b = bestLine(M, i, d), iso = `${M}-${String(d).padStart(2, "0")}`; $("#bub").innerHTML = `<small>${DOW[at12(iso).getUTCDay()]}, ${nice(iso)}</small>${b ? esc(b[6]) + (/[.!?…]$/.test(b[6]) ? "" : ".") : n ? `${n} ${SHAPES[i].name.toLowerCase()} ${n === 1 ? "change" : "changes"}.` : "Nothing to report. I had a nap."}`; $("#sl").setAttribute("aria-valuetext", `${nice(iso)}, ${pl(n, "change")}`); v.querySelectorAll(".track i").forEach(x => x.classList.toggle("on", +x.dataset.k === d)); $("#hc").innerHTML = crit(i, { f: "var(--card)", nap: !n }); const h = v.querySelector(".hero"); if (n) { h.classList.add("hop"); setTimeout(() => h.classList.remove("hop"), 170); } };
  $("#sl").oninput = say; $("#bk").onclick = () => go(back);
  go("kind"); say(); v.scrollTop = 0; if (ev?.clientX && !calm.matches && v.animate) { const r = $("main").getBoundingClientRect(); v.animate([{ clipPath: `circle(0px at ${ev.clientX - r.left}px ${ev.clientY - r.top}px)` }, { clipPath: `circle(${Math.hypot(r.width, r.height)}px at ${ev.clientX - r.left}px ${ev.clientY - r.top}px)` }], { duration: 480, easing: "cubic-bezier(.4,0,.2,1)" }); } $("#bk").focus({ preventScroll: true }); }

/* ---- open changes ---- */
let front = null, tab = ["ready", "unread", "todo", "first"].find(s => YES.some(o => o.st === s)) || "ready";
const TAB = { ready: ["Ready", "Nothing is in the way. A yes is the last step."], unread: ["Tests not checked", "The tests on these haven't all finished and passed, or GitHub didn't share the results, so none of them is called ready."], todo: ["Set up first", "Each one needs a setting or an account before a yes helps."], first: ["Not yet", "Something else has to happen before these need a yes."] };
const HID = { delete: "Remove something", data: "Change how records are kept", money: "Change something about money", kids: "Change something children see", signin: "Change how people sign in", legal: "Change our legal wording", public: "Say something in public", secret: "Switch on something that needs a private key", rules: "Change our own rules", plan: "Agree a written plan", asked: "Ship a change" };
const what = o => o.line ? esc(o.line) : HID[o.why?.[0]] || "Ship a change";
const ul = l => l.length === 1 ? esc(l[0]) : `<ul>${l.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
const blocks = o => [o.said && `Someone already said yes on ${nice(o.said)}. A builder has to finish it.`, o.clash && "It clashes with newer work. A builder has to sort that out.", o.red && `${pl(o.red, "check")} on it ${o.red === 1 ? "is" : "are"} failing.`, o.legal && "A legal review comes first.", (Array.isArray(o.first) ? o.first.length : o.first) && (Array.isArray(o.first) ? `Another change goes first: ${o.first.map(n => "#" + n).join(", ")}.` : "Another change goes first.")].filter(Boolean);
function needsView() { const v = $("#needs"), l = YES.filter(o => o.st === tab), a = l.find(o => o.i === front) || l[0], cnt = s => YES.filter(o => o.st === s).length, k = l.indexOf(a);
  const other = (D.open || []).filter(o => o.k === "quiet"), mine = (D.open || []).filter(o => o.k === "mine").length, robots = (D.open || []).filter(o => o.k === "robot").length, parked = (D.open || []).filter(o => o.k === "parked").length;
  const card = a && `<article class="ask" id="ask"><div class="top">${crit(0, { need: a.st !== "first", nap: a.st === "first" })}<div><b>${esc(D.repo)}</b><h2>${what(a)}</h2></div></div><div>${a.by ? `<span class="mark">Date: ${nice(a.by)}</span>` : ""}${a.undo === "hard" ? '<span class="mark">Hard to undo</span>' : ""}</div><dl>${blocks(a).length ? `<div><dt>First</dt><dd>${blocks(a).join(" ")}</dd></div>` : ""}<div><dt>Why a person</dt><dd>${(a.why || []).slice(0, 3).map(w => esc(D.why[w] || "")).join(" ")}</dd></div>${a.note ? `<div><dt>After it</dt><dd>${esc(a.note)}</dd></div>` : ""}${a.todo?.length ? `<div><dt>You set up</dt><dd>${ul(a.todo)}</dd></div>` : ""}${a.ask?.length ? `<div><dt>They ask</dt><dd>${ul(a.ask)}</dd></div>` : ""}<div><dt>Undo</dt><dd>${esc(a.undoText || "")} <small>(Our guess, from what it touches.)</small></dd></div><div><dt>Waiting</dt><dd>Since ${nice(a.since)}${daysSince(a.since) ? `, ${pl(daysSince(a.since), "day")}` : ", new today"}.</dd></div></dl><div class="acts">${ghLink(a.n, "Decide on GitHub", 'class="btn go"')}${l.length > 1 ? `<button class="btn" data-front="${l[(k + 1) % l.length].i}">Next one</button>` : ""}</div></article>`;
  v.innerHTML = `<div class="bar"><h1>${ready.length ? `${ready.length} ready for a yes` : onYou.length ? `${onYou.length} need a person` : "All clear"}</h1><p>${YES.length ? "Open changes that ask for a person's yes. You decide on GitHub." : "Nothing is waiting on a yes."}</p></div><div class="chips" role="group" aria-label="Which list">${Object.entries(TAB).map(([s, [n]]) => `<button class="btn" data-tab="${s}" aria-pressed="${s === tab}">${n} (${cnt(s)})</button>`).join("")}</div><div class="split"><div>${card || `<article class="ask"><div class="top">${crit(0, { need: false, nap: true })}<h2>Nothing here.</h2></div></article>`}</div><div class="pane"><h2>In line</h2><p>${TAB[tab][1]}</p>${l.map(x => `<button class="row" data-front="${x.i}" ${x === a ? 'aria-current="true"' : ""}>${crit(0, { need: false, nap: x.st === "first", band: false })}<span><b>#${x.n}</b><small>${what(x)}</small></span><em style="font-size:16px">${daysSince(x.since) ? daysSince(x.since) + "d" : "today"}</em></button>`).join("") || "<p>Empty.</p>"}</div></div>
  <p class="note">${pl((D.open || []).length, "change")} ${(D.open || []).length === 1 ? "is" : "are"} open in all. Besides the ${YES.length} above: ${robots} routine parts updates, ${mine} that builders can finish alone, ${parked} marked not to ship, and ${other.length} that don't say.</p>`; }
$("#needs").onclick = e => { const t = e.target.closest("button"); if (!t) return; if (t.dataset.tab) { tab = t.dataset.tab; front = null; needsView(); $(`[data-tab=${tab}]`).focus({ preventScroll: true }); return; } if (t.dataset.front) { front = +t.dataset.front; needsView(); $("#needs").scrollTo({ top: 0 }); $("#ask .btn")?.focus({ preventScroll: true }); } };

/* ---- views ---- */
let view = "pile";
function menu() { $$("nav").forEach(n => { n.innerHTML = [["pile", "Pile"], ["days", "Days"], ["needs", "Open"]].map(([k, l]) => `<button data-v="${k}" ${view === k ? 'aria-current="page"' : ""}>${l}${k === "needs" && ready.length ? `<span class="n">${ready.length}</span>` : ""}</button>`).join(""); n.onclick = e => { const b = e.target.closest("[data-v]"); if (b) go(b.dataset.v, 1); }; }); }
function go(v, anim) { if (film && v !== "pile") stopFilm(); view = v; for (const k of ["pile", "days", "needs", "kind"]) $("#" + k).hidden = k !== v; $("#tag").hidden = true; menu(); if (v === "days") days(anim); if (v === "needs") needsView(); if (v === "pile") { if (stage.clientWidth !== W) build(); wake(); } try { history.replaceState(null, "", "#" + (v === "kind" ? "pile" : v)); } catch {} }

/* ---- show it ---- */
let at = 0;
const kinds = [0, 1, 2, 3].map(k => T[CUR][k]?.s || 0);
const note = () => `${NM} so far for ${D.repo}: ${fmt(T[CUR].s)} changes people would notice.\n${fmt(kinds[0])} were new, ${fmt(kinds[1])} were fixes and ${fmt(kinds[2])} made something nicer. Another ${fmt(kinds[3])} were upkeep.\n${ready.length ? `${pl(ready.length, "change")} ${ready.length === 1 ? "is" : "are"} ready for a yes.` : onYou.length ? "None is marked ready for a yes." : "Nothing is waiting for a yes."}`;
const dimAll = f => B.forEach(b => b.e.classList.toggle("dim", !f(b.i)));
const three = (() => { const out = [], used = new Set(), ok = D.rows.filter(r => r[1].startsWith(CUR) && r[2] === "n" && (r[7] === "p" || r[7] === "t") && r[6].length >= 28 && r[6].length <= 110).sort((a, b) => (b[7] === "p") - (a[7] === "p") || b[1].localeCompare(a[1])); for (const r of ok) if (!used.has(r[0])) { used.add(r[0]); out.push(r); if (out.length === 3) break; } return out; })();
const big = kinds.slice(0, 3).indexOf(Math.max(...kinds.slice(0, 3)));
const SL = [
  { h: `Here is ${NM}.`, p: `Every shape is a kind of change for ${esc(D.repo)}. It grows every time that kind ships.`, in() { if (!film) play(); } },
  { h: `${kinds[big] > T[CUR].s / 2 ? "More than half" : "Most"} of what people saw was ${["new", "a fix", "something made nicer"][big]}.`, p: "Sorted by a simple rule that reads the title of each change, so treat it as a rough split.", in() { const u = Math.max(1, Math.ceil(Math.max(1, ...kinds) / 40)); $("#jars").hidden = false; $("#jars").innerHTML = [["New things", 0], ["Fixes", 1], ["Made nicer", 2], ["Upkeep no one sees", 3]].map(([l, k]) => `<div class="jar"><div><b>${fmt(kinds[k])}</b>${l}</div><div class="dots ${k === 3 ? "up" : ""}">${"<i></i>".repeat(Math.max(0, Math.round(kinds[k] / u)))}</div></div>`).join("") + `<p class="note">Each dot is about ${u} changes.</p>`; } },
  ...(three.length ? [{ h: "A few new things.", p: "In the words of the people who built them.", in() { $("#jars").hidden = false; $("#jars").innerHTML = '<div class="who">' + three.map(r => `<div>${crit(r[0], { need: false, nap: false })}<p><b>${NAME(r[0])}</b>${esc(r[6])}<small>${nice(r[1])}</small></p></div>`).join("") + "</div>"; } }] : []),
  { h: ready.length ? `${pl(ready.length, "decision")} ${ready.length === 1 ? "is" : "are"} waiting for a person.` : onYou.length ? "No decision is marked ready yet." : "No decision is waiting.", p: () => ready.length ? `Nothing else is in the way.` : unread.length ? `Tests not checked on ${pl(unread.length, "change")}.` : onYou.length ? `${pl(onYou.length, "change")} ${onYou.length === 1 ? "needs" : "need"} setting up first.` : "Every decision is made.", in() { dimAll(() => true); wake(); } },
  { h: `That was ${NM}.`, p: "Take it with you as a short note, ready to paste into a chat.", copy: 1, in() { dimAll(() => true); shake(); } }];
function slide(n) { if (n >= SL.length) return endShow(); if (n < 0) return; at = n; if (film && n) stopFilm(); $("#jars").hidden = true; dimAll(() => true); const s = SL[n], g = x => typeof x === "function" ? x() : x; $("#cap").innerHTML = `<h2>${g(s.h)}</h2><p>${g(s.p)}</p><div class="acts"><button class="btn" data-s="${n - 1}" ${n ? "" : 'disabled style="opacity:.4"'}>Back</button><button class="btn go" data-s="${n + 1}">${n === SL.length - 1 ? "Finish" : "Next"}</button>${s.copy ? '<button class="btn" id="copy">Copy note</button>' : ""}<span class="pos">${n + 1} of ${SL.length}</span></div>`; s.in(); $("#cap .go").focus({ preventScroll: true }); const ch = $("#cap").offsetHeight + "px"; if (stage.style.bottom !== ch) { stage.style.bottom = ch; H = stage.clientHeight; wake(); } }
$("#cap").onclick = async e => { const b = e.target.closest("button"); if (!b) return; if (b.id === "copy") { try { await navigator.clipboard.writeText(note()); b.textContent = "Copied"; } catch { $("#jars").hidden = false; $("#jars").innerHTML = '<label for="nt"><b>Copying was blocked here. The note is selected, so copy it yourself.</b></label><textarea id="nt" readonly></textarea>'; $("#nt").value = note(); $("#nt").select(); } return; } slide(+b.dataset.s); };
function startShow() { go("pile"); document.body.classList.add("show"); stage.inert = true; $("#cap").hidden = false; $("#cap").innerHTML = '<h2>&nbsp;</h2><p>&nbsp;<br>&nbsp;</p><div class="acts"><button class="btn">&nbsp;</button></div>'; stage.style.bottom = $("#cap").offsetHeight + "px"; build(); slide(0); }
function endShow() { if (film) stopFilm(); document.body.classList.remove("show"); stage.inert = false; $("#cap").hidden = true; $("#jars").hidden = true; stage.style.bottom = ""; dimAll(() => true); build(); wake(); $("#showBtn").focus(); }
$("#showBtn").onclick = startShow; $("#play").onclick = () => play(); $("#shake").onclick = shake;

$("#key").innerHTML = legend();
$("#help").innerHTML = `<h2>How to read the pile</h2><ul>${SHAPES.map((s, i) => `<li>${crit(i, { need: false, nap: false, band: false })}<span><b>${esc(s.name)}</b> — ${esc(s.what)}. Size is how many of this kind shipped this month.</span></li>`).join("")}</ul><p>Closed eyes mean nothing of that kind for a week. A bandage means something was taken back this month.</p><p>The counts come from GitHub. The words are the builders' own. New, fixed, nicer and upkeep are sorted by a rule that reads the title, so some are in the wrong group.</p><p>This page can't change anything. It only draws the picture in <code>data.json</code>.</p><form method="dialog"><button class="btn go">Got it</button></form>`;
$("#what").onclick = () => $("#help").showModal();
/* Full date and time; staleness is judged here from built, not from a baked health flag. */
const STALE_MS = 30 * 3600e3; /* keep in step with STALE_HOURS in core/shape.js */
const when = new Date(D.built).toLocaleString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
$("#fresh").textContent = `Updated ${when}. Picture of ${D.repo}.`;
const failed = !!(D.trouble || D.health?.state === "failed");
const late = !failed && !!D.built && (Date.now() - D.built) > STALE_MS;
$("#warn").hidden = !failed && !late && !D.unread;
$("#warn").textContent = [
  failed ? "The last update didn't work. What you see may be old." : late ? "The update is late. What you see may be old." : "",
  D.unread ? `Tests not checked on ${pl(D.unread, "open change")}.` : "",
].filter(Boolean).join(" ");
$("#play").textContent = `Watch ${NM}`;

let rz; rest(); menu(); build(); const h = location.hash.slice(1); go(["days", "needs"].includes(h) ? h : "pile", 1);
return {
  stop() { if (film) stopFilm(); dead = true; cancelAnimationFrame(raf); if (!$("#cap").hidden) endShow(); },
  resize() { clearTimeout(rz); rz = setTimeout(() => { if (view === "pile" && !film && (Math.abs(stage.clientWidth - W) > 2 || Math.abs(stage.clientHeight - H) > 90)) { build(); wake(); } if (view === "days") days(); }, 180); },
  refit() { if (view === "pile") { const o = rs; size(); if (Math.abs(o - rs) > .3) { build(); wake(); } } },
  key(e) { if ($("#help").open) return; if (e.key === "Escape") { if (!$("#cap").hidden) endShow(); else if (view === "kind") go(back); } if (!$("#cap").hidden) { if (e.key === "ArrowRight" || (e.key === " " && !e.target.closest(".btn"))) { e.preventDefault(); slide(at + 1); } if (e.key === "ArrowLeft") slide(at - 1); } },
  look(e) { if (e.pointerType !== "mouse" || calm.matches || $("#pile").hidden) return; const r = stage.getBoundingClientRect(); for (const b of B) { const l = b.look ??= b.e.querySelector(".look"); if (!l) continue; const dx = e.clientX - r.left - b.x, dy = e.clientY - r.top - b.y, d = Math.hypot(dx, dy) || 1; l.setAttribute("transform", `translate(${(dx / d * 4.5).toFixed(1)} ${(dy / d * 4.5).toFixed(1)})`); } },
};
}
load();
