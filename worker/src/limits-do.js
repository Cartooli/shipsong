/* Atomic daily GitHub budget + per-IP hourly visitor limit — one RPC per lookup. */
import { DurableObject } from "cloudflare:workers";
import {
  beginLookupState, utcDayKey, utcHourKey,
  DEFAULT_DAILY_CAP, DEFAULT_VISITOR_LIMIT, MAX_GITHUB_CALLS_PER_LOOKUP,
} from "../../core/limits.js";

export class LookupLimits extends DurableObject {
  /* Single Durable Object request: check visitor + reserve the whole GitHub budget for this lookup. */
  async beginLookup({
    ip,
    githubBudget = MAX_GITHUB_CALLS_PER_LOOKUP,
    dailyCap = DEFAULT_DAILY_CAP,
    visitorLimit = DEFAULT_VISITOR_LIMIT,
    now = Date.now(),
  } = {}) {
    const day = utcDayKey(now);
    const hour = utcHourKey(now);
    const dayKey = `day:${day}`;
    const ipKey = `ip:${String(ip || "unknown")}:${hour}`;
    const visitorCount = (await this.ctx.storage.get(ipKey)) || 0;
    const dailyCount = (await this.ctx.storage.get(dayKey)) || 0;
    const result = beginLookupState({
      visitorCount,
      dailyCount,
      githubBudget,
      dailyCap: Number(dailyCap) || DEFAULT_DAILY_CAP,
      visitorLimit: Number(visitorLimit) || DEFAULT_VISITOR_LIMIT,
    });
    if (!result.ok) return result;
    await this.ctx.storage.put(ipKey, result.visitorCount);
    await this.ctx.storage.put(dayKey, result.dailyCount);
    return result;
  }
}
