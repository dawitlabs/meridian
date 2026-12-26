import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url(),
  ADMIN_TOKEN: z.string().min(32),
  RATE_LIMIT_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().min(1).max(65_535).default(8787),
  SNAPSHOT_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  SNAPSHOT_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).max(10_000).default(30),
  TRUST_PROXY: z.enum(["none", "last-hop"]).default("none"),
});

export type Env = z.infer<typeof envSchema>;

export function readEnv(source: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const fields = Object.keys(z.flattenError(parsed.error).fieldErrors).join(", ");
    throw new Error(`Invalid environment: ${fields}`);
  }
  return parsed.data;
}
