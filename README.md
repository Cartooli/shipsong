# Shipsong

A cheerful, bouncing picture of what a single GitHub repo shipped.

Four friendly shapes — **New**, **Fixed**, **Nicer**, and **Upkeep** — drop into a pile and grow with each change. Tap a shape to read the builders' own plain words. Watch the month play back day by day, or flip through Days and Open.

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

- **Daily cap:** each lookup reserves up to **4** GitHub API calls (2 pages for merged PRs, 2 for open) in **one** Durable Object request. Once reserved units reach **20,000** in a UTC day (`DAILY_LOOKUP_CAP`), further lookups get a “busy today” answer until midnight UTC. That is at most **5,000** lookups/day, or about **155,000** Workers requests and **155,000** Durable Object requests per 31-day month — well under the Workers Paid included **10M** Workers requests and **1M** Durable Object requests.
- **Per visitor:** at most **30** lookup-service requests per hour per IP (same Durable Object call).
- Edge Cache API is used only when the Worker is not on `*.workers.dev`. On the default `workers.dev` host the platform cache often does nothing, so do not rely on it there; the browser still keeps each result for one hour.

### Deploy the lookup Worker

From the `worker/` folder (Cloudflare account already set up; free or included Workers features only; `workers.dev` URL, no custom domain):

```bash
cd worker
npx wrangler deploy
npx wrangler secret put GITHUB_READ_TOKEN
```

Basic Workers logs stay on; tracing is off on purpose so this Worker never adds cost. Create the token as a **fine-grained** GitHub personal access token with **no repository access** and an expiry date. The service only reads public repos, so the token needs no scopes. After deploy, put the printed Worker URL into `core/render/view/lookup.js` (it starts empty on purpose).

## Local sample

The sample in this repo draws made-up data for `example/sprout` from `core/render/data.json`. Nothing on the page can change your repo; it only draws the picture.

```bash
node test/sample.mjs          # refresh the sample data.json
npx --yes serve core/render   # open the picture locally (also /view/)
npm test                      # shaping, reader, viewer, Worker (wrangler), and leak checks
```

See [docs/data.json.md](docs/data.json.md) for the data format.
