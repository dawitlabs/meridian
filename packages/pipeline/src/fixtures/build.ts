import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  type BBox,
  basemapDatasets,
  datasetById,
  isPartitioned,
  partitionsForBBox,
  pmtilesFileName,
  populationManifestSchema,
} from "@meridian/contracts";
import { FONT_STACKS } from "../basemap/assets";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");
const BUILD = join(REPO_ROOT, "data/build");
const RAW = join(REPO_ROOT, "data/raw");
const OUT = join(REPO_ROOT, "fixtures/data");
const DETAIL_BBOX: BBox = [38.6, 8.9, 38.95, 9.15];
const WORLD_MAX_ZOOM = 3;
const DETAIL_MAX_ZOOM = 11;
// Every glyph range the browser suite requests, measured by logging glyph requests during a full run.
const GLYPH_RANGES = process.env.MERIDIAN_GLYPH_RANGES?.split(",") ?? [];

async function extractBasemaps(): Promise<void> {
  const { world, regional } = basemapDatasets();
  await mkdir(join(OUT, "basemap"), { recursive: true });
  const worldName = pmtilesFileName(world);
  await Bun.$`pmtiles extract ${join(RAW, worldName)} ${join(OUT, "basemap", worldName)} --maxzoom=${WORLD_MAX_ZOOM}`.quiet();
  for (const dataset of regional) {
    const name = pmtilesFileName(dataset);
    await Bun.$`pmtiles extract ${join(RAW, name)} ${join(OUT, "basemap", name)} --bbox=${DETAIL_BBOX.join(",")} --maxzoom=${DETAIL_MAX_ZOOM}`.quiet();
  }
}

async function copyGlyphsAndSprites(): Promise<void> {
  const version = datasetById("protomaps-basemap-assets").version;
  const source = join(BUILD, "basemap-assets", version);
  const target = join(OUT, "basemap-assets", version);
  await cp(join(source, "sprites"), join(target, "sprites"), { recursive: true });
  for (const stack of FONT_STACKS) {
    for (const range of GLYPH_RANGES) {
      const file = join("fonts", stack, `${range}.pbf`);
      await mkdir(dirname(join(target, file)), { recursive: true });
      await cp(join(source, file), join(target, file));
    }
  }
}

async function copyPopulation(): Promise<void> {
  const version = datasetById("kontur-population-et").version;
  const source = join(BUILD, "population", version);
  const target = join(OUT, "population", version);
  const manifest = populationManifestSchema.parse(
    await Bun.file(join(source, "manifest.json")).json(),
  );
  const wanted = partitionsForBBox(DETAIL_BBOX);
  const levels = manifest.levels.map((level) => ({
    ...level,
    files: level.files.filter(
      (file) =>
        !isPartitioned(level.resolution) ||
        wanted.has(file.path.slice(file.path.indexOf("/") + 1, -".bin".length)),
    ),
  }));
  for (const level of levels) {
    for (const file of level.files) {
      await mkdir(dirname(join(target, file.path)), { recursive: true });
      await cp(join(source, file.path), join(target, file.path));
    }
  }
  const subset = populationManifestSchema.parse({ ...manifest, levels });
  await Bun.write(join(target, "manifest.json"), `${JSON.stringify(subset, null, 2)}\n`);
}

async function main(): Promise<void> {
  if (GLYPH_RANGES.length === 0) throw new Error("Set MERIDIAN_GLYPH_RANGES, e.g. 0-255,256-511");
  await rm(OUT, { recursive: true, force: true });
  await extractBasemaps();
  await copyGlyphsAndSprites();
  await copyPopulation();
  console.log(JSON.stringify({ event: "fixtures.built", out: OUT }));
}

await main();
