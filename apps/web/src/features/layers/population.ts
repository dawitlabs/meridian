import { H3HexagonLayer } from "@deck.gl/geo-layers";
import {
  datasetById,
  decodeH3Records,
  isPartitioned,
  POPULATION_PARTITION_RESOLUTION,
  type PopulationManifest,
  populationFilePath,
  populationManifestSchema,
} from "@meridian/contracts";
import { gridDisk, polygonToCells, splitLongToH3Index } from "h3-js";
import type { Viewport } from "./viewport";

export const POPULATION_BASE = `/population/${datasetById("kontur-population-et").version}`;
const MAX_FILES_PER_VIEW = 24;

export interface PopulationCell {
  hex: string;
  value: number;
}

export class LayerDataError extends Error {
  constructor(
    readonly layerId: string,
    readonly reason: string,
  ) {
    super(`${layerId}: ${reason}`);
  }
}

export async function fetchManifest(signal: AbortSignal): Promise<PopulationManifest> {
  const response = await fetch(`${POPULATION_BASE}/manifest.json`, { signal });
  if (!response.ok) throw new LayerDataError("population", `manifest HTTP ${response.status}`);
  const parsed = populationManifestSchema.safeParse(await response.json());
  if (!parsed.success) throw new LayerDataError("population", "manifest failed validation");
  return parsed.data;
}

export async function fetchPopulationFile(
  path: string,
  signal: AbortSignal,
): Promise<PopulationCell[]> {
  const response = await fetch(`${POPULATION_BASE}/${path}`, { signal });
  if (!response.ok) throw new LayerDataError("population", `${path} HTTP ${response.status}`);
  const decoded = decodeH3Records(await response.arrayBuffer());
  if (!decoded.ok) throw new LayerDataError("population", `${path} ${decoded.error.kind}`);
  return decoded.records.map((record) => ({
    hex: splitLongToH3Index(record.low, record.high),
    value: record.value,
  }));
}

function visiblePartitions(viewport: Viewport): Set<string> {
  const [west, south, east, north] = viewport.bounds;
  const ring = [
    [south, west],
    [south, east],
    [north, east],
    [north, west],
    [south, west],
  ];
  const centres = polygonToCells(ring, POPULATION_PARTITION_RESOLUTION);
  return new Set(centres.flatMap((cell) => gridDisk(cell, 1)));
}

export function filesForView(
  manifest: PopulationManifest,
  resolution: number,
  viewport: Viewport,
): string[] {
  const level = manifest.levels.find((candidate) => candidate.resolution === resolution);
  if (!level) return [];
  if (!isPartitioned(resolution)) return [populationFilePath(resolution)];
  const wanted = visiblePartitions(viewport);
  return level.files
    .map((file) => file.path)
    .filter((path) => wanted.has(path.slice(path.indexOf("/") + 1, -".bin".length)))
    .slice(0, MAX_FILES_PER_VIEW);
}

const RAMP: readonly [number, number, number][] = [
  [68, 1, 84],
  [65, 68, 135],
  [42, 120, 142],
  [34, 168, 132],
  [122, 209, 81],
  [253, 231, 37],
];

export function populationColor(value: number, max: number): [number, number, number, number] {
  const t = max > 1 ? Math.log1p(value) / Math.log1p(max) : 0;
  const index = Math.min(RAMP.length - 1, Math.max(0, Math.floor(t * RAMP.length)));
  const [r, g, b] = RAMP[index] ?? [0, 0, 0];
  return [r, g, b, 210];
}

export function populationLayer(options: {
  data: PopulationCell[];
  max: number;
  opacity: number;
  visible: boolean;
}): H3HexagonLayer<PopulationCell> {
  return new H3HexagonLayer<PopulationCell>({
    id: "population",
    data: options.data,
    getHexagon: (cell) => cell.hex,
    getFillColor: (cell) => populationColor(cell.value, options.max),
    updateTriggers: { getFillColor: options.max },
    extruded: false,
    highPrecision: true,
    stroked: false,
    pickable: true,
    opacity: options.opacity,
    visible: options.visible,
  });
}
