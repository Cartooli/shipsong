/* Pure counters for the lookup service. Durable Objects call these so the rules stay testable offline. */

export const DEFAULT_DAILY_CAP = 100_000;
export const DEFAULT_VISITOR_LIMIT = 30;

/* Claim n GitHub-bound lookups for the UTC day. The 100_000th claim is allowed; the next is refused. */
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

export function utcDayKey(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function utcHourKey(ms = Date.now()) {
  return new Date(ms).toISOString().slice(0, 13); /* YYYY-MM-DDTHH */
}
