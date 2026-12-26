import { z } from "zod";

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
