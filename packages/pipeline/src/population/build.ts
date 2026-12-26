import { Database } from "bun:sqlite";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  type BBox,
  DATASETS,
  type Dataset,
  encodeH3Records,
  isPartitioned,
  POPULATION_PARTITION_RESOLUTION,
  POPULATION_RESOLUTIONS,
  POPULATION_SOURCE_RESOLUTION,
  type PopulationManifest,
  populationFilePath,
  populationManifestSchema,
} from "@meridian/contracts";
import { h3IndexToSplitLong } from "h3-js";
import {
  aggregateToResolution,
  partitionCells,
  type SourceCell,
  sortedEntries,
  sum,
  validateCells,
} from "./pyramid";

const MAX_REJECT_RATIO = 0.001;
const CONSERVATION_TOLERANCE = 1e-9;
const REPO_ROOT = resolve(import.meta.dir, "../../../..");
const OUTPUT_ROOT = join(REPO_ROOT, "data/build/population");

function coverageBBox(dataset: Dataset): BBox {
  if (dataset.coverage === "global") throw new Error(`${dataset.id} needs a bounded coverage`);
  return dataset.coverage;
}

function requireDataset(): Dataset {
  const dataset = DATASETS.find((entry) => entry.id === "kontur-population-et");
  if (!dataset) throw new Error("kontur-population-et is missing from the dataset registry");
  return dataset;
}

function readSource(path: string): SourceCell[] {
  const db = new Database(path, { readonly: true, strict: true });
  try {
    return db.query<SourceCell, []>("SELECT h3, population FROM population").all();
  } finally {
    db.close();
  }
}

async function writeLevelFile(
  outputDir: string,
  relativePath: string,
  resolution: number,
  cells: ReadonlyMap<string, number>,
): Promise<PopulationManifest["levels"][number]["files"][number]> {
  const records = sortedEntries(cells).map(([h3, value]) => {
    const [low, high] = h3IndexToSplitLong(h3);
    return { low, high, value };
  });
  const bytes = encodeH3Records(resolution, records);
  const target = join(outputDir, relativePath);
  await mkdir(dirname(target), { recursive: true });
  await Bun.write(target, bytes);
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  return { path: relativePath, cells: records.length, bytes: bytes.byteLength, sha256 };
}

async function buildLevel(
  outputDir: string,
  resolution: number,
  cells: ReadonlyMap<string, number>,
): Promise<PopulationManifest["levels"][number]> {
  if (!isPartitioned(resolution)) {
    const file = await writeLevelFile(outputDir, populationFilePath(resolution), resolution, cells);
    return { resolution, partitionResolution: null, files: [file] };
  }
  const files = [];
  for (const [key, partition] of sortedEntries(
    partitionCells(cells, POPULATION_PARTITION_RESOLUTION),
  )) {
    files.push(
      await writeLevelFile(outputDir, populationFilePath(resolution, key), resolution, partition),
    );
  }
  return { resolution, partitionResolution: POPULATION_PARTITION_RESOLUTION, files };
}

function assertConserved(resolution: number, levelTotal: number, sourceTotal: number): void {
  const drift = Math.abs(levelTotal - sourceTotal) / sourceTotal;
  if (drift > CONSERVATION_TOLERANCE) {
    throw new Error(`Population not conserved at r${resolution}: drift ${drift}`);
  }
}

async function main(): Promise<void> {
  const input = process.argv[2];
  const dataset = requireDataset();
  if (!input) throw new Error("Usage: bun src/population/build.ts <kontur.gpkg>");
  const source = readSource(input);
  const validation = validateCells(source, {
    resolution: POPULATION_SOURCE_RESOLUTION,
    bbox: coverageBBox(dataset),
  });
  const rejectedTotal = sum(Object.values(validation.rejected));
  console.log(
    JSON.stringify({ event: "population.validated", rows: source.length, ...validation.rejected }),
  );
  if (rejectedTotal / source.length > MAX_REJECT_RATIO || validation.duplicates > 0) {
    throw new Error(
      `Rejected ${rejectedTotal}, duplicates ${validation.duplicates}: over the quality budget`,
    );
  }

  const outputDir = join(OUTPUT_ROOT, dataset.version);
  await rm(outputDir, { recursive: true, force: true });
  const sourceTotal = sum(validation.cells.values());
  const levels: PopulationManifest["levels"] = [];
  const maxCellPopulation: Record<string, number> = {};
  for (const resolution of POPULATION_RESOLUTIONS) {
    const cells = aggregateToResolution(validation.cells, resolution);
    assertConserved(resolution, sum(cells.values()), sourceTotal);
    maxCellPopulation[String(resolution)] = Math.max(...cells.values());
    levels.push(await buildLevel(outputDir, resolution, cells));
  }

  const manifest = populationManifestSchema.parse({
    datasetId: dataset.id,
    version: dataset.version,
    totalPopulation: sourceTotal,
    maxCellPopulation,
    levels,
  });
  await Bun.write(join(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const files = levels.reduce((count, level) => count + level.files.length, 0);
  console.log(
    JSON.stringify({ event: "population.built", files, totalPopulation: sourceTotal, outputDir }),
  );
}

await main();
