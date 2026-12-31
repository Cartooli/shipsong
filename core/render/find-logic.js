/* "Is there already a public repo for this?" Pure rules plus the GitHub search calls.
   Runs in the visitor's browser against GitHub's public search API: no token, no server, no AI model,
   so the same idea and the same search answers always give the same verdict.
   An idea is read into what it means (find-words.js: kinds of software, products people name, typos),
   then matched against each repo's name, description and topics. A meaning that isn't listed there
   is only matched word for word, so the page says so. */
import { INTENTS, PRODUCTS, SOFT, REAL_WORDS, EVERYDAY_NAMES } from "./find-words.js";

export const MIN_STARS = 1000;
/* GitHub allows 10 searches a minute without a sign-in, so one check stays under that. */
export const MAX_QUERIES = 8;
export const MAX_CONCEPTS = 5;
export const PER_PAGE = 30;

export const PERMISSIVE = ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause"];
/* Other OSI-approved licenses, counted only when the visitor asks. */
export const OTHER_OSI = [
  "0BSD", "AFL-3.0", "AGPL-3.0", "Artistic-2.0", "BSD-3-Clause-Clear", "BSL-1.0", "CECILL-2.1", "ECL-2.0",
  "EPL-1.0", "EPL-2.0", "EUPL-1.1", "EUPL-1.2", "GPL-2.0", "GPL-3.0", "ISC", "LGPL-2.1", "LGPL-3.0",
  "LPPL-1.3c", "MIT-0", "MPL-2.0", "MS-PL", "MS-RL", "NCSA", "OFL-1.1", "OSL-3.0", "PostgreSQL", "Unlicense",
  "UPL-1.0", "Zlib",
];

const STOP = new Set((
  "a an and any anything app apps application are as at based be build building by can create creating do does " +
  "easy find for free from get gets has have help helps how i idea in into is it its let lets like make makes " +
  "making me my need needs new no not of on one online open or our own people platform project self selfhosted " +
  "hosted self-hosted self-hostable service should simple site so software some something source system tell tells that the their them " +
  "then there they thing things this to tool tools use user users using want wants was we web website what when " +
  "where which who will with without would you your alternative alternatives clone opensource oss github repo " +
  "keep keeps lot more most way ways run running stop stops send sends show shows see give gives track tracks"
).split(" "));

/* Words that mean close to the same thing. The first word of a group names it. */
const GROUPS = [
  ["scheduling", "scheduler", "schedule", "booking", "appointment", "appointments", "calendar"],
  ["invoice", "invoicing", "invoices", "billing"],
  ["chat", "messaging", "messenger"],
  ["flag", "flags", "toggle", "toggles"],
  ["analytics", "metrics", "statistics", "insights"],
  ["monitoring", "monitor", "uptime", "alerting", "healthcheck", "healthchecks"],
  ["notes", "note", "note-taking", "notetaking", "knowledge base", "wiki"],
  ["resume", "resumes", "cv"],
  ["transcription", "transcribe", "speech-to-text", "speech to text", "speech recognition"],
  ["signature", "signatures", "signing", "esign", "e-signature"],
  ["survey", "surveys", "questionnaire"],
  ["form", "forms"],
  ["password", "passwords", "secrets", "credential"],
  ["bookmark", "bookmarks", "bookmarking", "read it later", "read-it-later"],
  ["shortener", "short link", "short links"],
  ["pdf", "pdfs"],
  ["dashboard", "dashboards"],
  ["kanban", "task board"],
  ["todo", "to-do", "task", "tasks"],
  ["email", "emails", "newsletter", "newsletters", "mailing"],
  ["crm", "customer relationship"],
  ["cms", "content management", "headless cms"],
  ["auth", "authentication", "sso", "identity"],
  ["photo", "photos", "image", "images"],
  ["video", "videos"],
  ["backup", "backups"],
  ["expense", "expenses", "budget", "budgeting"],
  ["recipe", "recipes", "cooking", "meal"],
  ["inventory", "stock management", "warehouse"],
  ["helpdesk", "help desk", "ticketing", "customer support"],
  ["feedback", "feature requests"],
  ["changelog", "release notes"],
  ["documentation", "docs"],
  ["search", "search engine"],
  ["diagram", "diagrams", "whiteboard"],
  ["cron", "cronjob", "cron job"],
];

const BY_WORD = new Map();
for (const g of GROUPS) for (const w of g) BY_WORD.set(w, g);

/* Lists and learning material talk about a thing without doing it. */
const LIST_NAME = /(^|[-_.])(awesome|interview|interviews|tutorial|tutorials|roadmap|cheatsheet|cheatsheets|examples|books|course|courses)([-_.]|$)/i;
const LIST_TEXT = /\b(curated list|awesome list|list of|collection of (resources|links|examples|tutorials)|tutorials?\b.*\bfrom scratch|interview questions|learning path|study plan|cheat ?sheet)\b/i;

const clean = s => String(s || "").toLowerCase().replace(/[^a-z0-9+#.\- ]+/g, " ").replace(/\s+/g, " ").trim();

/* Plain stem: enough to tie "scheduling", "scheduler" and "schedule" together. */
export function stem(word) {
  let w = String(word);
  if (w === "booking" || w === "meeting" || w.length < 5) return w.length === 4 && w.endsWith("s") ? w.slice(0, 3) : w;
  w = w.replace(/(ings|ing|ers|er|ed|es|s)$/, "");
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

const groupFor = w => BY_WORD.get(w) || BY_WORD.get(w.replace(/s$/, "")) || null;

function concept(word) {
  const g = groupFor(word);
  return { word, variants: g ? [word, ...g.filter(v => v !== word)] : [word] };
}

const meaning = id => {
  const n = INTENTS[id];
  return { word: n.name, variants: n.find, intent: n };
};

/* Word endings off, so an idea's "booked" or "crashes" meets the list's "book" and "crash". */
function key(word) {
  let k = word;
  if (k.length > 3 && k.endsWith("s") && !k.endsWith("ss")) k = k.endsWith("ies") && k.length > 4 ? `${k.slice(0, -3)}y` : k.slice(0, -1);
  if (k.length > 4) k = k.replace(/(ing|er|ed)$/, "");
  if (k.length > 3) k = k.replace(/e$/, "");
  return k;
}

/* "a b" = side by side, "a+b" = both somewhere. Returns the word positions used, or null. */
function said(entry, keys) {
  const used = [];
  for (const part of entry.split("+")) {
    const want = part.split(" ").map(key);
    const at = keys.findIndex((_, start) => want.every((w, j) => keys[start + j] === w));
    if (at < 0) return null;
    want.forEach((_, j) => used.push(at + j));
  }
  return used;
}

const vocabulary = n => [...n.say.flatMap(e => e.split(/[+ ]/)), ...n.find.flatMap(f => f.split(" ")), ...n.topics];
/* What a mistyped word may be corrected to: words from the meaning lists, never filler. */
const TARGETS = [...new Set([
  ...Object.values(INTENTS).flatMap(vocabulary),
  ...Object.keys(PRODUCTS).flatMap(p => p.split(" ")),
  ...GROUPS.flat().flatMap(w => w.split(" ")),
])].filter(w => w.length >= 4);
const KNOWN = new Set([...TARGETS, ...SOFT, ...REAL_WORDS, ...STOP].map(key));

/* Edits between two words, a swap of neighbours counting as one. */
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/* One slip in a word of five letters or more (two in nine or more), same first letter, and only
   when a single known word is nearest. */
export function correct(word) {
  if (word.length < 5 || !/^[a-z\-]+$/.test(word) || KNOWN.has(key(word))) return word;
  const most = word.length >= 9 ? 2 : 1;
  let best = most + 1, found = [];
  for (const t of TARGETS) {
    if (t[0] !== word[0] || Math.abs(t.length - word.length) > most) continue;
    const d = distance(word, t);
    if (d > most) continue;
    if (d < best) { best = d; found = [t]; } else if (d === best) found.push(t);
  }
  found.sort((a, b) => a.length - b.length);
  return found.length && found.every(t => key(t) === key(found[0])) ? found[0] : word;
}

/* Product names, longest first, so "google photos" is read before "google". */
const NAMES = Object.keys(PRODUCTS).sort((a, b) => b.length - a.length);

/* A few words, or a sentence, into what it asks for. A named product stands for its kind of software. */
export function parseIdea(input, { fix = true } = {}) {
  const corrected = [];
  const tokens = clean(String(input || "").slice(0, 200)).split(" ")
    .map(t => t.replace(/^[.\-]+|[.\-]+$/g, "")).filter(Boolean)
    .map(t => { const c = fix ? correct(t) : t; if (c !== t) corrected.push([t, c]); return c; });
  const keys = tokens.map(key);
  const like = [], taken = new Set(), hits = new Map();
  const note = (id, used) => {
    const set = hits.get(id) || new Set();
    used.forEach(u => set.add(u));
    hits.set(id, set);
  };

  /* Is the word at this position (and the ones after) offered as the thing to copy? */
  const compared = (at, length) => /(?:^| )like$|(?:alternative|replacement) to$|clone of$|replacement for$/.test(tokens.slice(Math.max(0, at - 2), at).join(" ")) ||
    ["alternative", "clone", "replacement"].includes(tokens[at + length]);

  for (const name of NAMES) {
    const parts = name.split(" ");
    for (let at = 0; at + parts.length <= tokens.length; at++) {
      if (!parts.every((p, j) => !taken.has(at + j) && tokens[at + j] === p)) continue;
      const only = tokens.every((t, j) => (j >= at && j < at + parts.length) || STOP.has(t));
      if (EVERYDAY_NAMES.has(name) && !only && !compared(at, parts.length)) continue;
      const used = parts.map((_, j) => at + j);
      used.forEach(u => taken.add(u));
      /* "slack" or "notion" alone is the product being named; keep it to compare against. */
      if (!like.includes(name)) like.push(name);
      note(PRODUCTS[name], used);
    }
  }
  /* A product we don't know, named as "like X" or "X alternative". */
  tokens.forEach((t, at) => {
    if (taken.has(at) || STOP.has(t) || t.length < 3) return;
    if (compared(at, 1) && !BY_WORD.has(t)) {
      like.push(t);
      taken.add(at);
    }
  });

  for (const [id, n] of Object.entries(INTENTS)) {
    for (const entry of n.say) {
      const used = said(entry, keys);
      if (used && used.every(u => !taken.has(u))) note(id, used);
    }
  }
  /* A meaning that only reuses another one's words is dropped. */
  const found = [...hits].filter(([id, used]) => ![...hits].some(([other, more]) =>
    other !== id && more.size > used.size && [...used].every(u => more.has(u))));
  const own = new Set();
  for (const [id, used] of found) {
    used.forEach(u => taken.add(u));
    vocabulary(INTENTS[id]).forEach(w => own.add(key(w)));
  }

  const rest = [];
  tokens.forEach((w, at) => {
    if (taken.has(at) || w.length < 2 || STOP.has(w) || /^\d+$/.test(w) || own.has(keys[at])) return;
    rest.push({ w, at });
  });
  const hard = rest.filter(r => !SOFT.has(r.w));
  /* Filler only helps rank, as long as something firmer is left to search for. */
  const firm = found.length || hard.length >= 2 ? hard : rest;
  const extras = firm === rest ? [] : rest.filter(r => SOFT.has(r.w)).map(r => r.w);

  const wanted = [
    ...found.map(([id, used]) => ({ at: Math.min(...used), c: meaning(id) })),
    ...firm.map(r => ({ at: r.at, c: concept(r.w) })),
  ].sort((a, b) => a.at - b.at);
  const concepts = [], seen = new Set();
  let dropped = 0;
  for (const { c } of wanted) {
    const g = !c.intent && groupFor(c.word);
    const id = c.intent ? c.word : g ? g[0] : stem(c.word);
    if (seen.has(id)) continue;
    seen.add(id);
    if (concepts.length >= MAX_CONCEPTS) { dropped++; continue; }
    concepts.push(c);
  }
  /* Only a product name given: that name is the idea. */
  const nameOnly = like.length > 0 && !rest.length && found.every(([id]) => like.some(n => PRODUCTS[n] === id));
  if (!concepts.length && like.length) concepts.push(concept(like[0]));
  return { concepts, like, dropped, nameOnly, corrected, extras, words: rest.map(r => r.w) };
}

const BASE = `stars:>=${MIN_STARS}`;
const quote = w => (/[ -]/.test(w) ? `"${w}"` : w);

/* Several wordings and topics, most exact first. */
export function buildQueries({ concepts, like = [] }) {
  if (!concepts.length) return [];
  const meant = concepts.filter(c => c.intent);
  const plain = concepts.filter(c => !c.intent);
  const words = plain.map(c => c.word);
  const out = [], seen = new Set();
  const add = q => { const full = `${q} ${BASE}`; if (q && !seen.has(full) && out.length < MAX_QUERIES) { seen.add(full); out.push(full); } };
  const swapped = (i, n) => plain.map((c, j) => quote(j === i ? c.variants[n] || c.word : c.word)).join(" ");

  for (const name of like.slice(0, 1)) add(`${quote(name)} alternative`);

  if (meant.length) {
    const [main, ...others] = meant.map(c => c.intent);
    const [first, second] = main.find;
    add(`topic:${main.topics[0]}`);
    /* A leftover word narrows one search; the rest look for the kind of software by itself. */
    if (plain.length) {
      add(`${quote(words[0])} ${quote(first)}`);
      add(words.map(quote).join(" "));
    }
    for (const n of others) { add(`topic:${n.topics[0]}`); add(`${quote(first)} ${quote(n.find[0])}`); }
    add(main.find.map(quote).join(" OR "));
    add(`${quote(first)} sort:stars`);
    add(quote(first));
    add(quote(second));
    if (main.topics[1]) add(`topic:${main.topics[1]}`);
    for (const n of others) add(quote(n.find[0]));
    return out;
  }

  add(words.map(quote).join(" "));
  add(`topic:${words.join("-").replace(/[^a-z0-9-]+/g, "-")}`);
  for (let i = 0; i < plain.length; i++) if (plain[i].variants[1]) add(swapped(i, 1));
  add(`${words.map(quote).join(" ")} in:name,description,topics,readme`);
  if (plain.length >= 3) for (let i = plain.length - 1; i >= 0; i--) add(words.filter((_, j) => j !== i).map(quote).join(" "));
  for (let i = 0; i < plain.length; i++) if (plain[i].variants[2]) add(swapped(i, 2));
  if (plain.length === 1) add(`topic:${(plain[0].variants[1] || words[0]).replace(/[^a-z0-9-]+/g, "-")}`);
  return out;
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normal = text => ` ${clean(text).replace(/[-_./]/g, " ").replace(/\s+/g, " ").trim()} `;

/* Every wording of one key idea, with simple word endings, as a regular expression piece. */
function wordings(c) {
  const alts = c.variants.map(v => {
    const parts = clean(v).split(/[ -]+/).filter(Boolean);
    if (!parts.length) return null;
    const last = parts.pop();
    const head = parts.map(p => `${escapeRe(p)} ?`).join("");
    return `${head}${escapeRe(stem(last))}(?:e|s|es|er|ers|ed|ing|ings|ion|ions)?`;
  });
  return `(?:${alts.filter(Boolean).join("|")})`;
}

/* Does the text mention this key idea, in any of its wordings? */
export function mentions(text, c) {
  return new RegExp(` ${wordings(c)} `).test(normal(text));
}

/* The key ideas in the order typed, with at most three other words between neighbours. */
export function asPhrase(text, concepts) {
  if (concepts.length < 2) return false;
  return new RegExp(` ${concepts.map(wordings).join(" (?:\\S+ ){0,3}")} `).test(normal(text));
}

export function licenseKind(repo) {
  const id = repo?.license?.spdx_id || "";
  if (PERMISSIVE.includes(id)) return "permissive";
  if (OTHER_OSI.includes(id)) return "other";
  return id && id !== "NOASSERTION" ? "not_open" : repo?.license ? "unclear" : "none";
}

export function isList(repo) {
  const name = String(repo?.name || "");
  return LIST_NAME.test(name) || LIST_TEXT.test(String(repo?.description || ""));
}

/* Where a repo says it: the first of name, topics or description that carries any of the wordings. */
function where(repo, c) {
  const places = [["name", repo.name], ["topics", (repo.topics || []).join(" ")], ["description", repo.description]];
  for (const [place, text] of places) {
    for (const v of c.variants) if (mentions(text || "", { variants: [v] })) return { term: v, place };
  }
  return null;
}

export function score(repo, parsed) {
  const name = String(repo.name || "");
  const topics = (repo.topics || []).join(" ");
  const description = String(repo.description || "");
  const all = `${name} ${description} ${topics}`;
  const lead = `${name} ${clean(description).split(" ").slice(0, 6).join(" ")}`;
  const liked = (parsed.like || []).filter(n => normal(all).includes(normal(n)));
  /* "A Calendly alternative" says what it is, even when it uses none of our words. */
  const said = normal(all);
  const replaces = liked.filter(n => {
    const p = normal(n).trim();
    return [` ${p} alternative`, ` alternative to ${p} `, ` ${p} clone`, ` clone of ${p} `, ` replacement for ${p} `].some(x => said.includes(x));
  });
  const hit = parsed.concepts.filter(c => mentions(all, c) || (c.intent && replaces.some(n => INTENTS[PRODUCTS[n]] === c.intent)));
  const strong = parsed.concepts.filter(c => mentions(`${name} ${topics}`, c));
  /* The other meaning of a term: "job scheduling" when a booking page was asked for. */
  const asked = new Set(parsed.words || []);
  const off = parsed.concepts.flatMap(c => c.intent?.not || [])
    .find(w => !asked.has(w) && mentions(all, { variants: [w] })) || "";
  /* A meaning counts as what the repo is when it is up front, or spelled out as a full phrase. */
  const anchored = parsed.concepts.filter(c => c.intent).every(c => replaces.some(n => INTENTS[PRODUCTS[n]] === c.intent) ||
    mentions(lead, c) || mentions(topics, c) || c.variants.some(v => / |-/.test(v) && mentions(all, { variants: [v] })));
  const points = parsed.concepts.reduce((sum, c) => sum +
    (mentions(name, c) ? 5 : 0) + (mentions(topics, c) ? 4 : 0) + (mentions(lead, c) ? 3 : 0) + (mentions(description, c) ? 1 : 0), 0);
  const coverage = parsed.concepts.length ? hit.length / parsed.concepts.length : 0;
  /* For ranking, the kind of software matters more than a leftover word of the sentence. */
  const weigh = list => list.reduce((sum, c) => sum + (c.intent ? 3 : 1), 0);
  const weighted = parsed.concepts.length ? weigh(hit) / weigh(parsed.concepts) : 0;
  const phrase = asPhrase(name, parsed.concepts) || asPhrase(description, parsed.concepts) ||
    (repo.topics || []).some(t => asPhrase(t, parsed.concepts));
  const extra = (parsed.extras || []).filter(w => mentions(all, { variants: [w] })).length;
  const why = hit.map(c => {
    const at = where(repo, c);
    return at ? `${c.intent ? `${c.word}: ` : ""}"${at.term}" in the ${at.place}` : c.word;
  });
  for (const n of liked) why.push(replaces.includes(n) ? `calls itself a ${n} alternative` : `names ${n}`);
  if (off) why.push(`ranked lower: also about "${off}"`);
  return {
    hits: hit.map(c => c.word),
    missing: parsed.concepts.filter(c => !hit.includes(c)).map(c => c.word),
    coverage,
    strong: strong.length,
    liked: liked.length,
    phrase,
    anchored,
    off,
    meant: parsed.concepts.some(c => c.intent) && parsed.concepts.every(c => !c.intent || hit.includes(c)),
    why,
    /* Coverage decides first; among equals, evidence and size are weighed together. */
    total: weighted * 100 + points * 1.5 / Math.max(1, parsed.concepts.length) + liked.length * 3 + replaces.length * 10 + (phrase ? 4 : 0) +
      extra * 2 + Math.log10(Math.max(1, repo.stargazers_count || 1)) * 8 - (off ? 25 : 0),
  };
}

/* full = every key idea. close = most of them, or the right kind of software without the rest. */
function fit(s, parsed, named) {
  const total = parsed.concepts.length;
  const meaning = parsed.concepts.some(c => c.intent);
  /* A passing mention is not enough: the words must sit together, or be in the name or topics. */
  if (s.coverage === 1) {
    if (meaning) return !s.off && (s.liked || s.phrase || s.anchored) ? "full" : "close";
    /* One everyday word plus a product we don't know is only met by repos that name the product. */
    if (total === 1 && named && !s.liked) return "close";
    return s.phrase || s.liked || s.strong ? "full" : "close";
  }
  if (s.meant && !s.off && (s.anchored || s.liked)) return "close";
  if (total >= 3 && s.hits.length >= 2 && s.coverage >= 0.6) return "close";
  return null;
}

const rank = (a, b) => b.s.total - a.s.total || b.repo.stargazers_count - a.repo.stargazers_count ||
  String(a.repo.full_name).localeCompare(String(b.repo.full_name));

export function judge(repos, parsed, { includeOther = false } = {}) {
  const out = { matches: [], close: [], unlicensed: [], otherSense: [], lists: 0, otherOsi: 0 };
  for (const repo of repos) {
    if (!repo || (repo.stargazers_count || 0) < MIN_STARS) continue;
    const s = score(repo, parsed);
    const f = fit(s, parsed, !parsed.nameOnly && (parsed.like || []).length > 0);
    if (!f) continue;
    if (isList(repo)) { out.lists++; continue; }
    const kind = licenseKind(repo);
    const item = { repo, s, kind, fit: f };
    /* The other meaning of the word: shown apart, never counted, unless it names the product. */
    if (s.off && !s.liked) out.otherSense.push(item);
    else if (kind === "permissive" || (kind === "other" && includeOther)) (f === "full" ? out.matches : out.close).push(item);
    else {
      if (kind === "other") out.otherOsi++;
      out.unlicensed.push(item);
    }
  }
  for (const list of [out.matches, out.close, out.unlicensed, out.otherSense]) list.sort(rank);
  out.verdict = out.matches.length ? "yes" : out.close.length ? "close" : "no";
  return out;
}

export function searchUrl(q, apiBase = "https://api.github.com") {
  return `${apiBase}/search/repositories?q=${encodeURIComponent(q)}&per_page=${PER_PAGE}`;
}

const keep = r => ({
  full_name: r.full_name,
  name: r.name,
  description: r.description || "",
  topics: r.topics || [],
  stargazers_count: r.stargazers_count,
  license: r.license ? { spdx_id: r.license.spdx_id } : null,
  pushed_at: r.pushed_at,
  archived: Boolean(r.archived),
});

/* Runs the queries one at a time. Stops at GitHub's rate limit and reports what did not run. */
export async function runSearch(queries, { fetchImpl = globalThis.fetch, onProgress, apiBase } = {}) {
  const repos = new Map(), ran = [], failed = [];
  let retryAt = 0;
  for (const q of queries) {
    if (retryAt) { failed.push(q); continue; }
    onProgress?.(ran.length + failed.length + 1, queries.length);
    let res, body;
    try {
      res = await fetchImpl(searchUrl(q, apiBase), { headers: { Accept: "application/vnd.github+json" } });
      body = await res.json();
    } catch {
      failed.push(q);
      continue;
    }
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers?.get("x-ratelimit-reset")) * 1000;
      const after = Number(res.headers?.get("retry-after")) * 1000;
      retryAt = after ? Date.now() + after : reset || Date.now() + 60_000;
      failed.push(q);
      continue;
    }
    if (!res.ok || !Array.isArray(body?.items)) { failed.push(q); continue; }
    ran.push(q);
    for (const r of body.items) if (r?.full_name && !r.private && !r.fork) repos.set(r.full_name, keep(r));
  }
  return { repos: [...repos.values()], ran, failed, retryAt };
}

/* A "no" is only honest when the searches actually ran. */
export function verdictFor(judged, search) {
  if (judged.verdict === "yes") return "yes";
  if (search.failed.length) return "unfinished";
  return judged.verdict;
}
