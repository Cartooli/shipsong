/* Shipsong public-repo lookup Worker.
   Reads public GitHub repos only (GITHUB_READ_TOKEN, no scopes), shapes through shared core,
   caches each repo for one hour, and caps GitHub-bound lookups with a Durable Object. */
import { buildReport } from "../../core/read-github.mjs";
import { parseRepoSlug } from "../../core/parse-repo.js";
import { corsHeaders, DEFAULT_PAGES_ORIGIN } from "../../core/cors.js";
import { DEFAULT_DAILY_CAP, DEFAULT_VISITOR_LIMIT } from "../../core/limits.js";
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

async function matchCache(slug) {
  try {
    return await caches.default.match(new Request(cacheKeyUrl(slug)));
  } catch {
    return null;
  }
}

async function putCache(slug, response, ctx) {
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

function limitsStub(env) {
  return env.LIMITS.get(env.LIMITS.idFromName("shipsong-limits"));
}

function visitorIp(request) {
  return request.headers.get("CF-Connecting-IP")
    || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim()
    || "unknown";
}

async function handleLookup(request, env, ctx) {
  const url = new URL(request.url);
  const use = parseRepoSlug(url.searchParams.get("repo") || "");
  if (!use.ok) {
    return json(errorBody("bad_url", use.message), 400);
  }

  const { slug } = use;
  const cached = await matchCache(slug);
  if (cached) return new Response(cached.body, cached);

  const limits = limitsStub(env);
  const visitor = await limits.claimVisitorLookup(visitorIp(request), DEFAULT_VISITOR_LIMIT);
  if (!visitor.ok) {
    return json(errorBody(
      "visitor_limit",
      "You've looked up too many repos from this network in the last hour. Try again in a bit.",
    ), 429);
  }

  const cap = Number(env.DAILY_LOOKUP_CAP) || DEFAULT_DAILY_CAP;
  const token = env.GITHUB_READ_TOKEN;
  if (!token) {
    return json(errorBody("misconfigured", "The lookup service is not ready yet."), 503);
  }

  let githubCalls = 0;
  const countingFetch = async (input, init) => {
    const claim = await limits.claimGitHubLookups(1, cap);
    if (!claim.ok) {
      const err = new Error("busy");
      err.code = "busy";
      throw err;
    }
    githubCalls += 1;
    return fetch(input, init);
  };

  try {
    const report = await buildReport({
      token,
      repo: slug,
      fetchImpl: countingFetch,
      withChecks: false,
    });
    const response = new Response(JSON.stringify(report), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
        "X-Shipsong-Lookups": String(githubCalls),
      },
    });
    return putCache(slug, response, ctx);
  } catch (err) {
    if (err?.code === "busy" || err?.message === "busy") {
      return json(errorBody(
        "busy",
        "The lookup service is busy today. Try again after midnight UTC.",
      ), 429);
    }
    const msg = String(err?.message || err);
    if (/\b403\b/.test(msg)) {
      return json(errorBody(
        "private",
        "That repo looks private. This viewer only draws public repos.",
      ), 403);
    }
    return json(errorBody("not_found", "We couldn't find that public repo."), 404);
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
