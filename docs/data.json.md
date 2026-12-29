# `data.json` format

Shipsong's picture page (`core/render/`) loads `./data.json` and draws it. Nothing on the page writes back.

The sample in this repo is a **view payload**: the shape already prepared for the page (what `view()` in `core/shape.js` returns). On GitHub Actions, `core/read-github.mjs` builds the same shape from the repo's pull requests and publishes it with the Shipsong workflow.

## Top level

| Field | Meaning |
| --- | --- |
| `v` | Format version. Always `1`. |
| `today` | Calendar day of the picture, `YYYY-MM-DD`, in the file's timezone. |
| `repo` | GitHub repo as `owner/name`. |
| `timezone` | IANA timezone used for day boundaries (sample uses `UTC`). |
| `built` | When this file was built, as Unix milliseconds. |
| `openAt` | When open changes were last read, as Unix milliseconds. |
| `from` | Oldest day kept, `YYYY-MM-DD`. |
| `health` | `{ ok, state, hours }` — `fresh`, `late`, `failed`, or `empty`. |
| `trouble` | Plain-language reason if the last build failed, or `null`. |
| `why` | Map of reason keys to short neutral sentences shown for open changes (for example `delete` → "It removes something.", `kids` → "It touches personal data."). Keys and colours stay fixed; only the wording is public-facing. |
| `shapes` | The four bouncing shapes: new, fixed, nicer, upkeep. |
| `months` | Up to three month keys (`YYYY-MM`) with day-by-day words. |
| `rows` | Changes in those months. |
| `year` | Compact day totals for the year strip. |
| `open` | Open pull requests that may need a decision on GitHub. |
| `unread` | How many open changes had tests that could not be read. |

## `shapes[]`

Each entry is one kind of change for this single repo:

```json
{ "id": "n", "name": "New", "what": "New things", "color": "#2BDEC4", "ink": "#2B0716" }
```

`id` is `n` (new), `f` (fixed), `b` (nicer), or `u` (upkeep). `ink` is the text colour that reads on top of `color`.

## `rows[]`

Each row is:

```text
[kindIndex, day, kind, secondsOpen, takenBack, number, words, source]
```

- `kindIndex` — index into `shapes` (0–3).
- `day` — `YYYY-MM-DD` when it went live.
- `kind` — same as `shapes[kindIndex].id`.
- `secondsOpen` — seconds from opened to live.
- `takenBack` — `1` if the change was reverted, else `0`.
- `number` — pull request number.
- `words` — plain words for people (already scrubbed of emails and phone numbers).
- `source` — `p` plain-words line, `t` title, `w` after-note, or `s` shop-talk title.

## Building a view from raw rows

`core/shape.js` also understands a raw file:

```json
{
  "v": 1,
  "built": 0,
  "from": 0,
  "repo": "example/sprout",
  "rows": [[number, line, source, openedSec, mergedSec, kind, takenBack], ...],
  "open": [],
  "openAt": 0,
  "trouble": null
}
```

Call `view(file)` to produce the payload the page loads. Regenerate the sample with:

```bash
node test/sample.mjs
```
