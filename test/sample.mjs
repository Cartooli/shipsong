/* A made-up report for the sample picture and browser checks. No real people, companies or repo names. */
import { writeFileSync } from "node:fs";
import { classifyOpen, emptyFile, settleOpen, view, DAY } from "../core/shape.js";

const WORDS = [
  ["n", "People can save a page for later"],
  ["f", "Stop the page jumping when a photo loads"],
  ["b", "Bigger buttons on phones"],
  ["n", "Two people can share one list"],
  ["u", "Update borrowed parts"],
  ["f", "Fix the broken save button on tablets"],
  ["b", "Clearer wording on the welcome screen"],
  ["n", "Add a quiet night mode"],
];

export function sampleFile(now = Date.parse("2026-12-28T16:00:00Z")) {
  const file = emptyFile(), s = t => Math.round(t / 1000);
  Object.assign(file, { built: now - 3 * 36e5, openAt: now, from: now - 120 * DAY, repo: "example/sprout" });
  for (let k = 0; k < 48; k++) {
    const t = now - ((k * 5) % 27) * DAY - (k % 9) * 36e5;
    const [kind, words] = WORDS[k % WORDS.length];
    file.rows.push([k + 1, words, "p", s(t - 5e6), s(t), kind, k === 11 ? 1 : 0]);
  }
  file.rows.sort((x, y) => y[4] - x[4]);
  const fine = { clash: false, files: [], red: [], legal: null, said: null };
  const body = s => `In plain words: People can read how refunds work.\n\n## Needed from the owner\n${s}`;
  file.open = settleOpen([
    classifyOpen({ num: 901, title: "Add a page about refunds", body: body("- [ ] Check the wording"), opened: now - DAY, updated: now }, fine, now),
    classifyOpen({ num: 902, title: "chore: bump parts", body: body("None"), opened: now - 2 * DAY, updated: now, bot: true }, fine, now),
    classifyOpen({ num: 903, title: "Add a contact form", body: body("- [ ] Set PUBLIC_SITE_KEY\n- [ ] Check the form"), opened: now - 3 * DAY, updated: now }, fine, now),
  ]);
  return file;
}

export function sampleReport(now) {
  return view(sampleFile(now), { now: now || Date.parse("2026-12-28T16:00:00Z") });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("sample.mjs")) {
  const now = Date.parse("2026-12-28T16:00:00Z");
  const data = sampleReport(now);
  writeFileSync(new URL("../core/render/data.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
  console.log(`sample: wrote core/render/data.json (${data.rows.length} rows, ${data.shapes.length} shapes)`);
}
