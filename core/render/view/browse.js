/* Public /view page: paste github.com/owner/repo, load published data or the lookup Worker, draw with shared view.js. */
import { parseGithubRepoUrl, parseRepoSlug } from "../parse-repo.js";
import { loadRepoPicture, defaultMessage } from "../view-fetch.js";
import { LOOKUP_URL } from "./lookup.js";

const $ = s => document.querySelector(s);

function showForm(message) {
  const boot = $("#boot");
  boot.hidden = false;
  boot.innerHTML = `
    <h1>Shipsong</h1>
    <p>Paste a public GitHub repo to see its picture.</p>
    <form id="viewForm" class="view-form">
      <label class="sr" for="repoUrl">GitHub repo link</label>
      <input id="repoUrl" name="repo" type="text" autocomplete="off" spellcheck="false"
        placeholder="github.com/owner/repo" aria-describedby="viewHint">
      <button class="btn go" type="submit">Draw it</button>
    </form>
    <p id="viewHint" class="hint"></p>
    <p class="hint"><a href="../find/">Thinking of building something? See if it already exists.</a></p>
  `;
  $("#viewHint").textContent = message || "Only links that look exactly like github.com/owner/repo.";
  const form = $("#viewForm");
  const input = $("#repoUrl");
  form.onsubmit = async e => {
    e.preventDefault();
    const parsed = parseGithubRepoUrl(input.value);
    if (!parsed.ok) {
      $("#viewHint").textContent = parsed.message;
      input.focus();
      return;
    }
    history.replaceState(null, "", `?repo=${encodeURIComponent(parsed.slug)}`);
    const data = await fetchPicture(parsed);
    if (data) globalThis.shipsongPaint?.(data);
  };
  input?.focus();
}

async function fetchPicture(parsed) {
  const boot = $("#boot");
  boot.hidden = false;
  boot.innerHTML = `<h1>Shipsong</h1><p></p>`;
  boot.querySelector("p").textContent = `Getting the shapes out for ${parsed.slug}.`;

  const result = await loadRepoPicture({
    owner: parsed.owner,
    repo: parsed.repo,
    lookupBase: LOOKUP_URL,
    store: globalThis.localStorage,
    fetchImpl: globalThis.fetch,
  });

  if (!result.ok) {
    showForm(result.message || defaultMessage(result.error));
    return null;
  }
  return result.data;
}

globalThis.shipsongLoadData = async ({ boot }) => {
  const params = new URLSearchParams(location.search);
  const q = params.get("repo");
  if (q) {
    const parsed = parseRepoSlug(q);
    if (!parsed.ok) {
      showForm("Paste a link that looks exactly like github.com/owner/repo.");
      return null;
    }
    boot("Shipsong", `Getting the shapes out for ${parsed.slug}.`);
    return fetchPicture(parsed);
  }
  showForm("");
  return null;
};
