import type { BBox } from "@meridian/contracts";
import { containsLngLat } from "@meridian/contracts";
import { cellToLatLng, cellToParent, getResolution, isValidCell } from "h3-js";

export interface SourceCell {
  h3: string;
  population: number;
}

export type RejectReason =
  "invalid-cell" | "wrong-resolution" | "bad-population" | "outside-region";

export interface ValidationResult {
  cells: Map<string, number>;
  rejected: Record<RejectReason, number>;
  duplicates: number;
}

function rejectReason(cell: SourceCell, resolution: number, bbox: BBox): RejectReason | undefined {
  if (!isValidCell(cell.h3)) return "invalid-cell";
  if (getResolution(cell.h3) !== resolution) return "wrong-resolution";
  if (!Number.isFinite(cell.population) || cell.population <= 0) return "bad-population";
  const [lat, lng] = cellToLatLng(cell.h3);
  if (!containsLngLat(bbox, [lng, lat])) return "outside-region";
  return undefined;
}

export function validateCells(
  source: Iterable<SourceCell>,
  options: { resolution: number; bbox: BBox },
): ValidationResult {
  const cells = new Map<string, number>();
  const rejected: Record<RejectReason, number> = {
    "invalid-cell": 0,
    "wrong-resolution": 0,
    "bad-population": 0,
    "outside-region": 0,
  };
  let duplicates = 0;
  for (const cell of source) {
    const reason = rejectReason(cell, options.resolution, options.bbox);
    if (reason) {
      rejected[reason]++;
      continue;
    }
    if (cells.has(cell.h3)) duplicates++;
    cells.set(cell.h3, (cells.get(cell.h3) ?? 0) + cell.population);
  }
  return { cells, rejected, duplicates };
}

export function aggregateToResolution(
  cells: ReadonlyMap<string, number>,
  resolution: number,
): Map<string, number> {
  const parents = new Map<string, number>();
  for (const [h3, value] of cells) {
    const parent = cellToParent(h3, resolution);
    parents.set(parent, (parents.get(parent) ?? 0) + value);
  }
  return parents;
}

export function partitionCells(
  cells: ReadonlyMap<string, number>,
  partitionResolution: number,
): Map<string, Map<string, number>> {
  const partitions = new Map<string, Map<string, number>>();
  for (const [h3, value] of cells) {
    const key = cellToParent(h3, partitionResolution);
    const partition = partitions.get(key) ?? new Map<string, number>();
    partition.set(h3, value);
    partitions.set(key, partition);
  }
  return partitions;
}

export function sortedEntries<V>(map: ReadonlyMap<string, V>): [string, V][] {
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function sum(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}
