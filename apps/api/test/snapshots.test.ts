import { canonicalizeMapState, DEFAULT_MAP_STATE, type MapState } from "@meridian/contracts";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, MAX_SNAPSHOT_BODY_BYTES } from "../src/app";
import { createDatabase, type Database } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { rateLimits, snapshots } from "../src/db/schema";
import { generateSnapshotId, purgeExpiredSnapshots } from "../src/snapshots/repository";

const POSTGIS_IMAGE =
  "postgis/postgis:18-3.6-alpine@sha256:c53a483fc274072dfa02cd491efa79f3c8ae0a10774a0ece6c9c53b6a632cdef";
const ADMIN_TOKEN = "a".repeat(40);
const DAY_MS = 86_400_000;

let container: StartedPostgreSqlContainer;
let db: Database;
let pool: Pool;
let clock = new Date("2026-12-26T12:00:00Z");
let logs: Record<string, unknown>[] = [];

function app(options: { rateLimitPerHour?: number | undefined } = {}) {
  return createApp({
    db,
    adminToken: ADMIN_TOKEN,
    rateLimitSecret: "s".repeat(40),
    snapshotTtlDays: 30,
    rateLimitPerHour: options.rateLimitPerHour ?? 1000,
    now: () => clock,
    log: (entry) => logs.push(entry),
  });
}

function post(body: unknown, ip = "203.0.113.7", limit?: number) {
  return app({ rateLimitPerHour: limit }).request(
    "/api/snapshots",
    { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } },
    { ip },
  );
}

const state: MapState = {
  ...DEFAULT_MAP_STATE,
  camera: { lng: 38.74, lat: 9.03, zoom: 11, pitch: 30, bearing: 10 },
  basemap: "dark",
};

beforeAll(async () => {
  container = await new PostgreSqlContainer(POSTGIS_IMAGE).start();
  ({ db, pool } = createDatabase(container.getConnectionUri()));
  await runMigrations(db);
}, 180_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

beforeEach(async () => {
  await db.delete(snapshots);
  await db.delete(rateLimits);
  clock = new Date("2026-12-26T12:00:00Z");
  logs = [];
});

describe("snapshot ids", () => {
  it("are 22-char base64url strings carrying 128 random bits, with no repeats", () => {
    const ids = Array.from({ length: 10_000 }, generateSnapshotId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

describe("creating and reading", () => {
  it("stores the canonical state and serves it with noindex and bounded caching", async () => {
    const created = await post({ state });
    expect(created.status).toBe(201);
    const { id, expiresAt } = (await created.json()) as { id: string; expiresAt: string };
    expect(new Date(expiresAt).getTime()).toBe(clock.getTime() + 30 * DAY_MS);

    const read = await app().request(`/api/snapshots/${id}`);
    expect(read.status).toBe(200);
    expect(read.headers.get("x-robots-tag")).toBe("noindex");
    expect(read.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(((await read.json()) as { state: MapState }).state).toEqual(canonicalizeMapState(state));
  });

  it("is idempotent for canonically equal states", async () => {
    const first = (await (await post({ state })).json()) as { id: string };
    const nudged = { ...state, camera: { ...state.camera, lng: 38.740001 } };
    const second = await post({ state: nudged });
    expect(second.status).toBe(200);
    expect(((await second.json()) as { id: string }).id).toBe(first.id);
  });

  it("rejects invalid states without leaking internals", async () => {
    const response = await post({ state: { ...state, camera: { lat: "north" } } });
    expect(response.status).toBe(400);
    const body = JSON.stringify(await response.json());
    expect(body).not.toMatch(/stack|postgres|select/i);
  });

  it("rejects oversized bodies before parsing", async () => {
    const response = await post({ state, padding: "x".repeat(MAX_SNAPSHOT_BODY_BYTES) });
    expect(response.status).toBe(413);
  });

  it("returns 404 for malformed and unknown ids", async () => {
    expect((await app().request("/api/snapshots/short")).status).toBe(404);
    expect((await app().request(`/api/snapshots/${"A".repeat(22)}`)).status).toBe(404);
  });

  it("never logs the state itself", async () => {
    await post({ state });
    expect(JSON.stringify(logs)).not.toContain("camera");
  });
});

describe("expiry", () => {
  it("returns 410 once expired and revives the same id when the state is shared again", async () => {
    const { id } = (await (await post({ state })).json()) as { id: string };
    clock = new Date(clock.getTime() + 31 * DAY_MS);
    expect((await app().request(`/api/snapshots/${id}`)).status).toBe(410);

    const again = await post({ state });
    expect(again.status).toBe(200);
    expect(((await again.json()) as { id: string }).id).toBe(id);
    expect((await app().request(`/api/snapshots/${id}`)).status).toBe(200);
  });

  it("purges rows that expired before the cutoff", async () => {
    await post({ state });
    const purged = await purgeExpiredSnapshots(db, new Date(clock.getTime() + 60 * DAY_MS));
    expect(purged).toBe(1);
  });
});

describe("pinning", () => {
  it("requires the admin token and then never expires", async () => {
    const { id } = (await (await post({ state })).json()) as { id: string };
    const pin = (authorization?: string) =>
      app().request(`/api/snapshots/${id}/pin`, {
        method: "POST",
        headers: authorization ? { authorization } : {},
      });
    expect((await pin()).status).toBe(401);
    expect((await pin(`Bearer ${"b".repeat(40)}`)).status).toBe(401);
    expect((await pin(`Bearer ${ADMIN_TOKEN}`)).status).toBe(200);

    clock = new Date(clock.getTime() + 400 * DAY_MS);
    const read = await app().request(`/api/snapshots/${id}`);
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await purgeExpiredSnapshots(db, clock)).toBe(0);
  });
});

describe("rate limiting", () => {
  it("allows the limit per client per hour, then answers 429 with Retry-After", async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await post({ state }, "198.51.100.1", 3)).status).toBeLessThan(300);
    }
    const limited = await post({ state }, "198.51.100.1", 3);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await post({ state }, "198.51.100.2", 3)).status).toBeLessThan(300);
  });

  it("stores hashed client keys, never raw IPs", async () => {
    await post({ state }, "198.51.100.9");
    const rows = await db.select().from(rateLimits);
    expect(JSON.stringify(rows)).not.toContain("198.51.100.9");
  });
});

describe("health", () => {
  it("reports ok when the database answers", async () => {
    expect(await (await app().request("/health")).json()).toEqual({ status: "ok" });
  });
});
