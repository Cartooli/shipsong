/* The /find page: type an idea, search public GitHub from this browser, show a verdict.
   Repo names and descriptions are untrusted, so everything is written as text, never as markup. */
import { parseIdea, buildQueries, runSearch, judge, verdictFor } from "../find-logic.js";

const $ = s => document.querySelector(s);
const TTL = 60 * 60 * 1000;
let last = null;
let busy = false;

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
}

const repoPath = n => n.split("/").map(encodeURIComponent).join("/");
const link = (href, text) => el("a", { href, textContent: text, target: "_blank", rel: "noopener noreferrer" });
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const day = d => {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? "unknown" : t.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
};

/* What the idea was taken to mean, so a wrong reading is visible before the verdict is trusted. */
function reading(parsed) {
  const meant = parsed.concepts.filter(c => c.intent).map(c => `${c.word} (${c.variants.slice(0, 3).join(", ")})`);
  const plain = parsed.concepts.filter(c => !c.intent).map(c => c.word);
  const extra = parsed.like.length && !parsed.nameOnly ? `, compared with ${parsed.like.join(", ")}` : "";
  return `Looked for: ${[...meant, ...plain].join("; ")}${extra}.${parsed.dropped ? " Extra words were left out." : ""}`;
}

function spelling(parsed, idea) {
  if (!parsed.corrected.length) return null;
  const said = parsed.corrected.map(([from, to]) => `"${from}" as "${to}"`).join(", ");
  return el("p", { className: "small" }, `Read ${said}. `,
    el("button", { type: "button", className: "plain", textContent: "Use my spelling", onclick: () => check(idea, true) }));
}

function card({ repo, s }) {
  const lic = repo.license?.spdx_id;
  return el("article", { className: "repo" },
    el("h3", {}, link(`https://github.com/${repoPath(repo.full_name)}`, repo.full_name)),
    el("p", { textContent: repo.description || "No description." }),
    el("div", { className: "meta" },
      el("span", { textContent: `${repo.stargazers_count.toLocaleString("en-US")} stars` }),
      el("span", { textContent: !lic ? "No license file" : lic === "NOASSERTION" ? "License unclear" : lic }),
      el("span", { textContent: `Last push ${day(repo.pushed_at)}` }),
      repo.archived ? el("span", { textContent: "Archived" }) : null,
      el("a", { href: `../view/?repo=${encodeURIComponent(repo.full_name)}`, textContent: "See what it shipped" })),
    s.why.length ? el("p", { className: "small", textContent: `Why it's here: ${s.why.join("; ")}` }) : null,
    s.missing.length ? el("p", { className: "small", textContent: `Doesn't mention: ${s.missing.join(", ")}` }) : null);
}

function group(title, list, limit) {
  if (!list.length) return [];
  const out = [el("h2", { className: "group", textContent: title }), ...list.slice(0, limit).map(card)];
  if (list.length > limit) out.push(el("details", {}, el("summary", { textContent: `${list.length - limit} more` }), ...list.slice(limit).map(card)));
  return out;
}

function headline(verdict, j, search) {
  const partial = search.failed.length
    ? `Only ${search.ran.length} of ${search.ran.length + search.failed.length} searches ran, so there may be more. Check again in a minute.`
    : "";
  const outside = j.unlicensed.length
    ? `${count(j.unlicensed.length, "related repo is", "related repos are")} listed below but not counted, because of the license.`
    : "";
  if (verdict === "yes") return ["Yes, it looks like it exists", `${count(j.matches.length, "repo matches", "repos match")} your words. ${outside} ${partial}`];
  if (verdict === "unfinished") {
    const wait = Math.max(0, Math.ceil((search.retryAt - Date.now()) / 1000));
    const why = search.retryAt
      ? `GitHub allows about 10 searches a minute from one network. Try again in ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait || 60} seconds`}.`
      : "GitHub couldn't be reached for some searches. Try again.";
    return ["Couldn't finish checking", `${search.ran.length} of ${search.ran.length + search.failed.length} searches ran. ${why} This is not a "no".`];
  }
  if (verdict === "close") return ["Partly", `Nothing matches all of it, but ${count(j.close.length, "repo comes", "repos come")} close. ${outside}`];
  if (j.unlicensed.some(x => x.fit === "full")) return ["It exists, but check the license", `Nothing under the licenses counted here does all of it. ${outside} ${partial}`];
  return ["No close match found", `None of the ${count(search.ran.length, "search", "searches")} turned up a counted repo that does this. ${outside}`];
}

function render() {
  if (!last) return;
  const { parsed, search, idea } = last;
  const j = judge(search.repos, parsed, { includeOther: $("#other").checked });
  const verdict = verdictFor(j, search);
  const [title, text] = headline(verdict, j, search);
  const out = $("#out");
  /* replaceChildren would print an absent part as the word "null". */
  out.replaceChildren(...[
    el("section", { className: "verdict" },
      el("h2", { textContent: title }),
      el("p", { textContent: text.trim() }),
      el("p", { className: "small", textContent: reading(parsed) }),
      spelling(parsed, idea),
      parsed.like.length && !parsed.concepts.some(c => c.intent)
        ? el("p", { className: "small", textContent: "Many projects don't name the product they replace. Also try what it does, such as \"appointment booking\"." }) : null),
    ...group("Matches", j.matches, 8),
    ...group("Close, not the whole thing", j.close, 5),
    ...group("Not counted: license", j.unlicensed, 4),
    j.otherSense.length ? el("details", {},
      el("summary", { textContent: `Probably a different thing (${j.otherSense.length})` }),
      ...j.otherSense.slice(0, 8).map(card)) : null,
    el("details", { open: verdict === "no" },
      el("summary", { textContent: "What was searched" }),
      el("p", { className: "small", textContent: `Public repos with 1,000+ stars, forks left out. ${j.lists ? `${count(j.lists, "list or tutorial", "lists and tutorials")} skipped.` : ""}` }),
      el("ul", {}, ...search.ran.map(q => el("li", {}, link(`https://github.com/search?type=repositories&q=${encodeURIComponent(q)}`, q))),
        ...search.failed.map(q => el("li", { textContent: `${q} (did not run)` }))))].filter(Boolean));
}

function cached(key) {
  try {
    const hit = JSON.parse(sessionStorage.getItem(key));
    return hit && Date.now() - hit.at < TTL ? hit.search : null;
  } catch { return null; }
}

async function check(idea, exact = false) {
  if (busy) return;
  const parsed = parseIdea(idea, { fix: !exact });
  const queries = buildQueries(parsed);
  const status = $("#status");
  if (!queries.length) {
    last = null;
    $("#out").replaceChildren();
    status.textContent = "Add a word or two about what it does.";
    return;
  }
  busy = true;
  $("#go").disabled = true;
  $("#out").replaceChildren();
  const url = new URLSearchParams({ q: idea });
  if ($("#other").checked) url.set("other", "1");
  if (exact) url.set("exact", "1");
  history.replaceState(null, "", `?${url}`);
  const key = `shipsong:find:${queries.join("|")}`;
  try {
    let search = cached(key);
    if (!search) {
      search = await runSearch(queries, { onProgress: (i, n) => { status.textContent = `Searching GitHub, ${i} of ${n}.`; } });
      if (!search.failed.length) try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), search })); } catch { /* full or private */ }
    }
    last = { parsed, search, idea };
    status.textContent = "";
    render();
  } catch {
    status.textContent = "Something went wrong. Try again.";
  } finally {
    busy = false;
    $("#go").disabled = false;
  }
}

$("#findForm").onsubmit = e => { e.preventDefault(); check($("#idea").value.trim()); };
$("#other").onchange = render;

const params = new URLSearchParams(location.search);
$("#other").checked = params.get("other") === "1";
const q = (params.get("q") || "").slice(0, 200);
if (q) { $("#idea").value = q; check(q, params.get("exact") === "1"); } else $("#idea").focus();
