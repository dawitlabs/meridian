import type { BBox } from "./geo";

export interface Region {
  id: string;
  name: string;
  bbox: BBox;
  initialCamera: { lng: number; lat: number; zoom: number };
}

export const REGIONS = [
  {
    id: "ethiopia",
    name: "Ethiopia",
    bbox: [32.99, 3.4, 47.99, 14.9],
    initialCamera: { lng: 39.6, lat: 8.6, zoom: 5.2 },
  },
] as const satisfies readonly Region[];

export type RegionId = (typeof REGIONS)[number]["id"];

export const DEFAULT_REGION_ID: RegionId = "ethiopia";

export function regionById(id: RegionId): Region {
  const region = REGIONS.find((candidate) => candidate.id === id);
  if (!region) throw new Error(`Unknown region: ${id}`);
  return region;
}
