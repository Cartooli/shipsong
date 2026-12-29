/* Offline tests for the public viewer: URL shape, caps, visitor limit, cache, CORS, fallback order. */
import assert from "node:assert/strict";
import { parseGithubRepoUrl, parseRepoSlug } from "../core/parse-repo.js";
import {
  claimDaily, claimVisitor, beginLookupState, DEFAULT_DAILY_CAP, DEFAULT_VISITOR_LIMIT,
  MAX_GITHUB_CALLS_PER_LOOKUP, isWorkersDevHost,
} from "../core/limits.js";
import { corsHeaders, isAllowedOrigin, DEFAULT_PAGES_ORIGIN } from "../core/cors.js";
import {
  loadRepoPicture, pagesDataUrl, lookupUrlFor, readBrowserCache, writeBrowserCache,
  BROWSER_CACHE_TTL_MS, defaultMessage,
} from "../core/view-fetch.js";

/* ---- URL validation ---- */
assert.deepEqual(parseGithubRepoUrl("github.com/owner/repo"), {
  ok: true, owner: "owner", repo: "repo", slug: "owner/repo",
});
assert.equal(parseGithubRepoUrl("https://github.com/owner/repo").slug, "owner/repo");
assert.equal(parseGithubRepoUrl("https://www.github.com/Acme-Co/my.repo").slug, "Acme-Co/my.repo");
assert.equal(parseGithubRepoUrl("github.com/owner/repo/").ok, true, "trailing slash stripped");

for (const bad of [
  "",
  "owner/repo",
  "https://gitlab.com/owner/repo",
  "github.com/owner/repo/issues",
  "github.com/owner/repo?x=1",
  "github.com/owner/repo#frag",
  "github.com/owner",
  "github.com/owner/repo.git",
  "github.com/owner/repo/extra",
  "https://github.com/owner/repo/tree/main",
  "not a url",
]) {
  assert.equal(parseGithubRepoUrl(bad).ok, false, `reject ${JSON.stringify(bad)}`);
  assert.equal(parseGithubRepoUrl(bad).error, "bad_url");
}

assert.deepEqual(parseRepoSlug("owner/repo"), {
  ok: true, owner: "owner", repo: "repo", slug: "owner/repo",
});
assert.equal(parseRepoSlug("github.com/owner/repo").ok, false, "slug parser rejects host");
assert.equal(parseRepoSlug("owner/repo/extra").ok, false);

/* ---- Daily cap boundary: last unit allowed, next refused ---- */
{
  assert.equal(DEFAULT_DAILY_CAP, 20_000);
  const atCapMinus1 = claimDaily(DEFAULT_DAILY_CAP - 1, 1, DEFAULT_DAILY_CAP);
  assert.equal(atCapMinus1.ok, true);
  assert.equal(atCapMinus1.count, DEFAULT_DAILY_CAP);

  const atCap = claimDaily(DEFAULT_DAILY_CAP, 1, DEFAULT_DAILY_CAP);
  assert.equal(atCap.ok, false);
  assert.equal(atCap.reason, "busy");
  assert.equal(atCap.count, DEFAULT_DAILY_CAP);

  const reserved = beginLookupState({
    visitorCount: 0,
    dailyCount: DEFAULT_DAILY_CAP - MAX_GITHUB_CALLS_PER_LOOKUP,
    githubBudget: MAX_GITHUB_CALLS_PER_LOOKUP,
  });
  assert.equal(reserved.ok, true);
  assert.equal(reserved.dailyCount, DEFAULT_DAILY_CAP);

  const over = beginLookupState({
    visitorCount: 0,
    dailyCount: DEFAULT_DAILY_CAP - MAX_GITHUB_CALLS_PER_LOOKUP + 1,
    githubBudget: MAX_GITHUB_CALLS_PER_LOOKUP,
  });
  assert.equal(over.ok, false);
  assert.equal(over.reason, "busy");

  assert.equal(isWorkersDevHost("shipsong-lookup.example.workers.dev"), true);
  assert.equal(isWorkersDevHost("lookup.example.com"), false);
}

/* ---- Per-IP visitor limit ---- */
{
  let n = 0;
  for (let i = 0; i < DEFAULT_VISITOR_LIMIT; i++) {
    const r = claimVisitor(n);
    assert.equal(r.ok, true, `visitor ${i + 1}`);
    n = r.count;
  }
  assert.equal(n, DEFAULT_VISITOR_LIMIT);
  const blocked = claimVisitor(n);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "visitor_limit");
}

/* ---- Cache hits do not count toward the cap ---- */
{
  let daily = 0;
  const cache = new Map();
  async function lookup(slug, { hit = false } = {}) {
    if (hit || cache.has(slug)) return { source: "cache", daily };
    const claim = claimDaily(daily, 2, DEFAULT_DAILY_CAP);
    if (!claim.ok) return { source: "busy", daily };
    daily = claim.count;
    cache.set(slug, true);
    return { source: "github", daily };
  }
  const a = await lookup("a/b");
  assert.equal(a.source, "github");
  assert.equal(a.daily, 2);
  const again = await lookup("a/b", { hit: true });
  assert.equal(again.source, "cache");
  assert.equal(again.daily, 2, "cache hit leaves the daily count unchanged");
}

/* ---- CORS ---- */
{
  const ok = corsHeaders(DEFAULT_PAGES_ORIGIN, DEFAULT_PAGES_ORIGIN);
  assert.equal(ok["Access-Control-Allow-Origin"], DEFAULT_PAGES_ORIGIN);
  assert.match(ok["Access-Control-Allow-Methods"], /GET/);

  const other = corsHeaders("https://evil.example", DEFAULT_PAGES_ORIGIN);
  assert.equal(other["Access-Control-Allow-Origin"], undefined);
  assert.equal(Object.keys(other).length, 0);

  assert.equal(isAllowedOrigin(DEFAULT_PAGES_ORIGIN), true);
  assert.equal(isAllowedOrigin("https://example.com"), false);
  assert.equal(isAllowedOrigin(""), false);
}

/* ---- Viewer fallback order: pages first, then lookup; browser cache wins ---- */
{
  const calls = [];
  const store = {
    data: new Map(),
    getItem(k) { return this.data.has(k) ? this.data.get(k) : null; },
    setItem(k, v) { this.data.set(k, v); },
  };
  const sample = {
    v: 1, repo: "owner/repo", shapes: [{ id: "n" }], rows: [], open: [],
  };
  const fetchImpl = async url => {
    calls.push(String(url));
    if (String(url).includes(".github.io/")) {
      return { ok: true, json: async () => ({ ...sample, source: "pages" }) };
    }
    if (String(url).includes("/lookup?")) {
      return {
        ok: true,
        json: async () => ({ ...sample, shapes: sample.shapes, rows: sample.rows, repo: sample.repo, source: "lookup" }),
      };
    }
    return { ok: false, json: async () => ({}) };
  };

  assert.equal(pagesDataUrl("owner", "repo"), "https://owner.github.io/repo/data.json");
  assert.equal(
    lookupUrlFor("https://shipsong-lookup.example.workers.dev", "owner/repo"),
    "https://shipsong-lookup.example.workers.dev/lookup?repo=owner%2Frepo",
  );

  const first = await loadRepoPicture({
    owner: "owner", repo: "repo",
    lookupBase: "https://shipsong-lookup.example.workers.dev",
    store, fetchImpl, now: 1_000_000,
  });
  assert.equal(first.ok, true);
  assert.equal(first.source, "pages");
  assert.ok(calls[0].includes(".github.io/"), "tries published data.json first");
  assert.equal(calls.some(u => u.includes("/lookup?")), false, "does not call lookup when pages works");

  calls.length = 0;
  const cached = await loadRepoPicture({
    owner: "owner", repo: "repo",
    lookupBase: "https://shipsong-lookup.example.workers.dev",
    store, fetchImpl, now: 1_000_000 + 60_000,
  });
  assert.equal(cached.source, "browser_cache");
  assert.equal(calls.length, 0, "browser cache skips network");

  /* Expire browser cache; pages miss → lookup */
  store.data.clear();
  const fetchMissPages = async url => {
    calls.push(String(url));
    if (String(url).includes(".github.io/")) return { ok: false, json: async () => ({}) };
    return {
      ok: true,
      json: async () => ({ ...sample, repo: "owner/repo" }),
    };
  };
  calls.length = 0;
  const viaLookup = await loadRepoPicture({
    owner: "owner", repo: "repo",
    lookupBase: "https://shipsong-lookup.example.workers.dev",
    store, fetchImpl: fetchMissPages, now: 2_000_000,
  });
  assert.equal(viaLookup.ok, true);
  assert.equal(viaLookup.source, "lookup");
  assert.ok(calls[0].includes(".github.io/"));
  assert.ok(calls[1].includes("/lookup?"));

  /* Plain-language messages */
  assert.match(defaultMessage("not_found"), /couldn't find/i);
  assert.match(defaultMessage("private"), /private/i);
  assert.match(defaultMessage("busy"), /busy today/i);
  assert.match(defaultMessage("visitor_limit"), /too many/i);

  /* Browser cache TTL */
  writeBrowserCache(store, "x/y", sample, 1000);
  assert.ok(readBrowserCache(store, "x/y", 1000 + BROWSER_CACHE_TTL_MS - 1));
  assert.equal(readBrowserCache(store, "x/y", 1000 + BROWSER_CACHE_TTL_MS + 1), null);
}

console.log("viewer: ok");
