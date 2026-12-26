import type { BBox } from "./geo";
import { REGION } from "./region";

export interface Dataset {
  id: string;
  title: string;
  format: "h3-geopackage" | "geojson-feed";
  source: { name: string; url: string };
  licence: { name: string; url: string };
  attribution: string;
  coverage: BBox | "global";
  version: string;
  lastUpdated: string;
  staleAfterDays: number;
}

export const DATASETS = [
  {
    id: "kontur-population-et",
    title: "Population density, 400 m H3 hexagons",
    format: "h3-geopackage",
    source: {
      name: "Kontur Population via HDX",
      url: "https://data.humdata.org/dataset/kontur-population-ethiopia",
    },
    licence: {
      name: "CC BY 4.0",
      url: "https://creativecommons.org/licenses/by/4.0/",
    },
    attribution: "Population: Kontur (CC BY 4.0)",
    coverage: REGION.bbox,
    version: "20261201",
    lastUpdated: "2026-12-01",
    staleAfterDays: 400,
  },
  {
    id: "usgs-earthquakes",
    title: "Earthquakes, past 7 days",
    format: "geojson-feed",
    source: {
      name: "USGS Earthquake Hazards Program",
      url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson",
    },
    licence: {
      name: "Public domain (U.S. Government work)",
      url: "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits",
    },
    attribution: "Earthquakes: U.S. Geological Survey",
    coverage: "global",
    version: "live",
    lastUpdated: "live",
    staleAfterDays: 1,
  },
] as const satisfies readonly Dataset[];

export type DatasetId = (typeof DATASETS)[number]["id"];

const DAY_MS = 86_400_000;

export function isStale(dataset: Dataset, now: Date): boolean {
  if (dataset.lastUpdated === "live") return false;
  const updated = Date.parse(`${dataset.lastUpdated}T00:00:00Z`);
  return now.getTime() - updated > dataset.staleAfterDays * DAY_MS;
}
