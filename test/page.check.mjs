/* Opens the Shipsong picture in a real browser with the sample data.json.
   Checks the four kind shapes and their colours. Pictures go to the folder given as the first argument.
   Also checks the Updated line, browser-side staleness, and the empty-repo message. */
import assert from "node:assert/strict";
import http from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { sampleReport } from "./sample.mjs";
import { emptyFile, view, STALE_HOURS } from "../core/shape.js";
import { chromium } from "playwright-core";

const root = new URL("../core/render/", import.meta.url), shots = process.argv[2] || "shots";
mkdirSync(shots, { recursive: true });

function serve(data) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const map = {
      "/": ["index.html", "text/html"],
      "/index.html": ["index.html", "text/html"],
      "/view.js": ["view.js", "text/javascript"],
      "/safe.js": ["safe.js", "text/javascript"],
      "/data.json": [null, "application/json"],
    };
    const f = map[u.pathname];
    if (!f) { res.statusCode = 404; return res.end(); }
    res.setHeader("Content-Type", f[1]);
    if (u.pathname === "/data.json") return res.end(JSON.stringify(data));
    res.end(readFileSync(new URL(f[0], root)));
  });
  return new Promise(r => server.listen(0, () => r(server)));
}

const browser = await chromium.launch({ channel: "chrome" }), said = [];
const hex = s => "#" + s.match(/\d+/g).slice(0, 3).map(n => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();

try {
  /* ---- usual sample picture ---- */
  const data = sampleReport();
  /* Keep the sample "today", but a fresh built so the page does not look late in the browser. */
  data.built = Date.now() - 3 * 3600e3;
  data.health = { ok: true, state: "fresh", hours: 3 };
  const server = await serve(data);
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
      /* 3: Updated shows the full date and time. */
      const fresh = await p.textContent("#fresh");
      assert.match(fresh, /Updated .+\d{4}.+Picture of/, "Updated line includes the year");
      assert.match(fresh, /\d{1,2}:\d{2}/, "Updated line includes the time");
      assert.equal(await p.isVisible("#warn"), false, "fresh sample has no staleness warning");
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
  } finally { server.close(); }

  /* ---- 3: staleness is judged in the browser from built ---- */
  {
    const stale = sampleReport();
    stale.built = Date.now() - (STALE_HOURS + 5) * 3600e3;
    stale.health = { ok: true, state: "fresh", hours: 0 }; /* baked flag says fresh; page must still warn */
    stale.trouble = null;
    const s = await serve(stale);
    try {
      const p = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" })).newPage();
      await p.goto(`http://localhost:${s.address().port}/`); await p.waitForSelector("#fresh");
      assert.equal(await p.isVisible("#warn"), true);
      assert.match(await p.textContent("#warn"), /update is late/i);
      assert.match(await p.textContent("#fresh"), /Updated .+\d{4}/);
      said.push("stale warn: ok");
    } finally { s.close(); }
  }

  /* ---- 2: empty repo shows a friendly nothing-shipped message ---- */
  {
    const now = Date.now();
    const file = emptyFile();
    Object.assign(file, { built: now, openAt: now, from: now - 90 * 864e5, repo: "example/sprout", rows: [], open: [], trouble: null });
    const empty = view(file, { now });
    empty.built = now;
    empty.health = { ok: true, state: "fresh", hours: 0 };
    const s = await serve(empty);
    try {
      const p = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" })).newPage();
      await p.goto(`http://localhost:${s.address().port}/`); await p.waitForSelector("#say");
      assert.match(await p.textContent("#say"), /Nothing shipped yet/i);
      assert.equal(await p.isVisible("#warn"), false, "empty repo is not an error");
      said.push("empty: nothing shipped yet");
    } finally { s.close(); }
  }

  /* ---- 4: /find draws a verdict from GitHub's answers, safely ---- */
  {
    const files = { "/find/": ["find/index.html", "text/html"], "/find/find.js": ["find/find.js", "text/javascript"], "/find-logic.js": ["find-logic.js", "text/javascript"], "/find-words.js": ["find-words.js", "text/javascript"] };
    const s = http.createServer((req, res) => {
      const f = files[new URL(req.url, "http://x").pathname];
      if (!f) { res.statusCode = 404; return res.end(); }
      res.setHeader("Content-Type", f[1]); res.end(readFileSync(new URL(f[0], root)));
    });
    await new Promise(r => s.listen(0, r));
    const hit = (full_name, spdx_id, description) => ({ full_name, name: full_name.split("/")[1], description, topics: [], stargazers_count: 4200, license: { spdx_id }, pushed_at: "2026-01-02T00:00:00Z", fork: false, private: false });
    const items = [hit("example/flagger", "MIT", "Feature flags <img src=x onerror=window.pwned=1>"), hit("example/copyleft", "AGPL-3.0", "Feature flags server")];
    try {
      for (const [name, o] of [["phone", { viewport: { width: 390, height: 844 }, isMobile: true }], ["laptop", { viewport: { width: 1366, height: 768 } }]]) {
        const p = await (await browser.newContext(o)).newPage(), wrong = [];
        p.setDefaultTimeout(10_000);
        p.on("pageerror", e => wrong.push(String(e)));
        let limited = false, allow = Infinity;
        await p.route("https://api.github.com/**", r => r.fulfill(limited || allow-- <= 0
          ? { status: 403, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" }
          : { status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ items }) }));
        await p.goto(`http://localhost:${s.address().port}/find/`);
        await p.fill("#idea", "feature flags"); await p.click("#go");
        await p.waitForSelector(".verdict");
        assert.match(await p.textContent(".verdict h2"), /^Yes/);
        assert.equal(await p.locator(".repo h3").first().textContent(), "example/flagger");
        assert.match(await p.textContent("#out"), /Not counted: license/);
        assert.ok(!(await p.evaluate(() => [...document.querySelector("#out").childNodes].some(n => n.nodeType === Node.TEXT_NODE))), "no stray text such as null");
        assert.equal(await p.evaluate(() => window.pwned), undefined, "repo text is never markup");
        assert.equal(await p.locator(".repo img").count(), 0);
        await p.check("#other");
        assert.equal(await p.locator("h2.group").first().textContent(), "Matches");
        assert.doesNotMatch(await p.textContent("#out"), /Not counted: license/);
        /* a "yes" from a half-finished check says so */
        allow = 1;
        await p.fill("#idea", "feature flags like Zorbly"); await p.click("#go");
        await p.waitForFunction(() => /searches ran, so there may be more/.test(document.querySelector(".verdict")?.textContent || ""));
        limited = true;
        await p.fill("#idea", "invoice reminders"); await p.click("#go");
        await p.waitForFunction(() => /Couldn't finish/.test(document.querySelector(".verdict h2")?.textContent || ""));
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: /find is wider than the screen`);
        await p.screenshot({ path: `${shots}/${name}-find.png`, fullPage: true });
        assert.deepEqual(wrong, [], "no errors on /find");
      }
      said.push("find: ok");
    } finally { s.close(); }
  }

  console.log(`::notice title=shipsong-page::${said.join("; ")}. All as expected.`);
} catch (e) { console.log(`::error title=shipsong-page::${String(e.message || e).replace(/\n/g, " ").slice(0, 900)}`); process.exitCode = 1; }
finally { await browser.close(); }
