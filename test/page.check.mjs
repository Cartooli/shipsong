/* Opens the Shipsong picture in a real browser with the sample data.json.
   Checks the four kind shapes and their colours. Pictures go to the folder given as the first argument. */
import assert from "node:assert/strict";
import http from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { sampleReport } from "./sample.mjs";
import { chromium } from "playwright-core";

const root = new URL("../core/render/", import.meta.url), shots = process.argv[2] || "shots";
mkdirSync(shots, { recursive: true });
const data = sampleReport();
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const map = {
    "/": ["index.html", "text/html"],
    "/index.html": ["index.html", "text/html"],
    "/view.js": ["view.js", "text/javascript"],
    "/data.json": [null, "application/json"],
  };
  const f = map[u.pathname];
  if (!f) { res.statusCode = 404; return res.end(); }
  res.setHeader("Content-Type", f[1]);
  if (u.pathname === "/data.json") return res.end(JSON.stringify(data));
  res.end(readFileSync(new URL(f[0], root)));
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch({ channel: "chrome" }), said = [];
const hex = s => "#" + s.match(/\d+/g).slice(0, 3).map(n => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
try {
  for (const [name, o] of [["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ["laptop", { viewport: { width: 1366, height: 768 } }]]) for (const colorScheme of ["light", "dark"]) {
    const p = await (await browser.newContext({ ...o, colorScheme, reducedMotion: "reduce" })).newPage(), wrong = [];
    p.setDefaultTimeout(10_000);
    p.on("pageerror", e => wrong.push(String(e))); p.on("console", m => { if (m.type() === "error" && !/404|fonts/.test(m.text())) wrong.push(m.text()); });
    const fits = async w => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${colorScheme}: ${w} is wider than the screen`);
    const shot = s => p.screenshot({ path: `${shots}/${name}-${colorScheme}-${s}.png` });
    await p.goto(`http://localhost:${server.address().port}/`); await p.waitForSelector(".c .body");
    assert.match(await p.title(), /Shipsong/);
    assert.match(await p.textContent(".logo"), /Shipsong/);
    const pile = await p.$$eval(".c", l => l.map(e => [e.getAttribute("aria-label").split(".")[0], getComputedStyle(e.querySelector(".body")).fill]));
    assert.ok(pile.length >= 1 && pile.length <= 4, `expected up to 4 kind shapes, got ${pile.length}`);
    for (const [label, fill] of pile) {
      const shape = data.shapes.find(s => s.name === label);
      assert.ok(shape, `unknown shape label ${label}`);
      assert.equal(hex(fill), shape.color.toUpperCase(), label);
    }
    const key = await p.$$eval("#key .dot", l => l.map(e => getComputedStyle(e).backgroundColor));
    assert.equal(key.length, 4, "legend shows four kinds");
    assert.deepEqual(key.map(hex), data.shapes.map(s => s.color.toUpperCase()));
    await fits("pile"); await shot("pile");
    await p.click("nav:visible [data-v=days]"); await p.waitForSelector("#days .day"); await fits("days"); await shot("days");
    await p.click("nav:visible [data-v=needs]"); await fits("open"); await shot("needs");
    await p.click("nav:visible [data-v=pile]"); await p.click("#what"); await p.waitForSelector("#help[open]"); await shot("help"); await p.click("#help .btn");
    assert.deepEqual(wrong, [], "no errors on the page");
    said.push(`${name} ${colorScheme}: ${pile.length} shapes`);
  }
  console.log(`::notice title=shipsong-page::${said.join("; ")}. All as expected.`);
} catch (e) { console.log(`::error title=shipsong-page::${String(e.message || e).replace(/\n/g, " ").slice(0, 900)}`); process.exitCode = 1; }
finally { await browser.close(); server.close(); }
