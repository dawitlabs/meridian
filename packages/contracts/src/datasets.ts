import type { BBox } from "./geo";
import { REGION } from "./region";

export interface Dataset {
  id: string;
  title: string;
  format: "h3-geopackage" | "geojson-feed" | "pmtiles-vector";
  source: { name: string; url: string };
  licence: { name: string; url: string };
  attribution: string;
  coverage: BBox | "global";
  version: string;
  lastUpdated: string;
  staleAfterDays: number;
  sha256: string | null;
}

export const DATASETS = [
  {
    id: "protomaps-basemap-et",
    title: "Basemap, vector tiles to zoom 10",
    format: "pmtiles-vector",
    source: {
      name: "Protomaps daily build",
      url: "https://build.protomaps.com/20261226.pmtiles",
    },
    licence: {
      name: "ODbL 1.0 (OpenStreetMap data)",
      url: "https://www.openstreetmap.org/copyright",
    },
    attribution: "© OpenStreetMap contributors, Protomaps",
    coverage: REGION.bbox,
    version: "20261226-z10",
    lastUpdated: "2026-12-26",
    staleAfterDays: 90,
    sha256: "6e3c91658025fbf3a9231dc5d05771e4b0ffaa28f767bd70a42d36ec3bf75900",
  },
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
    sha256: "85aea8bf48bdb36a6e8b8f3b065aa5505ce3c7bfec89ff03caf975fad49448a8",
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
    sha256: null,
  },
] as const satisfies readonly Dataset[];

export type DatasetId = (typeof DATASETS)[number]["id"];

const DAY_MS = 86_400_000;

export function isStale(dataset: Dataset, now: Date): boolean {
  if (dataset.lastUpdated === "live") return false;
  const updated = Date.parse(`${dataset.lastUpdated}T00:00:00Z`);
  return now.getTime() - updated > dataset.staleAfterDays * DAY_MS;
}
