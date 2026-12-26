import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { snapshots } from "../db/schema";

const ID_BYTES = 16;
const MAX_ID_ATTEMPTS = 3;
const UNIQUE_VIOLATION = "23505";

export function generateSnapshotId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_BYTES));
  return Buffer.from(bytes).toString("base64url");
}

export interface StoredSnapshot {
  id: string;
  expiresAt: Date | null;
  created: boolean;
}

export type SnapshotRead =
  | { kind: "found"; state: unknown; expiresAt: Date | null }
  | { kind: "expired" }
  | { kind: "missing" };

function isIdCollision(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? error.code : undefined;
  const constraint = "constraint" in error ? error.constraint : undefined;
  return code === UNIQUE_VIOLATION && constraint === "snapshots_pkey";
}

async function upsert(
  db: Database,
  input: { id: string; stateHash: string; state: unknown; sizeBytes: number; expiresAt: Date },
): Promise<StoredSnapshot | undefined> {
  const [row] = await db
    .insert(snapshots)
    .values(input)
    .onConflictDoUpdate({
      target: snapshots.stateHash,
      set: { expiresAt: sql`GREATEST(${snapshots.expiresAt}, excluded.expires_at)` },
      setWhere: isNotNull(snapshots.expiresAt),
    })
    .returning({
      id: snapshots.id,
      expiresAt: snapshots.expiresAt,
      created: sql<boolean>`(xmax = 0)`,
    });
  return row;
}

export async function storeSnapshot(
  db: Database,
  input: { stateHash: string; state: unknown; sizeBytes: number; expiresAt: Date },
): Promise<StoredSnapshot> {
  for (let attempt = 1; attempt <= MAX_ID_ATTEMPTS; attempt++) {
    try {
      const row = await upsert(db, { ...input, id: generateSnapshotId() });
      if (row) return row;
      const [pinned] = await db
        .select({ id: snapshots.id, expiresAt: snapshots.expiresAt })
        .from(snapshots)
        .where(eq(snapshots.stateHash, input.stateHash));
      if (pinned) return { ...pinned, created: false };
    } catch (error) {
      if (!isIdCollision(error) || attempt === MAX_ID_ATTEMPTS) throw error;
    }
  }
  throw new Error("Snapshot could not be stored");
}

export async function readSnapshot(db: Database, id: string, now: Date): Promise<SnapshotRead> {
  const [row] = await db
    .select({ state: snapshots.state, expiresAt: snapshots.expiresAt })
    .from(snapshots)
    .where(eq(snapshots.id, id));
  if (!row) return { kind: "missing" };
  if (row.expiresAt !== null && row.expiresAt <= now) return { kind: "expired" };
  return { kind: "found", state: row.state, expiresAt: row.expiresAt };
}

export async function pinSnapshot(db: Database, id: string): Promise<boolean> {
  const rows = await db
    .update(snapshots)
    .set({ expiresAt: null })
    .where(eq(snapshots.id, id))
    .returning({ id: snapshots.id });
  return rows.length > 0;
}

export async function purgeExpiredSnapshots(db: Database, before: Date): Promise<number> {
  const rows = await db
    .delete(snapshots)
    .where(and(isNotNull(snapshots.expiresAt), lt(snapshots.expiresAt, before)))
    .returning({ id: snapshots.id });
  return rows.length;
}
