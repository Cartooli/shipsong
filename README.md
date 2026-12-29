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

## Local sample

The sample in this repo draws made-up data for `example/sprout` from `core/render/data.json`. Nothing on the page can change your repo; it only draws the picture.

```bash
node test/sample.mjs          # refresh the sample data.json
npx --yes serve core/render   # open the picture locally
npm test                      # shaping, reader (offline), and leak checks
```

See [docs/data.json.md](docs/data.json.md) for the data format.
