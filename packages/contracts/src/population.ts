import { gridDisk, latLngToCell, polygonToCells } from "h3-js";
import { z } from "zod";
import type { BBox } from "./geo";

export const POPULATION_RESOLUTIONS = [4, 5, 6, 7, 8] as const;
export const POPULATION_SOURCE_RESOLUTION = 8;
export const POPULATION_PARTITION_RESOLUTION = 3;
export const POPULATION_PARTITIONED_FROM = 7;

const ZOOM_TO_RESOLUTION: readonly (readonly [maxZoom: number, resolution: number])[] = [
  [5, 4],
  [6.5, 5],
  [8, 6],
  [9.5, 7],
];

export function populationResolutionForZoom(zoom: number): number {
  for (const [maxZoom, resolution] of ZOOM_TO_RESOLUTION) {
    if (zoom < maxZoom) return resolution;
  }
  return POPULATION_SOURCE_RESOLUTION;
}

export function isPartitioned(resolution: number): boolean {
  return resolution >= POPULATION_PARTITIONED_FROM;
}

export function populationFilePath(resolution: number, partition?: string): string {
  return partition === undefined ? `r${resolution}.bin` : `r${resolution}/${partition}.bin`;
}

const fileEntrySchema = z.object({
  path: z.string().regex(/^r\d(\/[0-9a-f]{15})?\.bin$/),
  cells: z.number().int().nonnegative(),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export const populationManifestSchema = z.object({
  datasetId: z.string(),
  version: z.string(),
  totalPopulation: z.number().nonnegative(),
  maxCellPopulation: z.record(z.string(), z.number().nonnegative()),
  levels: z.array(
    z.object({
      resolution: z.number().int().min(0).max(15),
      partitionResolution: z.number().int().min(0).max(15).nullable(),
      files: z.array(fileEntrySchema),
    }),
  ),
});

export type PopulationManifest = z.infer<typeof populationManifestSchema>;

// polygonToCells keeps only cells whose centre lies inside the box, and a res-3 cell (~12,000 km2)
// is far larger than a zoomed-in viewport, so the corners and centre are added explicitly.
export function partitionsForBBox(bbox: BBox, ring = 1): Set<string> {
  const [west, south, east, north] = bbox;
  const polygon = [
    [south, west],
    [south, east],
    [north, east],
    [north, west],
    [south, west],
  ];
  const points: [number, number][] = [
    [south, west],
    [south, east],
    [north, east],
    [north, west],
    [(south + north) / 2, (west + east) / 2],
  ];
  const seeds = new Set([
    ...polygonToCells(polygon, POPULATION_PARTITION_RESOLUTION),
    ...points.map(([lat, lng]) => latLngToCell(lat, lng, POPULATION_PARTITION_RESOLUTION)),
  ]);
  return new Set([...seeds].flatMap((cell) => gridDisk(cell, ring)));
}
