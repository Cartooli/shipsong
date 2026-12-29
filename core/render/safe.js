/* Keep untrusted data.json out of markup: colours must be plain hex; text is scrubbed for HTML. */

export const FALLBACK_COLOR = "#888888";
export const FALLBACK_INK = "#000000";

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]+$/;
const KIND_IDS = new Set(["n", "f", "b", "u"]);
const SRC = new Set(["p", "t", "w", "s"]);
const OPEN_K = new Set(["yes", "quiet", "mine", "robot", "parked"]);
const OPEN_ST = new Set(["ready", "unread", "todo", "first"]);
const UNDO = new Set(["easy", "part", "hard"]);
const WHY_KEYS = new Set(["delete", "data", "money", "kids", "signin", "legal", "public", "secret", "rules", "plan", "asked"]);

export function safeColor(value, fallback = FALLBACK_COLOR) {
  const s = String(value ?? "").trim();
  return HEX.test(s) ? `#${s.slice(1).toLowerCase()}` : fallback;
}

/* Colours from data.json, or the one trusted paint token the page itself uses. */
export function safePaint(value, fallback = FALLBACK_COLOR) {
  const s = String(value ?? "").trim();
  if (s === "var(--card)") return s;
  return safeColor(s, fallback);
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function text(s, max = 500) {
  return String(s ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[<>]/g, "")
    .slice(0, max);
}

function day(s) {
  const v = String(s ?? "");
  return DAY.test(v) ? v : "1970-01-01";
}

function month(s) {
  const v = String(s ?? "");
  return MONTH.test(v) ? v : "1970-01";
}

function num(n, fallback = 0) {
  const x = Number(n);
  return Number.isFinite(x) ? x : fallback;
}

function shape(s, i) {
  const id = KIND_IDS.has(s?.id) ? s.id : ["n", "f", "b", "u"][i] || "u";
  return {
    id,
    name: text(s?.name, 40) || "Shape",
    what: text(s?.what, 80) || "",
    color: safeColor(s?.color, FALLBACK_COLOR),
    ink: safeColor(s?.ink, FALLBACK_INK),
  };
}

function row(r) {
  if (!Array.isArray(r) || r.length < 8) return null;
  const kind = KIND_IDS.has(r[2]) ? r[2] : "u";
  const ki = Number.isInteger(r[0]) && r[0] >= 0 && r[0] <= 3 ? r[0] : 0;
  return [
    ki,
    day(r[1]),
    kind,
    Math.max(0, num(r[3])),
    r[4] ? 1 : 0,
    Math.max(0, Math.floor(num(r[5]))),
    text(r[6], 400),
    SRC.has(r[7]) ? r[7] : "t",
  ];
}

function openItem(o) {
  if (!o || typeof o !== "object") return null;
  const why = Array.isArray(o.why) ? o.why.filter(k => WHY_KEYS.has(k)).slice(0, 8) : [];
  return {
    ...o,
    k: OPEN_K.has(o.k) ? o.k : "quiet",
    st: OPEN_ST.has(o.st) ? o.st : "unread",
    undo: UNDO.has(o.undo) ? o.undo : "easy",
    line: text(o.line, 400),
    note: text(o.note, 400),
    undoText: text(o.undoText, 400),
    said: o.said ? day(o.said) : null,
    since: day(o.since),
    by: o.by ? day(o.by) : null,
    n: Math.max(0, Math.floor(num(o.n))),
    ask: Array.isArray(o.ask) ? o.ask.map(t => text(t, 280)).filter(Boolean).slice(0, 8) : [],
    todo: Array.isArray(o.todo) ? o.todo.map(t => text(t, 280)).filter(Boolean).slice(0, 8) : [],
    why,
    first: Array.isArray(o.first) ? o.first.map(n => Math.floor(num(n))).filter(n => n > 0).slice(0, 12) : [],
    red: Math.max(0, Math.floor(num(o.red))),
    clash: !!o.clash,
    legal: !!o.legal,
    draft: !!o.draft,
    tests: !!o.tests,
    twin: o.twin == null ? null : Math.floor(num(o.twin)),
    src: SRC.has(o.src) ? o.src : "t",
  };
}

/* Returns a copy safe to feed into the picture page. */
export function sanitizeView(raw) {
  const d = raw && typeof raw === "object" ? raw : {};
  const shapes = Array.isArray(d.shapes) ? d.shapes.slice(0, 4).map(shape) : [];
  while (shapes.length < 4) shapes.push(shape({}, shapes.length));
  const whyIn = d.why && typeof d.why === "object" ? d.why : {};
  const why = {};
  for (const k of WHY_KEYS) why[k] = text(whyIn[k], 240);
  const months = Array.isArray(d.months) ? d.months.map(month).filter(Boolean).slice(0, 3) : [];
  const year = {};
  if (d.year && typeof d.year === "object") {
    for (const [m, days] of Object.entries(d.year)) {
      if (!MONTH.test(m) || !days || typeof days !== "object") continue;
      const out = {};
      for (const [dayKey, cell] of Object.entries(days)) {
        const dnum = Number(dayKey);
        if (!Number.isInteger(dnum) || dnum < 1 || dnum > 31 || !Array.isArray(cell)) continue;
        out[dnum] = [Math.max(0, Math.floor(num(cell[0]))), Math.max(0, Math.min(3, Math.floor(num(cell[1]))))];
      }
      year[m] = out;
    }
  }
  return {
    ...d,
    v: 1,
    today: day(d.today),
    from: day(d.from),
    repo: REPO.test(String(d.repo || "")) ? String(d.repo) : "unknown/unknown",
    timezone: text(d.timezone, 64) || "UTC",
    built: Math.max(0, num(d.built)),
    openAt: Math.max(0, num(d.openAt)),
    unread: Math.max(0, Math.floor(num(d.unread))),
    trouble: d.trouble == null ? null : text(d.trouble, 240),
    health: d.health && typeof d.health === "object"
      ? { ok: !!d.health.ok, state: text(d.health.state, 32), hours: Math.max(0, num(d.health.hours)) }
      : { ok: true, state: "fresh", hours: 0 },
    why,
    shapes,
    months,
    rows: Array.isArray(d.rows) ? d.rows.map(row).filter(Boolean) : [],
    year,
    open: Array.isArray(d.open) ? d.open.map(openItem).filter(Boolean) : [],
  };
}
