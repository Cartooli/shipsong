/* Shipsong public-repo lookup Worker.
   Reads public GitHub repos only (GITHUB_READ_TOKEN, no scopes), shapes through shared core,
   caps cost with one Durable Object RPC per lookup, and uses Cache API only off workers.dev. */
import { buildReport } from "../../core/read-github.mjs";
import { parseRepoSlug } from "../../core/parse-repo.js";
import { corsHeaders, DEFAULT_PAGES_ORIGIN } from "../../core/cors.js";
import {
  DEFAULT_DAILY_CAP, DEFAULT_VISITOR_LIMIT, MAX_GITHUB_CALLS_PER_LOOKUP,
  MAX_LIST_PAGES, isWorkersDevHost, createRefusalMemory,
} from "../../core/limits.js";
import { LookupLimits } from "./limits-do.js";

export { LookupLimits };

const CACHE_TTL_SECONDS = 3600;
const CACHE_PREFIX = "https://shipsong-lookup.cache/repo/";

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function errorBody(error, message) {
  return { error, message };
}

function cacheKeyUrl(slug) {
  return CACHE_PREFIX + slug.toLowerCase();
}

function canUseCacheApi(request) {
  /* Cache API is reliable on custom domains; on *.workers.dev it often does nothing. */
  try {
    return !isWorkersDevHost(new URL(request.url).hostname);
  } catch {
    return false;
  }
}

async function matchCache(slug, enabled) {
  if (!enabled) return null;
  try {
    return await caches.default.match(new Request(cacheKeyUrl(slug)));
  } catch {
    return null;
  }
}

async function putCache(slug, response, ctx, enabled) {
  if (!enabled) return response;
  try {
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", `public, max-age=${CACHE_TTL_SECONDS}`);
    headers.set("Content-Type", "application/json; charset=utf-8");
    const stored = new Response(response.body, { status: response.status, headers });
    ctx.waitUntil(caches.default.put(new Request(cacheKeyUrl(slug)), stored.clone()));
    return stored;
  } catch {
    return response;
  }
}

/* Per isolate and best effort: a refusal stays true until its UTC hour or day ends,
   so repeats can be answered without another Durable Object request. */
const refusals = createRefusalMemory();

function limitsStub(env) {
  return env.LIMITS.get(env.LIMITS.idFromName("shipsong-limits"));
}

function visitorIp(request) {
  return request.headers.get("CF-Connecting-IP")
    || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim()
    || "unknown";
}

function classifyGithubError(err) {
  const msg = String(err?.message || err);
  if (err?.code === "busy" || err?.code === "page_cap" || /busy|page_cap/.test(msg)) {
    return { error: "busy", message: "The lookup service is busy today. Try again after midnight UTC.", status: 429 };
  }
  if (/\b429\b/.test(msg) || /rate limit/i.test(msg) || /API rate limit/i.test(msg)) {
    return { error: "busy", message: "The lookup service is busy today. Try again after midnight UTC.", status: 429 };
  }
  if (/\b403\b/.test(msg) && /rate limit|secondary rate/i.test(msg)) {
    return { error: "busy", message: "The lookup service is busy today. Try again after midnight UTC.", status: 429 };
  }
  if (/\b403\b/.test(msg)) {
    return { error: "private", message: "That repo looks private. This viewer only draws public repos.", status: 403 };
  }
  return { error: "not_found", message: "We couldn't find that public repo.", status: 404 };
}

async function handleLookup(request, env, ctx) {
  const url = new URL(request.url);
  const use = parseRepoSlug(url.searchParams.get("repo") || "");
  if (!use.ok) {
    return json(errorBody("bad_url", use.message), 400);
  }

  const { slug } = use;
  const useCache = canUseCacheApi(request);
  const cached = await matchCache(slug, useCache);
  if (cached) return new Response(cached.body, cached);

  const token = env.GITHUB_READ_TOKEN;
  if (!token) {
    return json(errorBody("misconfigured", "The lookup service is not ready yet."), 503);
  }

  const ip = visitorIp(request);
  const cap = Number(env.DAILY_LOOKUP_CAP) || DEFAULT_DAILY_CAP;
  const remembered = refusals.get(ip);
  const started = remembered ? { ok: false, reason: remembered } : await limitsStub(env).beginLookup({
    ip,
    githubBudget: MAX_GITHUB_CALLS_PER_LOOKUP,
    dailyCap: cap,
    visitorLimit: DEFAULT_VISITOR_LIMIT,
  });
  if (!started.ok) {
    if (!remembered) refusals.remember(started.reason, ip);
    if (started.reason === "visitor_limit") {
      return json(errorBody(
        "visitor_limit",
        "You've looked up too many repos from this network in the last hour. Try again in a bit.",
      ), 429);
    }
    return json(errorBody(
      "busy",
      "The lookup service is busy today. Try again after midnight UTC.",
    ), 429);
  }

  let left = started.githubBudget;
  let githubCalls = 0;
  const countingFetch = async (input, init) => {
    if (left < 1) {
      const err = new Error("page_cap");
      err.code = "page_cap";
      throw err;
    }
    left -= 1;
    githubCalls += 1;
    return fetch(input, init);
  };

  try {
    const report = await buildReport({
      token,
      repo: slug,
      fetchImpl: countingFetch,
      withChecks: false,
      maxListPages: MAX_LIST_PAGES,
      apiBase: env.GITHUB_API_BASE || "https://api.github.com",
      rateLimitMode: "fail",
    });
    const response = new Response(JSON.stringify(report), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": useCache ? `public, max-age=${CACHE_TTL_SECONDS}` : "no-store",
        "X-Shipsong-Lookups": String(githubCalls),
      },
    });
    return putCache(slug, response, ctx, useCache);
  } catch (err) {
    const mapped = classifyGithubError(err);
    return json(errorBody(mapped.error, mapped.message), mapped.status);
  }
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.PAGES_ORIGIN || DEFAULT_PAGES_ORIGIN;
    const cors = corsHeaders(origin, allowed);

    if (request.method === "OPTIONS") {
      if (!cors["Access-Control-Allow-Origin"]) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: { ...cors, "Access-Control-Max-Age": "86400" },
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return json(errorBody("bad_method", "Use GET."), 405, cors);
    }

    const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    if (path === "/" || path === "/health") {
      return json({ ok: true, service: "shipsong-lookup" }, 200, cors);
    }
    if (path !== "/lookup") {
      return json(errorBody("not_found", "Unknown path."), 404, cors);
    }

    const result = await handleLookup(request, env, ctx);
    const headers = new Headers(result.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(result.body, { status: result.status, headers });
  },
};
