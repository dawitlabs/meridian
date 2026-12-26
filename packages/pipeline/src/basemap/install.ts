import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DATASETS } from "@meridian/contracts";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");

async function main(): Promise<void> {
  const dataset = DATASETS.find((entry) => entry.id === "protomaps-basemap-et");
  if (!dataset) throw new Error("protomaps-basemap-et is missing from the dataset registry");
  const source = join(REPO_ROOT, "data/raw", `ethiopia-basemap-${dataset.version}.pmtiles`);
  const bytes = await Bun.file(source).bytes();
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (sha256 !== dataset.sha256) {
    throw new Error(`Checksum mismatch for ${source}: expected ${dataset.sha256}, got ${sha256}`);
  }
  const targetDir = join(REPO_ROOT, "data/build/basemap");
  await mkdir(targetDir, { recursive: true });
  const target = join(targetDir, `${dataset.version}.pmtiles`);
  await Bun.write(target, bytes);
  console.log(JSON.stringify({ event: "basemap.installed", version: dataset.version, target }));
}

await main();
