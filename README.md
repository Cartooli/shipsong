# Shipsong

A cheerful, bouncing picture of what a single GitHub repo shipped.

Four friendly shapes — **New**, **Fixed**, **Nicer**, and **Upkeep** — drop into a pile and grow with each change. Tap a shape to read the plain words from each change. Watch the month play back day by day, or flip through Days and Open.

Use this repository as a template to get your own Shipsong page, hosted for free on GitHub Pages.

## Set up your own page

1. Click **Use this template** and create a **public** repository (free Pages hosting needs a public repo).
2. In that repo open **Settings → Pages**, set **Source** to **GitHub Actions**, and save.
3. Open **Settings → Actions → General**, under **Workflow permissions** choose **Read repository contents and packages permissions**, and save.
4. Open the **Actions** tab, select the **shipsong** workflow, and click **Run workflow**.

When it finishes, your picture is at `https://<you>.github.io/<this-repo>/`. The page shows a friendly **last updated** time.

### Good to know

- Free Pages hosting needs a **public** repo, so pull request titles on that repo are public too.
- GitHub pauses scheduled workflows after about **60 days** with no activity in the repo. Push a commit or run the workflow by hand to wake it up; the page's "last updated" line tells you how fresh the picture is.
- Optional: edit `core/settings.js` if you want a different timezone than UTC (the colours live there too).

## Look up any public repo

The `/view` page on this project's Pages site lets anyone paste a `github.com/owner/repo` link and see that repo's Shipsong picture.

1. First it tries the repo's own published file at `https://<owner>.github.io/<repo>/data.json` (if that template page is set up).
2. If that file is missing, it asks a small Cloudflare Worker lookup service, which reads public pull requests from GitHub and shapes them the same way.
3. The browser keeps each result for one hour so repeat visits stay light.

Only links that look exactly like `github.com/owner/repo` are accepted. Private repos, missing repos, a full day of lookups, and too many lookups from one network each get a plain-language message.

### Caps and limits

- **Daily cap:** each lookup reserves up to **4** GitHub API calls (2 pages for merged PRs, 2 for open) in **one** Durable Object request. Once reserved units reach **20,000** in a UTC day (`DAILY_LOOKUP_CAP`), further lookups get a “busy today” answer until midnight UTC. That is at most **5,000** accepted lookups/day, or **155,000** per 31-day month, each using one Workers request and one Durable Object request (Workers Paid includes **10M** and **1M**).
- **What the cap does not cover:** refused, invalid and health-check requests still count as Workers requests, and code in a Worker cannot stop them arriving. Repeat refusals are remembered in memory to skip the Durable Object, but each Worker instance has its own memory, so that is best effort. A flood could still pass the included amounts and add cost on Workers Paid. On Workers Free, requests fail at the daily limit instead of being billed.
- **Page cap:** very active repos may show an incomplete picture, because only the first 2 pages (up to 200 pull requests) of each list are read.
- **Per visitor:** at most **30** lookup-service requests per hour per IP (same Durable Object call).
- Edge Cache API is used only when the Worker is not on `*.workers.dev`. On the default `workers.dev` host the platform cache often does nothing, so do not rely on it there; the browser still keeps each result for one hour.

### Deploy the lookup Worker

From the `worker/` folder (Cloudflare account already set up; free or included Workers features only; `workers.dev` URL, no custom domain):

```bash
cd worker
npx wrangler deploy
npx wrangler secret put GITHUB_READ_TOKEN
```

Basic Workers logs stay on; tracing is off on purpose to keep usage low. Create the token as a **fine-grained** GitHub personal access token with **no repository access** and an expiry date. The service only reads public repos, so the token needs no scopes. After deploy, put the printed Worker URL into `core/render/view/lookup.js` (it starts empty on purpose).

## Already built?

The `/find` page takes what you are thinking of building and says whether a public GitHub repo with 1,000+ stars and an open source license already does it: **yes**, **partly** or **no close match**. MIT, Apache 2.0 and BSD count by default; a tick box adds other open source licenses. Each result links to its Shipsong picture.

- It runs in the visitor's browser against GitHub's public search. No token, no server, no cost.
- GitHub allows about 10 searches a minute from one network, and one check uses up to 8. If it runs out, the page says it couldn't finish instead of saying no.
- It reads what the idea means before searching: kinds of software ("book time with me" is meeting booking), products people name ("like Trello"), and single-letter typos. The lists are plain data in `core/render/find-words.js`; a missing kind is a one-line addition.
- It matches that against names, descriptions and topics, and each result says why it is there. No AI model: the same idea and the same search answers give the same result. A kind of software the lists don't know is matched word for word, so it can still be missed.
- `node test/find-eval.mjs <cache-dir>` scores it against real GitHub search on the ideas in `test/find-ideas.json` (needs the `gh` CLI; not part of `npm test`).

## Local sample

The sample in this repo draws made-up data for `example/sprout` from `core/render/data.json`. Nothing on the page can change your repo; it only draws the picture.

```bash
npm ci                        # install exactly what the lockfile lists
node test/sample.mjs          # refresh the sample data.json
npm start                     # open the picture at http://127.0.0.1:3000 (also /view/)
npm test                      # shaping, reader, viewer, find, Worker (wrangler), and leak checks
npm run test:browser          # picture checks in a real browser (needs Google Chrome)
```

See [docs/data.json.md](docs/data.json.md) for the data format.
