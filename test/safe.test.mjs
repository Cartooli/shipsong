/* Colour allowlist + view scrubbing; booby-trapped data.json must not run script. */
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { safeColor, safePaint, sanitizeView, FALLBACK_COLOR, esc } from "../core/render/safe.js";
import { sampleReport } from "./sample.mjs";
import { chromium } from "playwright-core";

assert.equal(safeColor("#2BDEC4"), "#2bdec4");
assert.equal(safeColor("#abc"), "#abc");
assert.equal(safeColor('red"><img src=x onerror=1>'), FALLBACK_COLOR);
assert.equal(safeColor("javascript:alert(1)"), FALLBACK_COLOR);
assert.equal(safeColor("url(https://x)"), FALLBACK_COLOR);
assert.equal(safeColor(""), FALLBACK_COLOR);
assert.equal(safePaint("var(--card)"), "var(--card)");
assert.equal(safePaint("#FF5A3C"), "#ff5a3c");
assert.equal(esc(`<img onerror="1">`), "&lt;img onerror=&quot;1&quot;&gt;");

{
  const dirty = sampleReport();
  dirty.shapes[0].color = 'red"><img src=x onerror="window.__ran=1">';
  dirty.shapes[0].name = '<script>window.__ran=1</script>';
  dirty.why.delete = '<img src=x onerror="window.__ran=1">';
  dirty.rows[0][6] = '<img src=x onerror="window.__ran=1">';
  const clean = sanitizeView(dirty);
  assert.equal(clean.shapes[0].color, FALLBACK_COLOR);
  assert.equal(clean.shapes[0].name.includes("<"), false);
  assert.equal(clean.why.delete.includes("<"), false);
  assert.equal(clean.rows[0][6].includes("<"), false);
}

/* Browser regression: the same booby-trap that ran script before must not run now. */
{
  const root = join(dirname(fileURLToPath(import.meta.url)), "../core/render");
  const types = { js: "text/javascript", html: "text/html", json: "application/json", css: "text/css" };
  const server = http.createServer((req, res) => {
    let p = new URL(req.url, "http://x").pathname;
    if (p.endsWith("/")) p += "index.html";
    try {
      const body = readFileSync(join(root, p));
      res.setHeader("Content-Type", types[p.split(".").pop()] || "text/plain");
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise(r => server.listen(0, r));
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await (await browser.newContext()).newPage();
    const dirty = sampleReport();
    dirty.repo = "someone/repo";
    dirty.shapes[0].color = 'red"><img src=x onerror="window.__ran=1">';
    dirty.shapes[0].ink = '#fff" onload="window.__ran=1';
    dirty.why.delete = '<img src=x onerror="window.__ran=1">';
    await page.route("https://someone.github.io/**", route =>
      route.fulfill({ json: dirty, headers: { "Access-Control-Allow-Origin": "*" } }));
    await page.goto(`http://localhost:${server.address().port}/view/`);
    await page.fill("#repoUrl", "github.com/someone/repo");
    await page.click("#viewForm button");
    await page.waitForSelector(".c .body", { timeout: 10_000 });
    const ran = await page.evaluate(() => !!window.__ran);
    assert.equal(ran, false, "booby-trapped data.json must not run script");
    const fill = await page.$eval(".c .body", el => getComputedStyle(el).fill);
    assert.ok(fill, "shapes still draw");
    console.log("safe: ok (unit + xss regression)");
  } finally {
    await browser.close();
    server.close();
  }
}
