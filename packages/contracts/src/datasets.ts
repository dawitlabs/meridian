import type { BBox } from "./geo";
import { regionById } from "./region";

export interface Dataset {
  id: string;
  title: string;
  format: "h3-geopackage" | "geojson-feed" | "pmtiles-vector" | "basemap-assets";
  source: { name: string; url: string };
  licence: { name: string; url: string };
  attribution: string;
  coverage: BBox | "global";
  maxZoom: number | null;
  version: string;
  lastUpdated: string;
  staleAfterDays: number;
  sha256: string | null;
}

const OSM_LICENCE = {
  name: "ODbL 1.0 (OpenStreetMap data)",
  url: "https://www.openstreetmap.org/copyright",
};

export const DATASETS = [
  {
    id: "protomaps-basemap-world",
    title: "World basemap, vector tiles to zoom 6",
    format: "pmtiles-vector",
    source: { name: "Protomaps daily build", url: "https://build.protomaps.com/20261226.pmtiles" },
    licence: OSM_LICENCE,
    attribution: "© OpenStreetMap contributors, Protomaps",
    coverage: "global",
    maxZoom: 6,
    version: "20261226-z6",
    lastUpdated: "2026-12-26",
    staleAfterDays: 180,
    sha256: "d77126aa5f1e9e27f9e392c401814174f8f525652f787b412c3c7d8a84b6df83",
  },
  {
    id: "protomaps-basemap-et",
    title: "Ethiopia basemap, vector tiles to zoom 14",
    format: "pmtiles-vector",
    source: { name: "Protomaps daily build", url: "https://build.protomaps.com/20261226.pmtiles" },
    licence: OSM_LICENCE,
    attribution: "© OpenStreetMap contributors, Protomaps",
    coverage: regionById("ethiopia").bbox,
    maxZoom: 14,
    version: "20261226-z14",
    lastUpdated: "2026-12-26",
    staleAfterDays: 90,
    sha256: "bb1bae4489371a89ab77b9d3287828305b8dcee446209309cd05bc4f1c0e3ebb",
  },
  {
    id: "protomaps-basemap-assets",
    title: "Basemap fonts (Noto Sans) and sprites",
    format: "basemap-assets",
    source: {
      name: "protomaps/basemaps-assets",
      url: "https://codeload.github.com/protomaps/basemaps-assets/tar.gz/028c18f713baecad011301ff7a69acc39bcc2ae7",
    },
    licence: {
      name: "SIL OFL 1.1 (fonts), MIT (sprites, from tangrams/icons)",
      url: "https://github.com/protomaps/basemaps-assets#license",
    },
    attribution: "Fonts: Noto Sans (OFL), icons: tangrams (MIT)",
    coverage: "global",
    maxZoom: null,
    version: "028c18f",
    lastUpdated: "2025-10-31",
    staleAfterDays: 730,
    sha256: "57e40e8c512bd8042d0a3a251f19d0d1c8523ad963c666c3c6643bada4dc92d0",
  },
  {
    id: "kontur-population-et",
    title: "Population density, 400 m H3 hexagons",
    format: "h3-geopackage",
    source: {
      name: "Kontur Population via HDX",
      url: "https://data.humdata.org/dataset/kontur-population-ethiopia",
    },
    licence: { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
    attribution: "Population: Kontur (CC BY 4.0)",
    coverage: regionById("ethiopia").bbox,
    maxZoom: null,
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
    maxZoom: null,
    version: "live",
    lastUpdated: "live",
    staleAfterDays: 1,
    sha256: null,
  },
] as const satisfies readonly Dataset[];

export type DatasetId = (typeof DATASETS)[number]["id"];

export function datasetById(id: DatasetId): Dataset {
  const dataset = DATASETS.find((candidate) => candidate.id === id);
  if (!dataset) throw new Error(`Unknown dataset: ${id}`);
  return dataset;
}

export function basemapDatasets(): { world: Dataset; regional: Dataset[] } {
  const basemaps: Dataset[] = DATASETS.filter((dataset) => dataset.format === "pmtiles-vector");
  const world = basemaps.find((dataset) => dataset.coverage === "global");
  if (!world) throw new Error("The registry needs one global basemap");
  return { world, regional: basemaps.filter((dataset) => dataset !== world) };
}

export function pmtilesFileName(dataset: Dataset): string {
  return `${dataset.id}-${dataset.version}.pmtiles`;
}

const DAY_MS = 86_400_000;

export function isStale(dataset: Dataset, now: Date): boolean {
  if (dataset.lastUpdated === "live") return false;
  const updated = Date.parse(`${dataset.lastUpdated}T00:00:00Z`);
  return now.getTime() - updated > dataset.staleAfterDays * DAY_MS;
}
