/* Fails if private or identifying strings leak into the public Shipsong tree.
   Forbidden words are stored only as SHA-256 of their lowercase forms — never in plain text. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);

const hash = s => createHash("sha256").update(s).digest("hex");

/* SHA-256 of each forbidden lowercase word or short phrase. */
const FORBIDDEN = new Set([
  "84313ef39b0a979f0608491608870b3f2065f447d73e4373ba75ae2330aa82b5",
  "a40e5d8484f17e80c026e7f3639cb23d264ffa442120ea9e96ab1c03b7d2be36",
  "6843f8684c77f6251fa35dbcdfd6e2f68ee1acc6f9ddd3689ac3687a819ed272",
  "3f013f2382d874bf10f29002f4db18d971bfd12d38a1a48cfc7655be1c2e36e3",
  "6b0783fe8ff3f73e0fca974d0c60f83c7228f39007a6b085158ae2828cd10469",
  "b93b2f65d54d6b94a3d695c98fcc2986e214d0ffb79556af5f93815960f4a089",
  "e407244bd1a3a159ad6ad9cdc4520241ffe5fae41b35b3c33c13bb70359921ba",
  "374badead465d487ffc5d0615e218114411902f65ad6d07222ecf118d4848b4f",
]);

/* Real addresses only: a name, @, then a domain ending in letters (not package@version). */
const EMAIL = /[\w.+-]+@(?:[\w-]+\.)+[A-Za-z]{2,}\b/;
/* Any repo under the owner's account except this one. "shipsong-something" is a different repo. */
const OTHER_REPO = /Cartooli\/(?!shipsong(?:\.git)?(?![\w-]|\.\w))[\w.-]+/i;

/* Every word, every pair of neighbouring words, and every pair of neighbouring parts in a dotted name,
   so an address is caught whatever subdomain sits in front of it. Names joined by _ or capitals are also split. */
function pieces(text) {
  const out = new Set();
  const split = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  for (const t of [text.toLowerCase(), split.toLowerCase()]) {
    const words = t.match(/[a-z0-9_]+/g) || [];
    words.forEach((w, i) => { out.add(w); if (i) out.add(`${words[i - 1]} ${w}`); });
    for (const name of t.match(/[a-z0-9_]+(?:\.[a-z0-9_]+)+/g) || []) {
      const parts = name.split(".");
      for (let i = 1; i < parts.length; i++) out.add(`${parts[i - 1]}.${parts[i]}`);
    }
  }
  return out;
}

/* The check itself, on made-up names. */
const has = (text, piece) => assert.ok(pieces(text).has(piece), `"${piece}" not found in "${text}"`);
has("https://my-site.example.test/x", "example.test");
has("https://a.public.files.example-storage.test/x", "files.example");
has("Green  Sprout", "green sprout");
has("GREEN_SPROUT_KEY", "green_sprout_key");
has("green_sprout", "sprout");
has("SproutLabs", "sprout");
const repo = name => ["Cartooli", name].join("/");
for (const ok of ["shipsong", "shipsong.git", "shipsong/pull/1", "shipsong."]) assert.ok(!OTHER_REPO.test(repo(ok)), ok);
for (const bad of ["other", "shipsong-private", "shipsong2", "shipsong.site"]) assert.ok(OTHER_REPO.test(repo(bad)), bad);

/* The Clime guide in .clime/ downloads its runner from one address. That address, there and nowhere else. */
const hosted = (...parts) => parts.join(".");
const CLIME_DOWNLOADS = `https://${hosted("clime-two", "vercel", "app")}/dl/clime/`;
const allowed = (path, text) => (path.startsWith(".clime/") ? text.replaceAll(CLIME_DOWNLOADS, "") : text);
const flags = (path, text) => pieces(allowed(path, text)).has(hosted("vercel", "app"));
assert.ok(!flags(".clime/run.sh", `${CLIME_DOWNLOADS}0.2.0/runner`));
assert.ok(flags("core/render/index.html", CLIME_DOWNLOADS));
assert.ok(flags(".clime/run.sh", `https://${hosted("clime-two", "vercel", "app")}/admin`));
assert.ok(flags(".clime/run.sh", `https://${hosted("other", "vercel", "app")}/dl/clime/`));

const hits = [];
for (const path of tracked) {
  let text;
  try { text = readFileSync(`${root}/${path}`, "utf8"); } catch { continue; }
  if (EMAIL.test(text)) hits.push(`${path}: email address`);
  for (const p of pieces(allowed(path, text))) {
    if (FORBIDDEN.has(hash(p))) hits.push(`${path}: forbidden token`);
  }
  if (OTHER_REPO.test(text)) hits.push(`${path}: Cartooli/<other-repo>`);
}

assert.deepEqual(hits, [], hits.join("\n") || "clean");
console.log(`leak: ok (${tracked.length} tracked files)`);
