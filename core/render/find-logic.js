/* "Is there already a public repo for this?" Pure rules plus the GitHub search calls.
   Runs in the visitor's browser against GitHub's public search API: no token, no server.
   Relevance is judged by matching the idea's key words (and close words) against each
   repo's name, description and topics. It does not understand meaning, so the page says so. */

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

/* A few words, or a sentence, into the key ideas. "like Calendly" becomes a nice-to-have, not a must. */
export function parseIdea(input) {
  const raw = clean(String(input || "").slice(0, 200));
  const like = [];
  let text = raw.replace(/\b(?:like|alternative to|clone of|replacement for)\s+([a-z0-9.\-]{3,})/g, (all, name) => {
    if (STOP.has(name)) return all;
    like.push(name);
    return " ";
  });
  text = text.replace(/\b([a-z0-9.\-]{3,})\s+(?:alternative|clone|replacement)\b/g, (all, name) => {
    if (STOP.has(name) || BY_WORD.has(name)) return all;
    like.push(name);
    return " ";
  });
  const concepts = [], seen = new Set();
  let dropped = 0;
  for (const word of text.split(" ")) {
    const w = word.replace(/^[.\-]+|[.\-]+$/g, "");
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue;
    const g = groupFor(w);
    const key = g ? g[0] : stem(w);
    if (seen.has(key)) continue;
    seen.add(key);
    if (concepts.length >= MAX_CONCEPTS) { dropped++; continue; }
    concepts.push(concept(w));
  }
  /* Only a product name given: that name is the idea. */
  const nameOnly = !concepts.length && like.length > 0;
  if (nameOnly) concepts.push(concept(like[0]));
  return { concepts, like, dropped, nameOnly };
}

const BASE = `stars:>=${MIN_STARS}`;
const quote = w => (/[ -]/.test(w) ? `"${w}"` : w);

/* Several wordings and topics, most exact first. */
export function buildQueries({ concepts, like = [] }) {
  if (!concepts.length) return [];
  const words = concepts.map(c => c.word);
  const out = [], seen = new Set();
  const add = q => { const full = `${q} ${BASE}`; if (q && !seen.has(full) && out.length < MAX_QUERIES) { seen.add(full); out.push(full); } };
  const swapped = (i, n) => concepts.map((c, j) => quote(j === i ? c.variants[n] || c.word : c.word)).join(" ");

  for (const name of like.slice(0, 1)) add(`${name} alternative`);
  add(words.map(quote).join(" "));
  add(`topic:${words.join("-").replace(/[^a-z0-9-]+/g, "-")}`);
  for (let i = 0; i < concepts.length; i++) if (concepts[i].variants[1]) add(swapped(i, 1));
  add(`${words.map(quote).join(" ")} in:name,description,topics,readme`);
  if (concepts.length >= 3) for (let i = concepts.length - 1; i >= 0; i--) add(words.filter((_, j) => j !== i).map(quote).join(" "));
  for (let i = 0; i < concepts.length; i++) if (concepts[i].variants[2]) add(swapped(i, 2));
  if (concepts.length === 1) add(`topic:${(concepts[0].variants[1] || words[0]).replace(/[^a-z0-9-]+/g, "-")}`);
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

export function score(repo, parsed) {
  const name = String(repo.name || "");
  const topics = (repo.topics || []).join(" ");
  const all = `${name} ${repo.description || ""} ${topics}`;
  const hit = parsed.concepts.filter(c => mentions(all, c));
  const strong = parsed.concepts.filter(c => mentions(`${name} ${topics}`, c));
  const liked = (parsed.like || []).filter(n => clean(all).includes(n));
  return {
    hits: hit.map(c => c.word),
    missing: parsed.concepts.filter(c => !hit.includes(c)).map(c => c.word),
    coverage: parsed.concepts.length ? hit.length / parsed.concepts.length : 0,
    strong: strong.length,
    liked: liked.length,
    /* Named for it, or the description opens with it: more likely to be what the repo is. */
    lead: parsed.concepts.some(c => mentions(`${name} ${clean(repo.description).split(" ").slice(0, 3).join(" ")}`, c)) ? 1 : 0,
    phrase: asPhrase(name, parsed.concepts) || asPhrase(repo.description || "", parsed.concepts) ||
      (repo.topics || []).some(t => asPhrase(t, parsed.concepts)),
  };
}

/* full = every key idea. close = most of them (needs three or more key ideas to mean anything). */
function fit(s, total, named) {
  /* A passing mention is not enough: the words must sit together, or be in the name or topics. */
  if (s.coverage === 1) {
    /* One everyday word plus a product name ("scheduling like Calendly") is only met by repos that name the product. */
    if (total === 1 && named && !s.liked) return "close";
    return s.phrase || s.liked || s.strong ? "full" : "close";
  }
  if (total >= 3 && s.hits.length >= 2 && s.coverage >= 0.6) return "close";
  return null;
}

const rank = (a, b) =>
  b.s.coverage - a.s.coverage || b.s.liked - a.s.liked || b.s.phrase - a.s.phrase || b.s.lead - a.s.lead || b.s.strong - a.s.strong || b.repo.stargazers_count - a.repo.stargazers_count;

export function judge(repos, parsed, { includeOther = false } = {}) {
  const out = { matches: [], close: [], unlicensed: [], lists: 0, otherOsi: 0 };
  const total = parsed.concepts.length;
  for (const repo of repos) {
    if (!repo || (repo.stargazers_count || 0) < MIN_STARS) continue;
    const s = score(repo, parsed);
    const f = fit(s, total, !parsed.nameOnly && (parsed.like || []).length > 0);
    if (!f) continue;
    if (isList(repo)) { out.lists++; continue; }
    const kind = licenseKind(repo);
    const item = { repo, s, kind };
    if (kind === "permissive" || (kind === "other" && includeOther)) (f === "full" ? out.matches : out.close).push(item);
    else {
      if (kind === "other") out.otherOsi++;
      out.unlicensed.push(item);
    }
  }
  for (const list of [out.matches, out.close, out.unlicensed]) list.sort(rank);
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
