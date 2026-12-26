import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { basemapDatasets, type Dataset, pmtilesFileName } from "@meridian/contracts";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");
const TARGET_DIR = join(REPO_ROOT, "data/build/basemap");

async function install(dataset: Dataset): Promise<void> {
  const name = pmtilesFileName(dataset);
  const source = join(REPO_ROOT, "data/raw", name);
  const hasher = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(source).stream()) hasher.update(chunk);
  const sha256 = hasher.digest("hex");
  if (sha256 !== dataset.sha256) {
    throw new Error(`Checksum mismatch for ${name}: expected ${dataset.sha256}, got ${sha256}`);
  }
  const target = join(TARGET_DIR, name);
  await rm(target, { force: true });
  await Bun.write(target, Bun.file(source));
  console.log(JSON.stringify({ event: "basemap.installed", dataset: dataset.id, target }));
}

async function main(): Promise<void> {
  await mkdir(TARGET_DIR, { recursive: true });
  const { world, regional } = basemapDatasets();
  for (const dataset of [world, ...regional]) await install(dataset);
}

await main();
