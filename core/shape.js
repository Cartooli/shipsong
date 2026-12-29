/* Shipsong shaping: pick plain words for each change, sort it into new / fixed / nicer / upkeep,
   and scrub emails and phone numbers. No network and no storage in here. */
import { KINDS, KIND_META, REPO, TZ } from "./settings.js";

export { KINDS, KIND_META, REPO, TZ };

export const DAY = 86_400_000;
export const KEEP_DAYS = 370;
export const TEXT_DAYS = 100;
export const STALE_HOURS = 30;

/* ---------- days ---------- */
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = ms => dayFmt.format(new Date(ms));

/* ---------- words ---------- */
/* No email address or phone number leaves the job, whatever a builder typed. */
export const scrub = s => String(s || "")
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
  .replace(/(?<![\w-])\+?\d{0,2}[ .-]?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w-])/g, "[phone]");

export const plainText = s => scrub(String(s || "")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<(div|sub|picture)\b[\s\S]*$/i, "")
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
  .replace(/^\s*(?:[-*>]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/gm, "")
  .replace(/(\*\*|__)(.+?)\1/g, "$2")
  .replace(/(^|[\s("])\*([^\s*][^*]*)\*(?=[\s).,;:!?"]|$)/g, "$1$2")
  .replace(/`([^`]*)`/g, "$1")
  .replace(/\s+/g, " ")
  .trim());

const upFirst = s => s.replace(/^[a-z]/, c => c.toUpperCase());
const clip = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, "") + "…";
const firstSentence = s => (s.match(/^(.{20,}?[.!?])(?=\s+["“(]?[A-Z]|$)/) || [, s])[1];

const CODEY = /`|https?:|(?:^|\s)\/\w[\w-]*|\w\/\w+\/|\b\w[\w-]*\.(?:ts|js|tsx|mjs|py|md|json|ya?ml|sql|html|css|txt|zip|csv|xml)\b|\b[a-z]+[A-Z]\w+|\w_\w|[{}<>=→]|#\d|\bCVE-|\b(?:CI|CSP|PRs?|SHA|DOM|CSS|SQL|RLS|OG|CLS|SSR|DDL|TTL|UTM|AA|SOLs?)\b/;
const JARGON = /\b(?:apis?|sdk|envs?|schema|migrations?|endpoints?|middleware|webhooks?|repos?|commits?|merged?|workflows?|regex|null|cron|json|http|npm|lint|typecheck|dependabot|configs?|refactor|branch|localstorage|deploys?|e2e|preconnect|harness|payload|parser|validator|dedupe|idempotent|runtime|lockfile|hydration|viewport|noindex|sitemap|canonical|wcag|a11y|red[- ]tier|semver|serverless|unlisted route|hash routes?|metadata|telemetry|csrf|xss|oauth|jwt|pipeline|verifier|sideload|ed25519|backfill|cutover|scaffold|durable object)\b/i;
export const isShopTalk = s => CODEY.test(s) || JARGON.test(s);

export const PLAIN_RE = /^[ \t>*_-]*in plain words[ \t]*[*_]*:[*_]*[ \t]*(.+)$/im;
export function plainLine(body) {
  const m = String(body || "").replace(/<!--[\s\S]*?-->/g, "").match(PLAIN_RE);
  const s = m ? plainText(m[1]).replace(/[*_]+$/, "").trim() : "";
  return s.length >= 12 ? clip(upFirst(s), 240) : "";
}

export function section(body, heading) {
  const re = new RegExp(`^#{1,4}[ \\t]*${heading}\\b[^\\n]*\\n([\\s\\S]*?)(?=^#{1,3}[ \\t]|(?![\\s\\S]))`, "im");
  const m = String(body || "").replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "").match(re);
  return m ? m[1].trim() : null;
}
export function afterNote(body) {
  let s = section(body, "After(?! merge)");
  if (!s) s = (String(body || "").replace(/\r/g, "").match(/^\*{0,2}After:?\*{0,2}:?[ \t]+(.+?)(?:\n[ \t]*\n|(?![\s\S]))/ims) || [])[1];
  return s ? clip(upFirst(firstSentence(plainText(s))), 260) : "";
}

const TAG = /^\s*(?:\[[^\]]{1,60}\]\s*|(?:draft|wip|red tier|red-tier)\s*(?:\([^)]*\))?\s*:\s*)+/i;
const PREFIX = /^\s*(?:feat|fix|chore|docs?|ci|build|tests?|refactor|perf|style|copy|design|ui|a11y|seo|security|content|hotfix|revert|reverse|bench|legal|plan|review|wip)\s*(?:\([^)]*\))?!?\s*:\s*/i;
const TAIL = /\s*\((?:#\d+|[^()]*\b(?:migrations?|draft|red|PRs?|docs-only|hold for owner|post-merge)\b[^()]*)\)\s*$/i;
export function cleanTitle(t) {
  let s = plainText(t);
  s = s.replace(TAG, "").replace(PREFIX, "").replace(TAG, "");
  while (TAIL.test(s) && s.replace(TAIL, "").length >= 12) s = s.replace(TAIL, "");
  return upFirst(s) || upFirst(plainText(t));
}

/* What a person reads for one change, and where it came from:
   p = the plain-words line, t = the title, w = the builder's note on what is different after, s = a title in shop talk */
export function lineFor(title, body) {
  const plain = plainLine(body);
  if (plain) return [plain, "p"];
  const t = clip(cleanTitle(title), 200);
  if (!isShopTalk(t)) return [t, "t"];
  const after = afterNote(body);
  if (after.length >= 25 && /[.!?]["”)]?$/.test(after) && !isShopTalk(after)) return [after, "w"];
  return [t, "s"];
}

/* New, fixed, nicer or upkeep, from the title. A rough sort, and the page says so. */
export function kindOf(title, labels = [], bot = false) {
  const t = String(title || "").toLowerCase();
  if (bot || labels.includes("dependencies") || /^(chore|ci|build|tests?|docs|refactor|deps|bump|style)\b/.test(t)) return "u";
  if (/\b(ci|dependabot|lockfile|eslint|typecheck|handoff|merge.gate|agents\.md|claude\.md|readme|workflow|runbook|migration journal|e2e|unit test|tests? for|drill)\b/.test(t)) return "u";
  if (/^(fix|hotfix|revert)\b/.test(t) || /\b(fix|fixes|fixed|stop|stops|repair|broken|bug|crash|restore|no longer|correct|patch|advisory)\b/.test(t)) return "f";
  if (/^(copy|design|polish|perf|ui|a11y|seo)\b/.test(t) || /\b(copy|faster|polish|clearer|contrast|redesign|tidy|layout|wording|speed|rename|simplif\w*|shorter|improve|mobile|phone|footer|spacing|accessib\w*)\b/.test(t)) return "b";
  return "n";
}
export const isRevert = t => /^\s*(?:revert|reapply)\b/i.test(t || "");

/* ---------- what needs a person ---------- */
export function ownerItems(body) {
  let s = section(body, "Needed from (?:the )?owner");
  if (s == null) return null;
  s = s.replace(/<(div|sub|picture)\b[\s\S]*?(?:<\/\1>|(?![\s\S]))/gi, "").replace(/^\s*(?:---+|_?Generated by[^\n]*|🤖[^\n]*)\s*$/gm, "");
  const items = [];
  for (const raw of s.split("\n")) {
    const l = raw.trim();
    if (!l || /^after merge\b/i.test(l)) { if (/^after merge\b/i.test(l)) break; continue; }
    const box = l.match(/^[-*]\s*\[([ xX])\]\s*(.*)$/), li = l.match(/^(?:[-*]|\d+[.)])\s+(.*)$/);
    if (box) { if (box[1] === " ") items.push(box[2]); else items.push(null); }
    else if (li) items.push(li[1]);
    else if (items.length && raw.startsWith(" ") && items.at(-1)) items[items.length - 1] += " " + l;
    else items.push(l);
  }
  return items.filter(Boolean).map(plainText)
    .map(t => t.replace(/\s*(?:at|on) (?:the )?(?:this )?(?:exact )?(?:head )?SHA(?: [0-9a-f]{7,40})?/gi, "").replace(/\b[0-9a-f]{12,40}\b/g, "").replace(/\s+([,.?)])/g, "$1").trim())
    .filter(t => t && !(/^(?:none|nothing|n\/a|no)\b/i.test(t) && !/\b(?:yes|approv\w*|go-ahead)\b/i.test(t)))
    .map(t => clip(t, 280));
}

const SETUP = /^(?:\(?optional\)?:?\s*)?(?:set|add|create|provision|apply|run|upload|accept the|connect|enable|turn on|put|in (?:the )?(?:github|project)|check (?:the )?production|clear project)\b/i;
const SETUP_NAME = /^(?:[A-Z][A-Z0-9]*_[A-Z0-9_]+|(?:[Cc]onfirm|[Cc]heck) (?:that )?[A-Z][A-Z0-9]*_[A-Z0-9_]+)/;
const isSetup = t => SETUP.test(t) || SETUP_NAME.test(t);
const HIDDEN_STEP = /\b(?:has|have|needs?) to be (?:applied|set|added|run|uploaded)\b[^.]*\bbefore\b|\bfirst (?:give|set|add|apply|run)\b/i;
const isLegalStep = t => /\blegal(?: bot)?\b[^.]{0,40}\b(?:pass|review|re-?pin|re-review)\b|\bcounsel pass\b/i.test(t);
const BARE = /^(?:the )?owner(?:'s|’s)?(?: own)?(?: dated)? (?:go-ahead|yes)(?: to (?:mark ready and )?(?:squash-)?merge)?(?: this(?: draft)?(?: PR)?)?\s*(?:\([^()]*\))?[.?]?$|^(?:approve|go-ahead)(?: and| to)? ?merg(?:e|ing) this(?: draft)?(?: PR)?\b[^.]{0,30}$|^merge this draft PR\?[^.]{0,14}$/i;
const YES = /\b(?:go-ahead|approv\w*|yes\b|merge\b)/i;
const PARKED = /\bdo not merge\b(?![^.]{0,60}\b(?:until|without|before)\b)|\bdon't merge\b|\bfailed side-by-side\b|\bleave this as a draft\b/i;

export function legalVerdict(comments, sha) {
  const c = comments.filter(c => /\blegal\b[^\n]{0,40}\b(?:pass|block|fail|hold|changes)/i.test((c.body || "").slice(0, 400))).at(-1);
  if (!c || !/\bpass\b/i.test(c.body.slice(0, 400)) || /\bnot (?:a )?pass\b/i.test(c.body.slice(0, 400))) return null;
  return c.body.includes(sha.slice(0, 7)) ? "passed" : "older";
}

export const approvedOn = comments => {
  const c = comments.filter(c => /^\s*(?:\*\*)?Owner approval \(/m.test(c.body || "") && c.user?.type !== "Bot").at(-1);
  return c ? dayOf(Date.parse(c.created_at)) : null;
};

export const WHY = {
  delete: "It removes something for good.",
  data: "It changes how records are stored.",
  money: "It touches money, or a promise about money.",
  kids: "It touches children's information, or words children read.",
  signin: "It changes who can get in, or how they sign in.",
  legal: "It changes our legal wording.",
  public: "It speaks in public for us.",
  secret: "It needs a private key or password that only you hold.",
  rules: "It changes the rules our builders work under.",
  plan: "It's a written plan. Nothing goes live from it.",
  asked: "The builder asked for your yes before it goes live.",
};
const WHY_WORDS = [
  ["delete", /\bdelet(?:e|es|ing) (?:data|records|rows|accounts)|deletes data\b/i],
  ["data", /\bmigrations?\b|\bdatabase\b|\bdb push\b|\bdurable object\b/i],
  ["money", /\bpayments?\b|\bstripe\b|\bbilling\b|\bpricing\b|\bprices?\b|\brefunds?\b|\bcheckout\b|\bpaid plan\b|\breferral\b/i],
  ["kids", /\bkids?\b|\bkid-facing\b|\bchild(?:ren)?\b|\bcoppa\b|\bunder-?13\b|\bstudent[- ]/i],
  ["signin", /\bsign-?in\b|\bauth\b|\bpasscodes?\b|\blog-?in\b|\bsession\b/i],
  ["legal", /\blegal\b|\bterms\b|\bprivacy\b|\bdisclaimer\b|\bvenue\b|\barbitration\b/i],
  ["public", /\bbluesky\b|\bpublic posts?\b|\bposts? (?:to|on)\b|\bemails every\b/i],
  ["secret", /\bsecrets?\b|\bsigning key\b|\bapi key\b|\btoken\b|[A-Z]{3,}_[A-Z_]{3,}/],
  ["rules", /\bmerge[- ]rules?\b|\bmerge-gate\b|\bcodeowners\b|\bcoding rules\b/i],
];
const WHY_FILES = [
  ["data", /(?:^|\/)migrations?\/|\.sql$|(?:^|\/)drizzle\//i],
  ["money", /stripe|billing|checkout|pricing/i],
  ["legal", /(?:^|\/)(?:terms|privacy|legal)\b/i],
  ["signin", /(?:^|\/)(?:auth|session|login|sign-?in)\b/i],
];
export function whyList(text, files = []) {
  const hit = new Set();
  for (const [k, re] of WHY_WORDS) if (re.test(text)) hit.add(k);
  for (const [k, re] of WHY_FILES) if (files.some(f => !/\.(?:test|spec)\.|(?:^|\/)(?:docs|tests?|__tests__)\//i.test(f) && re.test(f))) hit.add(k);
  return Object.keys(WHY).filter(k => hit.has(k));
}

export function undoOf(why, text = "") {
  if (why.includes("delete")) return ["hard", "Hard to undo. What it removes doesn't come back."];
  if (why.includes("data")) return ["hard", "Hard to undo. Records saved the new way stay that way."];
  if (/\bemails? (?:every|all|buyers)|\bbluesky\b|\bpublic posts?\b/i.test(text)) return ["part", "You can stop it, but what already went out has been seen."];
  if (why.includes("plan")) return ["easy", "Nothing goes live, so there is nothing to undo."];
  if (why.some(k => ["money", "legal", "kids"].includes(k))) return ["part", "You can put the old version back, but people may have acted on the new one."];
  return ["easy", "Easy to undo. One step puts the old version back."];
}

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
export function dueDate(text, now) {
  const today = dayOf(now), y = Number(today.slice(0, 4)); let best = null;
  const re = new RegExp(`\\b(?:by|before|from|until|starts?|starting|on|check on|after)\\s+(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\\s+)?(?:(\\d{4}-\\d{2}-\\d{2})|((?:${MONTHS}|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?) (\\d{1,2})(?:, (\\d{4}))?)\\b`, "g");
  for (const m of text.matchAll(re)) {
    let d = m[1];
    if (!d) {
      const mm = MONTHS.split("|").findIndex(x => x.slice(0, 3) === m[2].slice(0, 3)) + 1;
      const mk = yy => `${yy}-${String(mm).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
      d = mk(m[4] || y);
      if (!m[4] && d < today && Date.parse(today) - Date.parse(d) > 180 * DAY) d = mk(y + 1);
    }
    if (d >= today && (!best || d < best)) best = d;
  }
  return best;
}

export const PARTS = ["fit", "files", "talk", "tests"];

export function classifyOpen({ num, title, body = "", labels = [], bot = false, draft = false, opened, updated }, detail = null, now = Date.now()) {
  const plain = plainLine(body), line = plain || clip(cleanTitle(title), 200), src = plain ? "p" : isShopTalk(line) ? "s" : "t";
  const items = ownerItems(body), files = detail?.files || [];
  const text = [title, ...(items || [])].join(" \n ");
  const list = items || [], todo = list.filter(isSetup), rest = list.filter(t => !isSetup(t));
  const out = {
    n: num, line, src, o: opened, u: updated, why: [],
    ask: rest.filter(t => !isLegalStep(t) || YES.test(t.replace(/\(?yes\s*\/\s*no\)?/gi, "").replace(/legal[^,.;]*/i, ""))).filter(t => !BARE.test(t)).slice(0, 5), todo: todo.slice(0, 6),
    legal: list.some(isLegalStep) && detail?.legal !== "passed", steps: list.some(t => HIDDEN_STEP.test(t)), first: [], twin: null, said: detail?.said || null,
    note: afterNote(body), draft,
    clash: detail ? detail.clash : null, red: detail ? detail.red : null, tests: detail ? detail.tests !== false : false, miss: detail ? detail.miss || [] : [...PARTS],
  };
  if (isShopTalk(out.note)) out.note = "";
  for (const t of list) for (const m of t.matchAll(/\b(?:after|once|depends on|stacked on|land|unpause)\b[^.#]{0,30}((?:#\d+(?:,? and |, )?)+)/gi)) for (const k of m[1].match(/\d+/g)) if (Number(k) !== num) out.first.push(Number(k));
  const saysYes = /\bneeds? (?:legal|owner)\b.*\byes\b|\bhold for owner\b/i.test(title) || /\bdo not merge until you\b|\bmerge is owner-controlled\b/i.test(body);
  const saysNo = /(?:^|[.;]\s+)Do not merge this (?:PR|pull request)\b(?![^.;]*\b(?:until|before|without)\b)/m.test(body);
  out.k = bot || labels.includes("dependencies") ? "robot"
    : PARKED.test(title) || saysNo || list.some(t => PARKED.test(t)) ? "parked"
    : list.length || saysYes ? "yes"
    : items ? "mine" : "quiet";
  const about = [title, ...rest].join(" \n ").replace(/\blegal bot\b(?: (?:pass|review|re-?pin))?|\bneeds legal\b|\bpending legal\b/gi, "");
  out.why = whyList(about, files);
  if (!out.why.includes("secret") && todo.some(t => /\b(?:secrets?|token|key)\b|[A-Z]{3,}_[A-Z_]{3,}/.test(t))) out.why = Object.keys(WHY).filter(k => k === "secret" || out.why.includes(k));
  const paper = !out.why.includes("rules") && (/^\s*(?:docs?|plans?)\b[^:]*:/i.test(title) || files.length > 0 && files.every(f => /\.mdx?$|^docs\//i.test(f)));
  if (out.k === "yes" && paper) out.why = ["plan"];
  if (out.k === "yes" && !out.why.length) out.why = ["asked"];
  [out.undo, out.undoText] = undoOf(out.why, text);
  out.by = dueDate(text, now);
  return out;
}

export function settleOpen(open) {
  const live = new Set(open.map(o => String(o.n)));
  const names = new Map();
  for (const o of open) {
    o.first = [...new Set(o.first)].filter(n => live.has(String(n)));
    if (o.k !== "yes") continue;
    const key = o.line.toLowerCase();
    if (names.has(key)) o.twin = names.get(key); else names.set(key, o.n);
    o.st = o.said || o.clash || o.red?.length || o.legal || o.first.length ? "first" : o.todo.length || o.steps ? "todo" : o.tests ? "ready" : "unread";
  }
  return open;
}

/* ---------- the file ---------- */
/* Changes are rows: [number, line, source, opened, merged, kind, taken back] (times in seconds). */
export const emptyFile = () => ({ v: 1, built: 0, from: 0, repo: REPO, rows: [], open: [], openAt: 0, trouble: null });

export function rowFromSearch(item) {
  const merged = Date.parse(item.pull_request?.merged_at || "");
  if (!merged) return null;
  const bot = item.user?.type === "Bot" || /\[bot\]$/i.test(item.user?.login || "");
  const labels = (item.labels || []).map(l => l.name);
  const [line, src] = lineFor(item.title, item.body);
  return [item.number, line, src, Math.round(Date.parse(item.created_at) / 1000), Math.round(merged / 1000), kindOf(item.title, labels, bot), isRevert(item.title) ? 1 : 0];
}

/* Same row from a pulls-list item (merged_at on the pull itself, not under pull_request). */
export function rowFromPull(pr) {
  const merged = Date.parse(pr.merged_at || "");
  if (!merged) return null;
  const bot = pr.user?.type === "Bot" || /\[bot\]$/i.test(pr.user?.login || "");
  const labels = (pr.labels || []).map(l => l.name);
  const [line, src] = lineFor(pr.title, pr.body);
  return [pr.number, line, src, Math.round(Date.parse(pr.created_at) / 1000), Math.round(merged / 1000), kindOf(pr.title, labels, bot), isRevert(pr.title) ? 1 : 0];
}

export function mergeWindow(file, fresh, from, to, now) {
  const s = t => Math.round(t / 1000), inWin = r => r[4] >= s(from) && r[4] <= s(to);
  const before = file.rows.filter(inWin).length;
  if (before >= 20 && fresh.length < before * 0.5) throw new Error(`GitHub returned ${fresh.length} changes for days that had ${before}. The old file was kept.`);
  const seen = new Map();
  for (const r of file.rows) if (!inWin(r)) seen.set(String(r[0]), r);
  for (const r of fresh) seen.set(String(r[0]), r);
  const cut = s(now - KEEP_DAYS * DAY), words = s(now - TEXT_DAYS * DAY);
  file.rows = [...seen.values()].filter(r => r[4] >= cut).sort((a, b) => b[4] - a[4]);
  for (const r of file.rows) if (r[4] < words) r[1] = "";
  return file;
}

export function validate(file) {
  if (file?.v !== 1 || !Array.isArray(file.rows) || !Array.isArray(file.open) || !file.repo) throw new Error("the file is not in the expected shape");
  if (!file.rows.length) throw new Error("no changes were found at all");
  if (!file.rows.every(r => r.length === 7 && KINDS.includes(r[5]))) throw new Error("a change row is broken");
  return file;
}

export function health(file, now = Date.now()) {
  if (!file || !file.built) return { ok: false, state: "empty" };
  const hours = Math.round((now - file.built) / 3_600_000);
  if (file.trouble) return { ok: false, state: "failed", hours };
  return hours > STALE_HOURS ? { ok: false, state: "late", hours } : { ok: true, state: "fresh", hours };
}

/* ---------- what the page gets ---------- */
export function monthsOf(file, now) {
  const today = dayOf(now), from = Math.max(now - TEXT_DAYS * DAY, file.from), months = [];
  for (let i = 0; i < 3; i++) {
    const key = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 7);
    if (i && dayOf(from) > `${key}-01`) break;
    months.push(key);
  }
  return months;
}

/* Each bouncing shape is one kind of change for this repo. */
export function view(file, { now = Date.now() } = {}) {
  const shapes = KINDS.map(k => ({
    id: k,
    name: KIND_META[k].name,
    what: KIND_META[k].label,
    color: KIND_META[k].color,
    ink: KIND_META[k].ink,
  }));
  const ki = Object.fromEntries(KINDS.map((k, i) => [k, i]));
  const today = dayOf(now), months = monthsOf(file, now), rows = [], year = {};
  const perDay = new Map();
  for (const r of file.rows) {
    const day = dayOf(r[4] * 1000), kind = ki[r[5]], c = perDay.get(day) || perDay.set(day, new Map()).get(day);
    c.set(kind, (c.get(kind) || 0) + 1);
    if (months.includes(day.slice(0, 7))) rows.push([kind, day, r[5], Math.max(0, r[4] - r[3]), r[6], r[0], r[1], r[2]]);
  }
  for (const [day, c] of perDay) {
    let n = 0, top = 0, topN = 0;
    for (const [a, k] of c) { n += k; if (k > topN) { topN = k; top = a; } }
    (year[day.slice(0, 7)] ||= {})[Number(day.slice(8))] = [n, top];
  }
  const tested = o => o.tests ?? !!o.read;
  const open = (file.open || []).map(o => {
    const base = {
      k: o.k, since: dayOf(o.o), why: o.why, undo: o.undo, undoText: o.undoText, by: o.by,
      st: o.st === "ready" && !tested(o) ? "unread" : o.st, clash: o.clash, red: o.red?.length || 0,
      legal: o.legal, said: o.said, first: o.first, twin: o.twin, tests: tested(o),
      miss: o.miss || (o.read ? [] : [...PARTS]), draft: o.draft,
      n: o.n, line: o.line, src: o.src, ask: o.ask, todo: o.todo, note: o.note,
    };
    return base;
  });
  return {
    v: 1, today, repo: file.repo || REPO, timezone: TZ, built: file.built, openAt: file.openAt,
    from: dayOf(file.from), health: health(file, now), trouble: file.trouble?.why || null,
    why: WHY, shapes, months, rows, year, open,
    unread: (file.open || []).filter(o => o.k !== "robot" && !tested(o)).length,
  };
}
