/* Offline tests for the GitHub reader. Recorded/fake responses only — no network. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  LOOKBACK_DAYS, buildFile, buildReport, checkDetail, listMergedPulls, makeClient, writeReport,
} from "../core/read-github.mjs";
import { DAY, rowFromPull } from "../core/shape.js";

const NOW = Date.parse("2026-12-28T16:00:00Z");
const OWNER = "example";
const REPO = "sprout";
const FULL = `${OWNER}/${REPO}`;

function json(data, link = null) {
  const headers = new Map([
    ["content-type", "application/json"],
    ["x-ratelimit-remaining", "5000"],
    ["x-ratelimit-reset", String(Math.floor(NOW / 1000) + 3600)],
  ]);
  if (link) headers.set("link", link);
  return {
    ok: true,
    status: 200,
    headers: { get: k => headers.get(k.toLowerCase()) || null },
    json: async () => data,
    text: async () => JSON.stringify(data),
  };
}

function rateLimited(retryAfter = 0) {
  const headers = new Map([
    ["x-ratelimit-remaining", "0"],
    ["x-ratelimit-reset", String(Math.floor(NOW / 1000) + 1)],
  ]);
  if (retryAfter) headers.set("retry-after", String(retryAfter));
  return {
    ok: false,
    status: 403,
    headers: { get: k => headers.get(k.toLowerCase()) || null },
    json: async () => ({ message: "rate limit" }),
    text: async () => "rate limit",
  };
}

const mergedPr = {
  number: 12,
  title: "Add a quiet night mode",
  body: "In plain words: People can turn the screen soft at night.",
  user: { type: "User", login: "builder" },
  labels: [],
  draft: false,
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-21T11:00:00Z",
  merged_at: "2026-12-21T11:00:00Z",
  closed_at: "2026-12-21T11:00:00Z",
  head: { sha: "abc123" },
};

const oldMerged = {
  ...mergedPr,
  number: 2,
  title: "Ancient change",
  created_at: "2025-01-01T10:00:00Z",
  updated_at: "2025-01-02T10:00:00Z",
  merged_at: "2025-01-02T10:00:00Z",
  closed_at: "2025-01-02T10:00:00Z",
};

const openPr = {
  number: 15,
  title: "Add a page about refunds",
  body: "In plain words: People can read how refunds work.\n\n## Needed from the owner\n- [ ] Say yes to the wording",
  user: { type: "User", login: "builder" },
  labels: [],
  draft: false,
  created_at: "2026-12-27T09:00:00Z",
  updated_at: "2026-12-28T09:00:00Z",
  head: { sha: "def456" },
};

const openBot = {
  number: 16,
  title: "chore: bump parts",
  body: "## Needed from the owner\nNone",
  user: { type: "Bot", login: "deps[bot]" },
  labels: [{ name: "dependencies" }],
  draft: false,
  created_at: "2026-12-26T09:00:00Z",
  updated_at: "2026-12-26T09:00:00Z",
  head: { sha: "botsha" },
};

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url: String(url), auth: opts?.headers?.Authorization || "" });
    const u = String(url);
    for (const [re, reply] of routes) {
      if (re.test(u)) return typeof reply === "function" ? reply(u, opts, calls) : reply;
    }
    throw new Error(`unexpected fetch: ${u}`);
  };
  return { fetchImpl, calls };
}

/* ---- rowFromPull ---- */
{
  const row = rowFromPull(mergedPr);
  assert.equal(row[0], 12);
  assert.equal(row[5], "n");
  assert.equal(row[2], "p");
  assert.ok(row[1].includes("soft at night") || row[1].includes("People can turn"));
  assert.equal(rowFromPull({ ...mergedPr, merged_at: null }), null);
}

/* ---- client: auth header, pagination, rate limit retry ---- */
{
  let hits = 0;
  const page1 = [mergedPr];
  const page2 = [];
  const { fetchImpl, calls } = fakeFetch([
    [/pulls\?state=closed.*page=2/, json(page2)],
    [/pulls\?state=closed/, (u, o, c) => {
      hits++;
      if (hits === 1) return rateLimited(0);
      return json(page1, `<https://api.github.com/repos/${FULL}/pulls?state=closed&page=2>; rel="next"`);
    }],
  ]);
  const client = makeClient({ token: "test-token", fetchImpl, now: () => NOW });
  const list = await listMergedPulls(client, OWNER, REPO, NOW - LOOKBACK_DAYS * DAY);
  assert.equal(list.length, 1);
  assert.equal(list[0].number, 12);
  assert.ok(calls.some(c => c.auth === "Bearer test-token"));
  assert.ok(hits >= 2, "retried after rate limit");
}

/* ---- merged window drops old pulls; open + checks feed shape ---- */
{
  const closedPages = [[mergedPr, oldMerged]];
  const { fetchImpl, calls } = fakeFetch([
    [/pulls\?state=closed/, json(closedPages[0])],
    [/pulls\?state=open/, json([openPr, openBot])],
    [/commits\/def456\/check-runs/, json({
      total_count: 2,
      check_runs: [
        { name: "test", conclusion: "success", status: "completed" },
        { name: "lint", conclusion: "failure", status: "completed" },
      ],
    })],
    [/commits\/botsha\/check-runs/, json({ total_count: 0, check_runs: [] })],
  ]);

  const file = await buildFile({
    token: "t",
    repo: FULL,
    fetchImpl,
    now: NOW,
    withChecks: true,
  });

  assert.equal(file.repo, FULL);
  assert.equal(file.rows.length, 1, "only the recent merge is kept");
  assert.equal(file.rows[0][0], 12);
  assert.equal(file.open.length, 2);
  const yes = file.open.find(o => o.n === 15);
  assert.equal(yes.k, "yes");
  assert.deepEqual(yes.red, ["lint"]);
  assert.equal(yes.tests, true);
  assert.equal(yes.st, "first", "a failing check blocks ready");
  assert.ok(!calls.some(c => /\/search\//.test(c.url)), "must use pulls list, not search");
  assert.ok(file.built === NOW);
}

/* ---- missing checks mark tests unread; empty merges set trouble ---- */
{
  const { fetchImpl } = fakeFetch([
    [/pulls\?state=closed/, json([])],
    [/pulls\?state=open/, json([{ ...openPr, number: 20 }])],
    [/check-runs/, async () => ({
      ok: false,
      status: 404,
      headers: { get: () => null },
      json: async () => ({}),
      text: async () => "missing",
    })],
  ]);
  const file = await buildFile({ token: "t", repo: FULL, fetchImpl, now: NOW });
  assert.equal(file.rows.length, 0);
  assert.ok(file.trouble?.why);
  assert.equal(file.open[0].tests, false);
  assert.equal(file.open[0].st, "unread");
}

/* ---- checkDetail helper ---- */
{
  const { fetchImpl } = fakeFetch([
    [/check-runs/, json({
      total_count: 1,
      check_runs: [{ name: "unit", conclusion: "timed_out", status: "completed" }],
    })],
  ]);
  const client = makeClient({ token: "t", fetchImpl, now: () => NOW });
  const d = await checkDetail(client, OWNER, REPO, "sha");
  assert.deepEqual(d.red, ["unit"]);
  assert.equal(d.tests, true);
}

/* ---- view payload + writeReport; friendly built time for the page ---- */
{
  const { fetchImpl } = fakeFetch([
    [/pulls\?state=closed/, json([mergedPr])],
    [/pulls\?state=open/, json([])],
  ]);
  const report = await buildReport({ token: "t", repo: FULL, fetchImpl, now: NOW, withChecks: false });
  assert.equal(report.v, 1);
  assert.equal(report.repo, FULL);
  assert.equal(report.built, NOW);
  assert.ok(Array.isArray(report.shapes) && report.shapes.length === 4);
  assert.ok(report.rows.length >= 1);
  assert.equal(report.health.state, "fresh");

  const dir = mkdtempSync(join(tmpdir(), "shipsong-"));
  try {
    const dest = join(dir, "data.json");
    await writeReport(dest, { token: "t", repo: FULL, fetchImpl, now: NOW, withChecks: false });
    const saved = JSON.parse(readFileSync(dest, "utf8"));
    assert.equal(saved.repo, FULL);
    assert.equal(saved.built, NOW);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/* makeClient requires a token */
assert.throws(() => makeClient({ token: "" }), /GITHUB_TOKEN/);

console.log("read-github: ok");
