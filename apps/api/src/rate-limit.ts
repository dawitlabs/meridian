import { createHmac } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import type { Database } from "./db/client";
import { rateLimits } from "./db/schema";

const HOUR_MS = 3_600_000;

export function clientKey(options: { ip: string | undefined; secret: string; now: Date }): string {
  const day = options.now.toISOString().slice(0, 10);
  return createHmac("sha256", options.secret)
    .update(`${day}:${options.ip ?? "unknown"}`)
    .digest("hex");
}

export async function consumeRateLimit(
  db: Database,
  options: { key: string; limit: number; now: Date },
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const windowStart = new Date(Math.floor(options.now.getTime() / HOUR_MS) * HOUR_MS);
  const [row] = await db
    .insert(rateLimits)
    .values({ key: options.key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });
  const count = row?.count ?? Number.POSITIVE_INFINITY;
  const retryAfterSeconds = Math.ceil(
    (windowStart.getTime() + HOUR_MS - options.now.getTime()) / 1000,
  );
  return { allowed: count <= options.limit, retryAfterSeconds };
}

export async function purgeRateLimits(db: Database, before: Date): Promise<number> {
  const rows = await db
    .delete(rateLimits)
    .where(lt(rateLimits.windowStart, before))
    .returning({ key: rateLimits.key });
  return rows.length;
}
