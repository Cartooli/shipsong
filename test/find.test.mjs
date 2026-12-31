/* The /find rules: words from an idea, the searches, licenses, and when it may say yes or no. */
import assert from "node:assert/strict";
import {
  parseIdea, buildQueries, judge, verdictFor, runSearch, mentions, licenseKind, isList,
  correct, MAX_QUERIES, MIN_STARS,
} from "../core/render/find-logic.js";
import { INTENTS, PRODUCTS } from "../core/render/find-words.js";

const words = p => p.concepts.map(c => c.word);
const repo = (name, description, extra = {}) => ({
  full_name: `example/${name}`, name, description, topics: [], stargazers_count: 2000,
  license: { spdx_id: "MIT" }, pushed_at: "2026-01-01T00:00:00Z", ...extra,
});

/* words */
assert.deepEqual(words(parseIdea("an app for cron job monitoring")), ["cron", "job", "monitoring"]);
assert.deepEqual(words(parseIdea("self-hosted scheduling and booking like Calendly")), ["meeting booking"]);
assert.deepEqual(parseIdea("self-hosted scheduling and booking like Calendly").like, ["calendly"]);
/* a product we know stands for its kind of software; one we don't stays a name */
assert.deepEqual(words(parseIdea("open source Calendly alternative")), ["meeting booking"]);
assert.equal(parseIdea("open source Calendly alternative").nameOnly, true);
assert.deepEqual(words(parseIdea("open source Zorbly alternative")), ["zorbly"]);
assert.equal(parseIdea("open source Zorbly alternative").nameOnly, true);
assert.deepEqual(words(parseIdea("the app for my")), []);
assert.equal(words(parseIdea("red green blue cyan teal pink gold")).length, 5);

/* searches */
for (const idea of ["feature flags", "PDF signing", "dog walking route planner for apartment buildings", "DocuSign alternative"]) {
  const qs = buildQueries(parseIdea(idea));
  assert.ok(qs.length >= 3 && qs.length <= MAX_QUERIES, `${idea}: ${qs.length}`);
  assert.equal(new Set(qs).size, qs.length);
  assert.ok(qs.every(q => q.includes(`stars:>=${MIN_STARS}`)));
}
assert.ok(buildQueries(parseIdea("feature flags")).some(q => q.startsWith("topic:feature-flags")));
assert.deepEqual(buildQueries(parseIdea("")), []);

/* wording */
const [sched] = parseIdea("scheduling").concepts;
assert.ok(mentions("An appointment booker", sched));
assert.ok(mentions("Job Scheduler", sched));
assert.ok(!mentions("A photo album", sched));

/* meaning: plain sentences and synonyms reach the kind of software */
for (const [idea, kind] of [
  ["let customers book time with me", "meeting booking"],
  ["get notified when my website goes down", "uptime monitoring"],
  ["turn long web addresses into tiny ones", "URL shortener"],
  ["keep track of my billable hours", "time tracking"],
  ["cards on a board like Trello", "kanban board"],
  ["back up my phone photos", "photo library and backup"],
]) assert.ok(words(parseIdea(idea)).includes(kind), `${idea}: ${words(parseIdea(idea))}`);
assert.ok(Object.values(PRODUCTS).every(id => INTENTS[id]), "every product points at a real kind");

/* a product name that is also a word is only the product when it is offered as one */
for (const idea of ["greenhouse watering monitor", "linear regression library", "pocket money for kids"]) assert.deepEqual(parseIdea(idea).like, [], idea);
for (const idea of ["like Linear", "Ghost alternative", "Notion"]) assert.equal(parseIdea(idea).like.length, 1, idea);

assert.deepEqual(words(parseIdea("like Pingdom, tell me when my websites go down")), ["uptime monitoring"]);

/* typos: fixed when one known word is nearest, shown, and left alone on request */
for (const [from, to] of [["shortner", "shortener"], ["pasword", "password"], ["signiture", "signature"], ["calendy", "calendly"], ["invocing", "invoicing"], ["databse", "database"]]) assert.equal(correct(from), to);
for (const real of ["about", "paying", "studio", "apartment", "walking", "chart", "steam", "receipt", "brain", "relatives"]) assert.equal(correct(real), real);
assert.deepEqual(parseIdea("pasword manger").corrected, [["pasword", "password"], ["manger", "manager"]]);
assert.deepEqual(parseIdea("pasword manger", { fix: false }).corrected, []);
assert.deepEqual(words(parseIdea("pasword manger", { fix: false })), ["pasword", "manger"]);

/* the same idea reads the same way every time */
assert.deepEqual(buildQueries(parseIdea("book a haircut online")), buildQueries(parseIdea("book a haircut online")));

/* a repo that uses other words is found, says why, and the other meaning is set apart */
{
  const idea = parseIdea("let customers book time with me");
  const out = judge([
    repo("diy", "Scheduling infrastructure for absolutely everyone", { stargazers_count: 50000 }),
    repo("cronny", "Job scheduling library", { stargazers_count: 90000 }),
  ], idea);
  assert.deepEqual(out.matches.map(x => x.repo.name), ["diy"]);
  assert.deepEqual(out.otherSense.map(x => x.repo.name), ["cronny"]);
  assert.equal(out.close.length, 0);
  assert.match(out.matches[0].s.why.join(), /meeting booking: "scheduling" in the description/);
}
{
  const out = judge([
    repo("someday", "Calendar availability picker, a Calendly alternative"),
    repo("big", "Scheduling for everyone", { stargazers_count: 5000 }),
  ], parseIdea("scheduling like Calendly"));
  assert.deepEqual(out.matches.map(x => x.repo.name), ["someday", "big"], "naming the product outranks size");
}

/* licenses */
assert.equal(licenseKind(repo("a", "")), "permissive");
assert.equal(licenseKind(repo("a", "", { license: { spdx_id: "AGPL-3.0" } })), "other");
assert.equal(licenseKind(repo("a", "", { license: { spdx_id: "CC0-1.0" } })), "not_open");
assert.equal(licenseKind(repo("a", "", { license: { spdx_id: "NOASSERTION" } })), "unclear");
assert.equal(licenseKind(repo("a", "", { license: null })), "none");

/* judging */
const flags = parseIdea("feature flags");
const set = [
  repo("flagger", "Feature flags for your app"),
  repo("agpl", "Feature flags server", { license: { spdx_id: "AGPL-3.0" } }),
  repo("small", "Feature flags", { stargazers_count: 999 }),
  repo("awesome-flags", "A curated list of feature flag tools"),
  repo("photos", "Photo album"),
];
let j = judge(set, flags);
assert.deepEqual(j.matches.map(x => x.repo.name), ["flagger"]);
assert.deepEqual(j.unlicensed.map(x => x.repo.name), ["agpl"]);
assert.equal(j.lists, 1);
assert.equal(j.verdict, "yes");
j = judge(set, flags, { includeOther: true });
assert.deepEqual(j.matches.map(x => x.repo.name).sort(), ["agpl", "flagger"]);
assert.ok(isList(repo("awesome-selfhosted", "")));

/* a passing mention far apart is only close */
j = judge([repo("kit", "Screenshot everything, then later on you might also want to write some code")], parseIdea("screenshot code"));
assert.equal(j.verdict, "close");

/* most of three words is close; one of two is nothing */
assert.equal(judge([repo("x", "cron job runner")], parseIdea("cron job monitoring")).verdict, "close");
assert.equal(judge([repo("x", "cron runner")], parseIdea("cron backups")).verdict, "no");

/* a product we don't know plus one everyday word needs the product */
assert.equal(judge([repo("x", "Kiosk runner")], parseIdea("kiosk like Zorbly")).verdict, "close");
const likeIdea = parseIdea("scheduling like Calendly");
assert.equal(judge([repo("sched", "Job scheduling library")], likeIdea).verdict, "no");
assert.equal(judge([repo("someday", "Scheduling page, a Calendly alternative")], likeIdea).verdict, "yes");
assert.equal(judge([repo("someday", "A Calendly alternative")], parseIdea("Calendly alternative")).verdict, "yes");

/* search: rate limit and errors never turn into a "no" */
const reply = (status, body, headers = {}) => ({ ok: status < 400, status, json: async () => body, headers: { get: k => headers[k] ?? null } });
let calls = 0;
const limited = await runSearch(["a", "b", "c"], {
  fetchImpl: async () => (++calls === 1
    ? reply(200, { items: [repo("forked", "x", { fork: true }), repo("secret", "x", { private: true }), repo("ok", "x")] })
    : reply(403, {}, { "x-ratelimit-reset": "2000000000" })),
});
assert.equal(calls, 2, "stops asking once limited");
assert.deepEqual(limited.repos.map(r => r.name), ["ok"]);
assert.equal(limited.ran.length, 1);
assert.equal(limited.failed.length, 2);
assert.equal(limited.retryAt, 2e12);
assert.equal(verdictFor({ verdict: "no" }, limited), "unfinished");
assert.equal(verdictFor({ verdict: "close" }, limited), "unfinished");
assert.equal(verdictFor({ verdict: "yes" }, limited), "yes");
const down = await runSearch(["a"], { fetchImpl: async () => { throw new Error("offline"); } });
assert.equal(verdictFor({ verdict: "no" }, down), "unfinished");

console.log("find: ok");
