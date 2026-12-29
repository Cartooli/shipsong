/* Read one GitHub repo's pull requests and write the Shipsong picture file (data.json).
   Uses the repo's own pulls list (not search), GITHUB_TOKEN, and core/shape.js.
   No network when callers pass their own fetch. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  classifyOpen, DAY, emptyFile, rowFromPull, settleOpen, view,
} from "./shape.js";
import { REPO } from "./settings.js";

export const LOOKBACK_DAYS = 90;
const PER_PAGE = 100;
const MAX_RETRIES = 6;

const sleep = ms => new Promise(r => setTimeout(r, ms));

function repoSlug(env = process.env) {
  return String(env.GITHUB_REPOSITORY || REPO).replace(/^\/+|\/+$/g, "");
}

function parseLink(header) {
  const next = {};
  for (const part of String(header || "").split(",")) {
    const m = part.match(/<([^>]+)>;\s*rel="([^"]+)"/);
    if (m) next[m[2]] = m[1];
  }
  return next;
}

/* One GitHub REST call with pagination helpers and gentle rate-limit waits. */
export function makeClient({ token, fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  if (!token) throw new Error("GITHUB_TOKEN is missing");
  if (typeof fetchImpl !== "function") throw new Error("fetch is not available");

  async function request(url, attempt = 0) {
    const res = await fetchImpl(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "shipsong-reader",
      },
    });
    const remaining = Number(res.headers.get("x-ratelimit-remaining"));
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    if (res.status === 403 || res.status === 429) {
      if (attempt >= MAX_RETRIES) throw new Error(`GitHub rate limit after ${attempt} waits (${res.status})`);
      const retryAfter = Number(res.headers.get("retry-after"));
      let waitMs = 0;
      if (Number.isFinite(retryAfter) && retryAfter > 0) waitMs = retryAfter * 1000;
      else if (remaining === 0 && Number.isFinite(reset)) waitMs = Math.max(0, reset * 1000 - now()) + 1000;
      else waitMs = Math.min(60_000, 1000 * 2 ** attempt);
      await sleep(waitMs);
      return request(url, attempt + 1);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`GitHub ${res.status} for ${url}: ${body.slice(0, 200)}`);
    }
    if (Number.isFinite(remaining) && remaining > 0 && remaining < 20 && Number.isFinite(reset)) {
      const waitMs = Math.min(5_000, Math.max(0, reset * 1000 - now()));
      if (waitMs) await sleep(waitMs);
    }
    const data = await res.json();
    return { data, link: parseLink(res.headers.get("link")) };
  }

  async function get(path) {
    const url = path.startsWith("http") ? path : `https://api.github.com${path}`;
    return request(url);
  }

  async function paginate(path) {
    const out = [];
    let url = path.startsWith("http") ? path : `https://api.github.com${path}`;
    while (url) {
      const { data, link } = await request(url);
      if (!Array.isArray(data)) throw new Error(`expected a list from ${url}`);
      out.push(...data);
      url = link.next || null;
    }
    return out;
  }

  return { get, paginate };
}

/* Every item of a paged { total_count, [key]: [...] } answer, or null when any of it could not be read. */
async function readAll(client, path, key) {
  const out = [];
  let url = path, total = 0;
  try {
    while (url) {
      const { data, link } = await client.get(url);
      if (!Array.isArray(data[key])) return null;
      out.push(...data[key]);
      total = data.total_count ?? 0;
      url = link.next || null;
    }
  } catch { return null; }
  return out.length >= total ? out : null;
}

/* Check summary for one open pull.
   Tests count as checked only when both lists were read in full, nothing in them is unfinished or went wrong,
   and at least one run or status succeeded. Skipped and neutral runs are fine, but prove nothing by themselves.
   Failing names go in red. */
const FINE = new Set(["success", "skipped", "neutral"]);
export async function checkDetail(client, owner, repo, sha) {
  const blank = { clash: false, files: [], red: [], tests: false, miss: [], legal: null, said: null };
  if (!sha) return blank;
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(sha)}`;
  const runs = await readAll(client, `${base}/check-runs?per_page=${PER_PAGE}`, "check_runs");
  const statuses = await readAll(client, `${base}/status?per_page=${PER_PAGE}`, "statuses");

  const list = runs || [], stats = statuses || [];
  if (!list.length && !stats.length) return blank;

  const red = [];
  const passed = list.some(r => r.status === "completed" && r.conclusion === "success") || stats.some(s => s.state === "success");
  let ok = runs !== null && statuses !== null && passed;
  for (const r of list) {
    if (r.status !== "completed" || !FINE.has(r.conclusion)) {
      ok = false;
      if (r.conclusion === "failure" || r.conclusion === "timed_out") {
        if (r.name) red.push(r.name);
      }
    }
  }
  for (const s of stats) {
    if (s.state !== "success") {
      ok = false;
      if (s.state === "failure" || s.state === "error") {
        if (s.context) red.push(s.context);
      }
    }
  }
  return { ...blank, red: [...new Set(red)], tests: ok };
}

export async function listMergedPulls(client, owner, repo, sinceMs) {
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=closed&sort=updated&direction=desc&per_page=${PER_PAGE}`;
  const merged = [];
  let url = `https://api.github.com${path}`;
  while (url) {
    const { data, link } = await client.get(url);
    let oldestUpdate = Infinity;
    for (const pr of data) {
      const updated = Date.parse(pr.updated_at || pr.closed_at || 0);
      if (Number.isFinite(updated)) oldestUpdate = Math.min(oldestUpdate, updated);
      const at = Date.parse(pr.merged_at || "");
      if (at && at >= sinceMs) merged.push(pr);
    }
    if (!link.next) break;
    /* Later pages are older by updated_at; stop once the whole page is outside the window. */
    if (data.length && oldestUpdate < sinceMs) break;
    url = link.next;
  }
  return merged;
}

export async function listOpenPulls(client, owner, repo) {
  return client.paginate(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&sort=updated&direction=desc&per_page=${PER_PAGE}`,
  );
}

export async function buildFile({
  token,
  repo = repoSlug(),
  fetchImpl = globalThis.fetch,
  now = Date.now(),
  withChecks = true,
} = {}) {
  const [owner, name] = String(repo).split("/");
  if (!owner || !name) throw new Error(`repo must look like owner/name (got ${repo})`);
  const client = makeClient({ token, fetchImpl, now: () => now });
  const since = now - LOOKBACK_DAYS * DAY;

  const closed = await listMergedPulls(client, owner, name, since);
  const rows = closed.map(rowFromPull).filter(Boolean).sort((a, b) => b[4] - a[4]);

  const openPrs = await listOpenPulls(client, owner, name);
  const open = [];
  for (const pr of openPrs) {
    const bot = pr.user?.type === "Bot" || /\[bot\]$/i.test(pr.user?.login || "");
    const labels = (pr.labels || []).map(l => l.name);
    let detail = { clash: false, files: [], red: [], tests: false, miss: [], legal: null, said: null };
    if (withChecks) detail = await checkDetail(client, owner, name, pr.head?.sha);
    open.push(classifyOpen({
      num: pr.number,
      title: pr.title,
      body: pr.body || "",
      labels,
      bot,
      draft: !!pr.draft,
      opened: Date.parse(pr.created_at),
      updated: Date.parse(pr.updated_at || pr.created_at),
    }, detail, now));
  }

  const file = emptyFile();
  file.repo = `${owner}/${name}`;
  file.built = now;
  file.openAt = now;
  file.from = since;
  file.rows = rows;
  file.open = settleOpen(open);
  /* An empty window is a normal new-repo picture, not a failed update. */
  file.trouble = null;
  return file;
}

export async function buildReport(opts = {}) {
  const now = opts.now ?? Date.now();
  const file = await buildFile({ ...opts, now });
  return view(file, { now });
}

export async function writeReport(outPath, opts = {}) {
  const report = await buildReport(opts);
  const dest = resolve(outPath);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, JSON.stringify(report, null, 2) + "\n");
  return report;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const out = process.argv[2] || "site/data.json";
  const report = await writeReport(out, {
    token: process.env.GITHUB_TOKEN,
    repo: repoSlug(),
  });
  const when = new Date(report.built).toLocaleString("en-US", {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: report.timezone || "UTC",
  });
  console.log(`shipsong: wrote ${out} for ${report.repo} (${report.rows.length} changes, ${report.open.length} open). Updated ${when}.`);
}
