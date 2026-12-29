# Shipsong

A cheerful, bouncing picture of what a single GitHub repo shipped.

Open `core/render/index.html` (served as a static page) to see four friendly shapes — **New**, **Fixed**, **Nicer**, and **Upkeep** — drop into a pile and grow with each change. Tap a shape to read the builders' own plain words. Watch the month play back day by day, or flip through Days and Open.

The sample page draws made-up data for `example/sprout` from `core/render/data.json`. Nothing on the page can change your repo; it only draws the picture.

```bash
node test/sample.mjs          # refresh the sample data.json
npx --yes serve core/render   # open the picture locally
npm test                      # shaping + leak checks
```

See [docs/data.json.md](docs/data.json.md) for the data format.

Template setup coming in the next PR.
