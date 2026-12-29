/* Small settings for one Shipsong picture: which repo, when a day starts, and a colour for each kind of change. */

export const REPO = "example/sprout";
export const TZ = "UTC";

/* n = new, f = fixed, b = nicer (better), u = upkeep */
export const KINDS = ["n", "f", "b", "u"];

export const KIND_META = {
  n: { name: "New", label: "New things", color: "#2BDEC4", ink: "#2B0716" },
  f: { name: "Fixed", label: "Fixes", color: "#FF5A3C", ink: "#FFFFFF" },
  b: { name: "Nicer", label: "Made nicer", color: "#3069F6", ink: "#FFFFFF" },
  u: { name: "Upkeep", label: "Upkeep", color: "#C68B39", ink: "#2B0716" },
};
