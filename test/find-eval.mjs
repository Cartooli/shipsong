/* Scores /find against real GitHub search. Not part of `npm test`: it needs the network and the `gh` CLI.
     node test/find-eval.mjs <cache-dir> [ideas.json] [path/to/find-logic.js]
   Each query's answer is saved in <cache-dir>, so a second run scores the same data.
   found: an expected repo is on screen without opening "more". top3: it is in the first three of a list.
   For an idea with no expected repo, the only pass is a verdict other than "yes". */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const [cache, ideasFile = "test/find-ideas.json", logicFile = "core/render/find-logic.js"] = process.argv.slice(2);
if (!cache) throw new Error("usage: node test/find-eval.mjs <cache-dir> [ideas.json] [find-logic.js]");
mkdirSync(cache, { recursive: true });
const { parseIdea, buildQueries, runSearch, judge } = await import(pathToFileURL(resolve(logicFile)));

const sleep = ms => new Promise(r => setTimeout(r, ms));
let lastCall = 0;

async function fetchImpl(url) {
  const file = join(cache, createHash("sha1").update(url).digest("hex") + ".json");
  if (!existsSync(file)) {
    const q = new URL(url).searchParams;
    for (let attempt = 0; ; attempt++) {
      await sleep(Math.max(0, lastCall + 2300 - Date.now()));
      lastCall = Date.now();
      try {
        const out = execFileSync("gh", ["api", "-X", "GET", "search/repositories", "-f", `q=${q.get("q")}`, "-f", `per_page=${q.get("per_page")}`], { encoding: "utf8", maxBuffer: 2e7, stdio: ["ignore", "pipe", "pipe"] });
        writeFileSync(file, out);
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
        await sleep(30_000);
      }
    }
  }
  const body = JSON.parse(readFileSync(file, "utf8"));
  return { ok: true, status: 200, json: async () => body, headers: { get: () => null } };
}

const lower = s => s.toLowerCase();
const total = { found: 0, top3: 0, positives: 0, honest: 0, negatives: 0 };
for (const { idea, expect } of JSON.parse(readFileSync(ideasFile, "utf8"))) {
  const parsed = parseIdea(idea);
  const search = await runSearch(buildQueries(parsed), { fetchImpl });
  const j = judge(search.repos, parsed);
  const names = list => list.map(x => lower(x.repo.full_name));
  const lists = [[names(j.matches), 8], [names(j.close), 5], [names(j.unlicensed), 4]];
  const want = expect.map(lower);
  const found = lists.some(([l, n]) => l.slice(0, n).some(r => want.includes(r)));
  const top3 = lists.some(([l]) => l.slice(0, 3).some(r => want.includes(r)));
  if (want.length) { total.positives++; total.found += found; total.top3 += top3; }
  else { total.negatives++; total.honest += j.verdict !== "yes"; }
  const mark = want.length ? (top3 ? "TOP3 " : found ? "found" : "MISS ") : j.verdict !== "yes" ? "ok-no" : "FALSE";
  console.log(`${mark} ${j.verdict.padEnd(5)} ${idea}  ::  ${[...j.matches, ...j.close].slice(0, 3).map(x => x.repo.full_name).join(", ")} | lic: ${j.unlicensed.slice(0, 3).map(x => x.repo.full_name).join(", ")}${search.failed.length ? `  (${search.failed.length} searches failed)` : ""}`);
}
console.log(`\nfound ${total.found}/${total.positives}, top3 ${total.top3}/${total.positives}, no false yes ${total.honest}/${total.negatives}`);
