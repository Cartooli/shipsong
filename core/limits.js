/* Pure counters for the lookup service. Durable Objects call these so the rules stay testable offline. */

/* GitHub API call units per UTC day. Kept low so worst-case Workers + DO usage stays well under Paid included. */
export const DEFAULT_DAILY_CAP = 20_000;
export const DEFAULT_VISITOR_LIMIT = 30;
/* Max GitHub REST pages reserved up front per lookup (closed list + open list). */
export const MAX_GITHUB_CALLS_PER_LOOKUP = 4;
export const MAX_LIST_PAGES = 2;

/* Claim n GitHub-bound lookups for the UTC day. The cap-th claim is allowed; the next is refused. */
export function claimDaily(current, n = 1, cap = DEFAULT_DAILY_CAP) {
  const have = Number(current) || 0;
  const take = Number(n) || 0;
  if (take < 1) return { ok: true, count: have, claimed: 0 };
  if (have + take > cap) return { ok: false, reason: "busy", count: have, claimed: 0 };
  return { ok: true, count: have + take, claimed: take };
}

/* One visitor request toward the per-IP hourly limit. */
export function claimVisitor(current, limit = DEFAULT_VISITOR_LIMIT) {
  const have = Number(current) || 0;
  if (have >= limit) return { ok: false, reason: "visitor_limit", count: have };
  return { ok: true, count: have + 1 };
}

/* One atomic decision for a lookup: visitor slot + reserved GitHub budget. */
export function beginLookupState({
  visitorCount = 0,
  dailyCount = 0,
  githubBudget = MAX_GITHUB_CALLS_PER_LOOKUP,
  dailyCap = DEFAULT_DAILY_CAP,
  visitorLimit = DEFAULT_VISITOR_LIMIT,
} = {}) {
  const visitor = claimVisitor(visitorCount, visitorLimit);
  if (!visitor.ok) return { ok: false, reason: "visitor_limit", visitorCount, dailyCount };
  const daily = claimDaily(dailyCount, githubBudget, dailyCap);
  if (!daily.ok) return { ok: false, reason: "busy", visitorCount, dailyCount };
  return {
    ok: true,
    reason: null,
    visitorCount: visitor.count,
    dailyCount: daily.count,
    githubBudget,
  };
}

export function utcDayKey(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function utcHourKey(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 13); /* YYYY-MM-DDTHH */
}

export function isWorkersDevHost(hostname) {
  return String(hostname || "").toLowerCase().endsWith(".workers.dev");
}

/* Remembers refusals that cannot change until the UTC hour (visitor) or day (busy) rolls over. */
export function createRefusalMemory(maxVisitors = 1000) {
  let busyDay = "";
  let hour = "";
  let visitors = new Set();
  return {
    get(ip, now = Date.now()) {
      if (busyDay === utcDayKey(now)) return "busy";
      if (hour === utcHourKey(now) && visitors.has(ip)) return "visitor_limit";
      return null;
    },
    remember(reason, ip, now = Date.now()) {
      if (reason === "busy") { busyDay = utcDayKey(now); return; }
      if (reason !== "visitor_limit") return;
      if (hour !== utcHourKey(now)) { hour = utcHourKey(now); visitors = new Set(); }
      if (visitors.size < maxVisitors) visitors.add(ip);
    },
  };
}
