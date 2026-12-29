/* Accept only github.com/owner/repo (optional https:// and www.). Anything else is rejected. */

const OWNER = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?";
const NAME = "[A-Za-z0-9._-]+";
const EXACT_URL = new RegExp(`^(?:https?:\\/\\/)?(?:www\\.)?github\\.com\\/(${OWNER})\\/(${NAME})$`, "i");
const EXACT_SLUG = new RegExp(`^(${OWNER})\\/(${NAME})$`);

function badUrl() {
  return {
    ok: false,
    error: "bad_url",
    message: "Paste a link that looks exactly like github.com/owner/repo.",
  };
}

function fromParts(owner, name) {
  if (!owner || !name || name === "." || name === ".." || name.toLowerCase().endsWith(".git")) {
    return badUrl();
  }
  return { ok: true, owner, repo: name, slug: `${owner}/${name}` };
}

/* Viewer paste box: only the github.com/owner/repo shape. */
export function parseGithubRepoUrl(input) {
  const raw = String(input || "").trim().replace(/\/+$/, "");
  const m = raw.match(EXACT_URL);
  if (!m) return badUrl();
  return fromParts(m[1], m[2]);
}

/* Worker query ?repo=owner/name — strict owner/name only, no host. */
export function parseRepoSlug(input) {
  const raw = String(input || "").trim().replace(/^\/+|\/+$/g, "");
  const m = raw.match(EXACT_SLUG);
  if (!m) {
    return {
      ok: false,
      error: "bad_url",
      message: "Use owner/repo.",
    };
  }
  return fromParts(m[1], m[2]);
}
