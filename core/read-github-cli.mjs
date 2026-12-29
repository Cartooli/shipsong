/* Node CLI: write a Shipsong data.json for this repo. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { buildReport } from "./read-github.mjs";
import { REPO } from "./settings.js";

const out = process.argv[2] || "site/data.json";
const repo = String(process.env.GITHUB_REPOSITORY || REPO).replace(/^\/+|\/+$/g, "");
const report = await buildReport({
  token: process.env.GITHUB_TOKEN,
  repo,
});
const dest = resolve(out);
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(report, null, 2) + "\n");
const when = new Date(report.built).toLocaleString("en-US", {
  weekday: "long", year: "numeric", month: "long", day: "numeric",
  hour: "numeric", minute: "2-digit", timeZone: report.timezone || "UTC",
});
console.log(`shipsong: wrote ${out} for ${report.repo} (${report.rows.length} changes, ${report.open.length} open). Updated ${when}.`);
