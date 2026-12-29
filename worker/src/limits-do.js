/* Atomic daily GitHub-lookup cap and per-IP hourly visitor limit. */
import { DurableObject } from "cloudflare:workers";
import {
  claimDaily, claimVisitor, utcDayKey, utcHourKey,
  DEFAULT_DAILY_CAP, DEFAULT_VISITOR_LIMIT,
} from "../../core/limits.js";

export class LookupLimits extends DurableObject {
  async claimGitHubLookups(n = 1, cap = DEFAULT_DAILY_CAP, now = Date.now()) {
    const day = utcDayKey(now);
    const key = `day:${day}`;
    const current = (await this.ctx.storage.get(key)) || 0;
    const result = claimDaily(current, n, Number(cap) || DEFAULT_DAILY_CAP);
    if (result.ok && result.claimed) await this.ctx.storage.put(key, result.count);
    return result;
  }

  async claimVisitorLookup(ip, limit = DEFAULT_VISITOR_LIMIT, now = Date.now()) {
    const hour = utcHourKey(now);
    const key = `ip:${String(ip || "unknown")}:${hour}`;
    const current = (await this.ctx.storage.get(key)) || 0;
    const result = claimVisitor(current, Number(limit) || DEFAULT_VISITOR_LIMIT);
    if (result.ok) await this.ctx.storage.put(key, result.count);
    return result;
  }

  async getDailyCount(now = Date.now()) {
    return (await this.ctx.storage.get(`day:${utcDayKey(now)}`)) || 0;
  }
}
