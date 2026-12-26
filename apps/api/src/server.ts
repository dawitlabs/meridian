import { createApp } from "./app";
import { createDatabase } from "./db/client";
import { runMigrations } from "./db/migrate";
import { readEnv } from "./env";
import { purgeRateLimits } from "./rate-limit";
import { purgeExpiredSnapshots } from "./snapshots/repository";

const HOUR_MS = 3_600_000;
const EXPIRED_GRACE_MS = 7 * 24 * HOUR_MS;

const env = readEnv(process.env);
const { db, pool } = createDatabase(env.DATABASE_URL);
const log = (entry: Record<string, unknown>) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));

await runMigrations(db);

const app = createApp({
  db,
  adminToken: env.ADMIN_TOKEN,
  rateLimitSecret: env.RATE_LIMIT_SECRET,
  snapshotTtlDays: env.SNAPSHOT_TTL_DAYS,
  rateLimitPerHour: env.SNAPSHOT_RATE_LIMIT_PER_HOUR,
  now: () => new Date(),
  log,
});

async function purge(): Promise<void> {
  const now = Date.now();
  try {
    const snapshots = await purgeExpiredSnapshots(db, new Date(now - EXPIRED_GRACE_MS));
    const windows = await purgeRateLimits(db, new Date(now - 2 * HOUR_MS));
    log({ event: "purge.done", snapshots, windows });
  } catch (error) {
    log({ event: "purge.failed", message: error instanceof Error ? error.message : "unknown" });
  }
}

const purgeTimer = setInterval(() => void purge(), HOUR_MS);

function clientIp(request: Request, server: Bun.Server<undefined>): string | undefined {
  if (env.TRUST_PROXY === "last-hop") {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (forwarded) return forwarded;
  }
  return server.requestIP(request)?.address;
}

const server = Bun.serve({
  port: env.PORT,
  fetch: (request, bunServer) => app.fetch(request, { ip: clientIp(request, bunServer) }),
});

log({ event: "api.started", port: server.port });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    clearInterval(purgeTimer);
    await server.stop();
    await pool.end();
    process.exit(0);
  });
}
