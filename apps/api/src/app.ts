import { createHash, timingSafeEqual } from "node:crypto";
import { canonicalizeMapState, encodeMapState, mapStateSchema } from "@meridian/contracts";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import type { Database } from "./db/client";
import { clientKey, consumeRateLimit } from "./rate-limit";
import { pinSnapshot, readSnapshot, storeSnapshot } from "./snapshots/repository";

export const MAX_SNAPSHOT_BODY_BYTES = 16 * 1024;
const DAY_MS = 86_400_000;
const MAX_CACHE_SECONDS = 86_400;
const SNAPSHOT_ID = /^[A-Za-z0-9_-]{22}$/;

export interface AppConfig {
  db: Database;
  adminToken: string;
  rateLimitSecret: string;
  snapshotTtlDays: number;
  rateLimitPerHour: number;
  now: () => Date;
  log: (entry: Record<string, unknown>) => void;
}

export interface AppBindings {
  ip?: string;
}

const createSnapshotSchema = z.object({ state: mapStateSchema });

function isAuthorized(header: string | undefined, token: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice("Bearer ".length));
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function createApp(config: AppConfig): Hono<{ Bindings: AppBindings }> {
  const app = new Hono<{ Bindings: AppBindings }>();
  app.use(secureHeaders());

  app.onError((error, c) => {
    config.log({ event: "api.error", path: c.req.path, message: error.message });
    return c.json({ error: "internal_error" }, 500);
  });

  app.get("/health", async (c) => {
    try {
      await config.db.execute(sql`select 1`);
      return c.json({ status: "ok" });
    } catch {
      return c.json({ status: "degraded" }, 503);
    }
  });

  app.post(
    "/api/snapshots",
    bodyLimit({
      maxSize: MAX_SNAPSHOT_BODY_BYTES,
      onError: (c) => c.json({ error: "payload_too_large" }, 413),
    }),
    async (c) => {
      const now = config.now();
      const limit = await consumeRateLimit(config.db, {
        key: clientKey({ ip: c.env?.ip, secret: config.rateLimitSecret, now }),
        limit: config.rateLimitPerHour,
        now,
      });
      if (!limit.allowed) {
        c.header("Retry-After", String(limit.retryAfterSeconds));
        return c.json({ error: "rate_limited" }, 429);
      }
      const body: unknown = await c.req.json().catch(() => undefined);
      const parsed = createSnapshotSchema.safeParse(body);
      if (!parsed.success) {
        return c.json(
          { error: "invalid_state", fields: z.flattenError(parsed.error).fieldErrors },
          400,
        );
      }
      const state = canonicalizeMapState(parsed.data.state);
      const encoded = encodeMapState(state);
      const stored = await storeSnapshot(config.db, {
        stateHash: sha256Hex(encoded),
        state,
        sizeBytes: encoded.length,
        expiresAt: new Date(now.getTime() + config.snapshotTtlDays * DAY_MS),
      });
      config.log({
        event: "snapshot.stored",
        id: stored.id,
        bytes: encoded.length,
        created: stored.created,
      });
      return c.json(
        { id: stored.id, expiresAt: stored.expiresAt?.toISOString() ?? null },
        stored.created ? 201 : 200,
      );
    },
  );

  app.get("/api/snapshots/:id", async (c) => {
    const id = c.req.param("id");
    c.header("X-Robots-Tag", "noindex");
    if (!SNAPSHOT_ID.test(id)) return c.json({ error: "not_found" }, 404);
    const now = config.now();
    const result = await readSnapshot(config.db, id, now);
    if (result.kind === "missing") return c.json({ error: "not_found" }, 404);
    if (result.kind === "expired") return c.json({ error: "expired" }, 410);
    const state = mapStateSchema.safeParse(result.state);
    if (!state.success) {
      config.log({ event: "snapshot.unreadable", id });
      return c.json({ error: "unreadable" }, 422);
    }
    const remaining = result.expiresAt
      ? Math.floor((result.expiresAt.getTime() - now.getTime()) / 1000)
      : Number.POSITIVE_INFINITY;
    c.header(
      "Cache-Control",
      result.expiresAt
        ? `public, max-age=${Math.max(0, Math.min(remaining, MAX_CACHE_SECONDS))}`
        : "public, max-age=31536000, immutable",
    );
    return c.json({ state: state.data, expiresAt: result.expiresAt?.toISOString() ?? null });
  });

  app.post("/api/snapshots/:id/pin", async (c) => {
    if (!isAuthorized(c.req.header("Authorization"), config.adminToken)) {
      return c.json({ error: "unauthorized" }, 401);
    }
    const id = c.req.param("id");
    if (!SNAPSHOT_ID.test(id)) return c.json({ error: "not_found" }, 404);
    if (!(await pinSnapshot(config.db, id))) return c.json({ error: "not_found" }, 404);
    config.log({ event: "snapshot.pinned", id });
    return c.json({ id, expiresAt: null });
  });

  return app;
}
