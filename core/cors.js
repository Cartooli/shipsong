/* CORS for the lookup Worker: only the Shipsong Pages origin may read responses in a browser. */

export const DEFAULT_PAGES_ORIGIN = "https://cartooli.github.io";

export function corsHeaders(requestOrigin, allowedOrigin = DEFAULT_PAGES_ORIGIN) {
  const origin = String(requestOrigin || "");
  const allowed = String(allowedOrigin || DEFAULT_PAGES_ORIGIN);
  if (!origin || origin !== allowed) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

export function isAllowedOrigin(requestOrigin, allowedOrigin = DEFAULT_PAGES_ORIGIN) {
  return String(requestOrigin || "") === String(allowedOrigin || DEFAULT_PAGES_ORIGIN);
}
