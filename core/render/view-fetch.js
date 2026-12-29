/* How the public /view page loads a repo picture: browser cache → published data.json → lookup Worker. */

export const BROWSER_CACHE_TTL_MS = 60 * 60 * 1000;

export function pagesDataUrl(owner, repo) {
  return `https://${encodeURIComponent(owner)}.github.io/${encodeURIComponent(repo)}/data.json`;
}

export function lookupUrlFor(lookupBase, slug) {
  const base = String(lookupBase || "").replace(/\/+$/, "");
  return `${base}/lookup?repo=${encodeURIComponent(slug)}`;
}

export function cacheKey(slug) {
  return `shipsong:view:${slug}`;
}

export function readBrowserCache(store, slug, now = Date.now()) {
  if (!store) return null;
  try {
    const raw = store.getItem(cacheKey(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.at || !parsed.data) return null;
    if (now - parsed.at > BROWSER_CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeBrowserCache(store, slug, data, now = Date.now()) {
  if (!store) return;
  try {
    store.setItem(cacheKey(slug), JSON.stringify({ at: now, data }));
  } catch { /* quota or private mode — ignore */ }
}

function looksLikeView(j) {
  return j && Array.isArray(j.shapes) && Array.isArray(j.rows) && j.repo;
}

export async function fetchPublishedData(owner, repo, fetchImpl = globalThis.fetch) {
  const url = pagesDataUrl(owner, repo);
  let res;
  try {
    res = await fetchImpl(url, { cache: "no-store" });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const j = await res.json().catch(() => null);
  return looksLikeView(j) ? j : null;
}

export async function fetchLookupData(lookupBase, slug, fetchImpl = globalThis.fetch) {
  if (!String(lookupBase || "").trim()) {
    return {
      ok: false,
      error: "offline",
      message: "The lookup service isn't set up yet for this site.",
    };
  }
  const url = lookupUrlFor(lookupBase, slug);
  let res;
  try {
    res = await fetchImpl(url, { cache: "no-store" });
  } catch {
    return { ok: false, error: "offline", message: "The lookup service couldn't be reached. Check your connection and try again." };
  }
  const j = await res.json().catch(() => ({}));
  if (res.ok && looksLikeView(j)) return { ok: true, data: j, source: "lookup" };
  const error = j.error || (res.status === 429 ? "busy" : "not_found");
  const message = j.message || defaultMessage(error);
  return { ok: false, error, message, status: res.status };
}

export function defaultMessage(error) {
  switch (error) {
    case "bad_url":
      return "Paste a link that looks exactly like github.com/owner/repo.";
    case "not_found":
      return "We couldn't find that public repo.";
    case "private":
      return "That repo looks private. This viewer only draws public repos.";
    case "busy":
      return "The lookup service is busy today. Try again after midnight UTC.";
    case "visitor_limit":
      return "You've looked up too many repos from this network in the last hour. Try again in a bit.";
    default:
      return "Something went wrong loading that picture.";
  }
}

/* Returns { ok, data, source } or { ok:false, error, message }. */
export async function loadRepoPicture({
  owner,
  repo,
  lookupBase,
  store = null,
  fetchImpl = globalThis.fetch,
  now = Date.now(),
} = {}) {
  const slug = `${owner}/${repo}`;
  const cached = readBrowserCache(store, slug, now);
  if (cached) return { ok: true, data: cached, source: "browser_cache" };

  const published = await fetchPublishedData(owner, repo, fetchImpl);
  if (published) {
    writeBrowserCache(store, slug, published, now);
    return { ok: true, data: published, source: "pages" };
  }

  const looked = await fetchLookupData(lookupBase, slug, fetchImpl);
  if (looked.ok) {
    writeBrowserCache(store, slug, looked.data, now);
    return { ok: true, data: looked.data, source: "lookup" };
  }
  return looked;
}
