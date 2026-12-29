/* node test/shape.test.mjs: Shipsong shaping. No network. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  approvedOn, classifyOpen, cleanTitle, dayOf, dueDate, emptyFile, health, isShopTalk, kindOf, legalVerdict, lineFor,
  mergeWindow, ownerItems, plainLine, plainText, rowFromPull, rowFromSearch, settleOpen, validate, view, DAY, KINDS, KIND_META, TZ, WHY,
} from "../core/shape.js";

const NOW = Date.parse("2026-12-28T16:00:00Z");

/* ---- public why labels stay short and generic ---- */
assert.deepEqual(WHY, {
  delete: "It removes something.",
  data: "It changes stored data.",
  money: "It touches payments.",
  kids: "It touches personal data.",
  signin: "It changes access.",
  legal: "It changes policy text.",
  public: "It changes public content.",
  secret: "It needs a credential.",
  rules: "It changes project settings.",
  plan: "Docs or plans only.",
  asked: "It needs a review.",
});
const whyJoined = Object.values(WHY).join(" ").toLowerCase();
for (const banned of ["child", "children", "builder", "agent", "yes before", "goes live", "private key", "password"]) {
  assert.equal(whyJoined.includes(banned), false, `why text must not mention "${banned}"`);
}

/* ---- the page's own text stays generic too ---- */
const pageCode = readFileSync(new URL("../core/render/view.js", import.meta.url), "utf8");
for (const banned of [/\ba yes\b/i, /person's yes/i, /\ba person\b/i, /\bdecisions?\b/i, /\bdecide\b/i, /\bapprov/i, /\bcleared\b/i, /\bbuilders?\b/i, /\bchild(?:ren)?\b/i]) {
  assert.equal(banned.test(pageCode), false, `page text must not match ${banned}`);
}

/* ---- words: from the change itself, or nothing ---- */
assert.equal(plainLine("## After\nx\n\n**In plain words:** teachers can print *one* page.\n"), "Teachers can print one page.");
assert.equal(plainLine("in plain words, this is a note"), "", "only the line with a colon counts");
assert.equal(plainLine("<!-- In plain words: a hint in the template -->"), "", "the template's own hint is not a line");
assert.deepEqual(lineFor("feat(x): add /api/foo route", "In plain words: People can save their work."), ["People can save their work.", "p"], "the plain line wins");
assert.deepEqual(lineFor("fix(home): stop the page jumping on phones (#12)", ""), ["Stop the page jumping on phones", "t"]);
assert.deepEqual(lineFor("feat: per-IP rate limit on /api/transform", "## After\n\nA visitor who sends too much is asked to wait a minute. More."), ["A visitor who sends too much is asked to wait a minute.", "w"]);
assert.deepEqual(lineFor("feat: per-IP rate limit on /api/transform", ""), ["Per-IP rate limit on /api/transform", "s"], "with nothing better, the title is shown as shorthand, not rewritten");
assert.equal(cleanTitle("[Needs Legal Bot PASS + owner yes] Privacy update and contact form"), "Privacy update and contact form");
assert.equal(cleanTitle("Draft (legal review): Add a contact form (adds migration 025)"), "Add a contact form");
const sampleMail = ["test", "example.com"].join("@");
assert.equal(plainText(`Mail ${sampleMail} or 555-010-0100 [here](https://x.y)`), "Mail [email] or [phone] here", "no address or number gets through");
assert.ok(isShopTalk("Bump the CI config") && !isShopTalk("Stop the page jumping on phones"));

/* ---- kinds: one assert per kind ---- */
assert.equal(kindOf("Add a map"), "n", "new");
assert.equal(kindOf("fix: stop the crash"), "f", "fixed");
assert.equal(kindOf("copy: clearer words"), "b", "nicer");
assert.equal(kindOf("chore: bump parts"), "u", "upkeep");
assert.equal(kindOf("Tidy the footer"), "b", "nicer from wording");
assert.equal(kindOf("Add a map", [], true), "u", "a bot's change is upkeep");
assert.deepEqual(KINDS, ["n", "f", "b", "u"]);
for (const k of KINDS) assert.ok(KIND_META[k]?.color && KIND_META[k]?.name, `settings cover kind ${k}`);

/* ---- what needs a person ---- */
const body = s => `## How\nx\n\n## Needed from the owner\n${s}\n\n## After merge\n- watch it`;
assert.equal(ownerItems("## How\nx"), null, "no section is not the same as none needed");
assert.deepEqual(ownerItems(body("None")), []);
assert.deepEqual(ownerItems(body("- [x] done already\n- [ ] Say yes to the price\n<div>footer</div>")), ["Say yes to the price"]);
assert.deepEqual(ownerItems(body("- None beyond the usual merge yes")), ["None beyond the usual merge yes"], "a none that still asks for a yes counts");
const open = (o, d = { clash: false, files: [], red: [], legal: null, said: null }) => classifyOpen({ num: 1, title: "Add a thing", opened: NOW - DAY, updated: NOW, ...o }, d, NOW);
const settle = (...l) => settleOpen(l);
let o = open({ body: body("- [ ] Owner go-ahead to merge (touches a database migration)") });
assert.equal(o.k, "yes"); assert.deepEqual(o.why, ["data"]); assert.equal(o.undo, "hard"); assert.deepEqual(o.ask, [], "a bare go-ahead isn't repeated under the reason");
assert.equal(settle(o)[0].st, "ready");
assert.equal(open({ body: body("None") }).k, "mine");
assert.equal(open({ body: "" }).k, "quiet", "silence is its own list, never a guess");
assert.equal(open({ body: body("- [ ] Say yes"), bot: true }).k, "robot");
assert.equal(open({ title: "Try it (DO NOT MERGE: failed side-by-side)", body: body("- [ ] Say yes") }).k, "parked");
assert.equal(open({ body: body("Do not merge until the owner approves.") }).k, "yes", "waiting for a yes is not parked");
o = open({ body: body("- [ ] Set `API_KEY_ONE` in the project\n- [ ] Owner go-ahead to merge (touches sign-in)") });
assert.equal(settle(o)[0].st, "todo"); assert.deepEqual(o.why, ["signin", "secret"]);
assert.equal(settle(open({ body: body("- [ ] Owner go-ahead. The table has to be applied before the merge") }))[0].st, "todo");
assert.equal(settle(open({ body: body("- [ ] Say yes") }, { clash: true, files: [], red: [] }))[0].st, "first");
assert.equal(settle(open({ body: body("- [ ] Say yes") }, { clash: false, files: [], red: ["unit"] }))[0].st, "first");
assert.equal(settle(open({ num: 5, body: body("- [ ] Say yes after #1") }), open({ num: 1, body: body("- [ ] Say yes") }))[0].st, "first", "another open change goes first");
assert.equal(settle(open({ num: 5, body: body("- [ ] Say yes after #99") }))[0].st, "ready", "a change that already landed doesn't hold it");
assert.deepEqual(settle(open({ num: 3, body: body("- [ ] Say yes") }), open({ num: 4, body: body("- [ ] Say yes") })).map(x => x.twin), [null, 3]);
const legal = body("- [ ] Legal Bot PASS on exact head SHA\n- [ ] Owner dated yes to merge");
assert.equal(settle(open({ body: legal }))[0].st, "first");
assert.equal(settle(open({ body: legal }, { clash: false, files: [], red: [], legal: "passed" }))[0].st, "ready");
assert.equal(settle(open({ body: body("- [ ] Say yes") }, { clash: false, files: [], red: [], said: "2026-12-26" }))[0].st, "first", "a yes already given isn't asked for again");
const sha = "abcdef1234567890";
assert.equal(legalVerdict([{ body: `## Legal: PASS with notes at \`${sha}\`` }], sha), "passed");
assert.equal(legalVerdict([{ body: "## Legal: PASS with notes at `1111111`" }], sha), "older", "a pass on an older version doesn't count");
assert.equal(legalVerdict([{ body: `## Legal: PASS at ${sha}` }, { body: `## Legal: CHANGES NEEDED at ${sha}` }], sha), null, "the newest verdict wins");
assert.equal(approvedOn([{ body: 'Owner approval (2026-12-26, chat): "merge #1"', created_at: "2026-12-26T15:00:00Z", user: { type: "User" } }]), "2026-12-26");
assert.equal(approvedOn([{ body: 'Owner approval (2026-12-26, chat): "merge #1"', created_at: "2026-12-26T15:00:00Z", user: { type: "Bot" } }]), null);
assert.equal(dueDate("30 posts, one each weekday from January 4", NOW), "2027-01-04");
assert.equal(dueDate("The owner said on Dec 11, 2026", NOW), null, "a date that has passed is not a deadline");

/* ---- the file ---- */
const S = t => Math.round(t / 1000), row = (n, at, over = {}) => Object.assign([n, "Words " + n, "t", S(at - 3600e3), S(at), "n", 0], over);
const file = (rows, over = {}) => ({ ...emptyFile(), built: NOW, from: NOW - 60 * DAY, repo: "example/sprout", rows, openAt: NOW, ...over });
const many = Array.from({ length: 30 }, (_, i) => row(i, NOW - DAY + i * 1000));
assert.throws(() => mergeWindow(file([...many]), [], NOW - 3 * DAY, NOW, NOW), /returned 0 changes for days that had 30/, "an empty answer never wipes good days");
assert.equal(mergeWindow(file([...many]), [row(99, NOW)].concat(many.slice(0, 20)), NOW - 3 * DAY, NOW, NOW).rows.length, 21);
assert.equal(mergeWindow(file([row(1, NOW - 120 * DAY)]), [], NOW - DAY, NOW, NOW).rows[0][1], "", "old changes keep their date, not their words");
assert.throws(() => validate(emptyFile()), /no changes were found at all/);
assert.deepEqual([health(null, NOW).state, health(file([], { built: NOW - 40 * 3600e3 }), NOW).state, health(file([], { trouble: { why: "x" } }), NOW).state, health(file([]), NOW).state], ["empty", "late", "failed", "fresh"]);
assert.equal(TZ, "UTC");
assert.equal(dayOf(Date.parse("2026-12-28T03:00:00Z")), "2026-12-28", "days are UTC days by default");
const item = { number: 7, title: "Revert \"x\"", body: "", labels: [], user: { type: "User", login: "a" }, created_at: "2026-12-27T10:00:00Z", pull_request: { merged_at: "2026-12-27T11:00:00Z" } };
assert.equal(rowFromSearch(item)[6], 1, "a taken-back change is marked");
assert.equal(rowFromPull({ number: 8, title: "Revert \"y\"", body: "", labels: [], user: { type: "User", login: "a" }, created_at: "2026-12-27T10:00:00Z", merged_at: "2026-12-27T11:00:00Z" })[6], 1, "pulls-list rows mark taken-back changes too");

/* ---- view: shapes are kinds, not apps ---- */
{
  const f = file([row(1, NOW, { 1: "People can save a page", 5: "n" }), row(2, NOW, { 1: "Stop the crash", 5: "f" }), row(3, NOW, { 1: "Bigger buttons", 5: "b" }), row(4, NOW, { 1: "Update parts", 5: "u" })]);
  const v = view(f, { now: NOW });
  assert.equal(v.shapes.length, 4);
  assert.deepEqual(v.shapes.map(s => s.id), ["n", "f", "b", "u"]);
  assert.equal(v.repo, "example/sprout");
  assert.ok(v.rows.every(r => r[0] >= 0 && r[0] <= 3));
  assert.ok(!JSON.stringify(v).includes("@"), "view payload has no email");
}

console.log("shape: ok");
