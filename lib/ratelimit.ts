import { headers } from "next/headers";
import { rootSql } from "./db";

/** Fixed-window counter in Postgres. Returns false when the limit is exceeded. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [r] = await rootSql()<{ count: number }[]>`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limits.window_start end
    returning count`;
  return r.count <= limit;
}

export async function clientIp() {
  const h = await headers();
  // The first X-Forwarded-For entry is whatever the client typed, so never trust it for rate limits.
  // Prefer a header set by the host's edge (TRUSTED_IP_HEADER, e.g. "cf-connecting-ip" or "x-real-ip"),
  // otherwise the entry added by the nearest proxy (the last one).
  const custom = process.env.TRUSTED_IP_HEADER?.toLowerCase();
  const pick = (custom && h.get(custom)) || h.get("cf-connecting-ip") || h.get("x-vercel-forwarded-for") || h.get("true-client-ip");
  if (pick) return pick.split(",")[0].trim();
  const hops = (h.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return hops[hops.length - 1] || h.get("x-real-ip") || "local";
}
