/* Run the real Worker under wrangler unstable_dev against a local fake GitHub. */
import assert from "node:assert/strict";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { unstable_dev } from "wrangler";
import { DEFAULT_DAILY_CAP, MAX_GITHUB_CALLS_PER_LOOKUP, beginLookupState, createRefusalMemory } from "../core/limits.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const workerDir = join(root, "worker");

/* ---- pure budget math still holds at the new cap ---- */
{
  const ok = beginLookupState({
    visitorCount: 0,
    dailyCount: DEFAULT_DAILY_CAP - MAX_GITHUB_CALLS_PER_LOOKUP,
    githubBudget: MAX_GITHUB_CALLS_PER_LOOKUP,
    dailyCap: DEFAULT_DAILY_CAP,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.dailyCount, DEFAULT_DAILY_CAP);

  const busy = beginLookupState({
    visitorCount: 0,
    dailyCount: DEFAULT_DAILY_CAP - MAX_GITHUB_CALLS_PER_LOOKUP + 1,
    githubBudget: MAX_GITHUB_CALLS_PER_LOOKUP,
    dailyCap: DEFAULT_DAILY_CAP,
  });
  assert.equal(busy.ok, false);
  assert.equal(busy.reason, "busy");
}

/* ---- remembered refusals expire with their UTC hour / day ---- */
{
  const t = Date.parse("2026-01-01T10:30:00Z");
  const m = createRefusalMemory(1);
  assert.equal(m.get("a", t), null);
  m.remember("visitor_limit", "a", t);
  m.remember("visitor_limit", "b", t);
  assert.equal(m.get("a", t), "visitor_limit");
  assert.equal(m.get("b", t), null, "memory is bounded");
  assert.equal(m.get("a", t + 3600e3), null);
  m.remember("busy", "a", t);
  assert.equal(m.get("c", t), "busy");
  assert.equal(m.get("c", t + 86400e3), null);
}

function githubMock() {
  const hits = [];
  const state = { forceRateLimit: false, forceForbidden: false };
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-ratelimit-remaining", "5000");
    if (state.forceRateLimit) {
      res.statusCode = 403;
      res.end(JSON.stringify({ message: "API rate limit exceeded" }));
      return;
    }
    if (state.forceForbidden) {
      res.statusCode = 403;
      res.end(JSON.stringify({ message: "Resource not accessible" }));
      return;
    }
    if (/\/pulls\?/.test(req.url || "")) {
      res.end("[]");
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: "Not Found" }));
  });
  return {
    hits,
    get forceRateLimit() { return state.forceRateLimit; },
    set forceRateLimit(v) { state.forceRateLimit = Boolean(v); },
    set forceForbidden(v) { state.forceForbidden = Boolean(v); },
    start: () => new Promise(r => server.listen(0, "127.0.0.1", () => r(server))),
    stop: () => new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve())),
    url: () => `http://127.0.0.1:${server.address().port}`,
  };
}

const mock = githubMock();
const gh = await mock.start();
let worker;
try {
  worker = await unstable_dev(join(workerDir, "src/index.js"), {
    config: join(workerDir, "wrangler.toml"),
    local: true,
    persist: false,
    experimental: { disableExperimentalWarning: true },
    vars: {
      DAILY_LOOKUP_CAP: String(DEFAULT_DAILY_CAP),
      PAGES_ORIGIN: "https://cartooli.github.io",
      GITHUB_API_BASE: mock.url(),
      /* Local-only; production sets this via `wrangler secret put`. */
      GITHUB_READ_TOKEN: "test-token",
    },
  });

  const origin = "https://cartooli.github.io";
  const health = await worker.fetch("/health", { headers: { Origin: origin } });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("Access-Control-Allow-Origin"), origin);

  const denied = await worker.fetch("/health", { headers: { Origin: "https://evil.example" } });
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);

  const bad = await worker.fetch("/lookup?repo=not-valid", { headers: { Origin: origin } });
  assert.equal(bad.status, 400);

  const ok = await worker.fetch("/lookup?repo=example/sprout", {
    headers: { Origin: origin, "CF-Connecting-IP": "203.0.113.10" },
  });
  const okText = await ok.text();
  assert.equal(ok.status, 200, okText);
  const body = JSON.parse(okText);
  assert.equal(body.repo, "example/sprout");
  assert.ok(Array.isArray(body.shapes));
  assert.ok(mock.hits.length >= 1 && mock.hits.length <= MAX_GITHUB_CALLS_PER_LOOKUP);

  /* Many visitor claims from one IP eventually 429 (unique repos so Cache API cannot skip the DO). */
  let limited = null;
  for (let i = 0; i < 40; i++) {
    const r = await worker.fetch(`/lookup?repo=example/other-${i}`, {
      headers: { Origin: origin, "CF-Connecting-IP": "198.51.100.7" },
    });
    if (r.status === 429) {
      limited = await r.json();
      break;
    }
  }
  assert.ok(limited, "visitor limit should trip");
  assert.equal(limited.error, "visitor_limit");

  /* GitHub rate-limit style 403 → busy */
  const beforeBusy = mock.hits.length;
  mock.forceRateLimit = true;
  const busyRes = await worker.fetch("/lookup?repo=example/rate-limit-me", {
    headers: { Origin: origin, "CF-Connecting-IP": "203.0.113.99" },
  });
  mock.forceRateLimit = false;
  const busyBody = await busyRes.json();
  assert.equal(busyRes.status, 429, JSON.stringify(busyBody));
  assert.equal(busyBody.error, "busy");
  assert.ok(mock.hits.length > beforeBusy);

  /* A 403 that is not a rate limit must not claim the service is busy. */
  mock.forceForbidden = true;
  const forbidden = await worker.fetch("/lookup?repo=example/forbidden", {
    headers: { Origin: origin, "CF-Connecting-IP": "203.0.113.98" },
  });
  mock.forceForbidden = false;
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).error, "private");

  console.log("worker: ok (unstable_dev + local GitHub mock)");
} finally {
  if (worker) await worker.stop();
  await mock.stop();
}
