import { convertFilter } from "@maplibre/maplibre-gl-style-spec";
import type { Basemap, BBox, Dataset } from "@meridian/contracts";
import { basemapDatasets, datasetById, pmtilesFileName } from "@meridian/contracts";
import { layers, namedFlavor } from "@protomaps/basemaps";
import type {
  ExpressionSpecification,
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from "maplibre-gl";

const ASSETS_VERSION = datasetById("protomaps-basemap-assets").version;

export const WORLD_SOURCE_ID = "basemap-world";

function sourceId(dataset: Dataset): string {
  return `basemap-${dataset.id}`;
}

export const BASEMAP_SOURCE_IDS: ReadonlySet<string> = new Set([
  WORLD_SOURCE_ID,
  ...basemapDatasets().regional.map(sourceId),
]);

function bboxPolygon([west, south, east, north]: BBox): number[][] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

function vectorSource(dataset: Dataset): SourceSpecification {
  return {
    type: "vector",
    url: `pmtiles://${location.origin}/basemap/${pmtilesFileName(dataset)}`,
    attribution: dataset.attribution,
  };
}

function hideInside(layer: LayerSpecification, regions: BBox[]): LayerSpecification {
  if (layer.type !== "symbol" || regions.length === 0) return layer;
  const outside: ExpressionSpecification = [
    "!",
    ["within", { type: "MultiPolygon", coordinates: regions.map((bbox) => [bboxPolygon(bbox)]) }],
  ];
  if (!layer.filter) return { ...layer, filter: outside };
  // Protomaps mixes legacy and expression filters; only expressions can be combined with `within`.
  return { ...layer, filter: ["all", convertFilter(layer.filter), outside] };
}

// The world source is drawn first; each regional extract draws its own fills on top. World labels
// are hidden inside regions so the two sources never print the same place name twice.
export function basemapStyle(basemap: Basemap): StyleSpecification {
  const { world, regional } = basemapDatasets();
  const regionBoxes = regional.flatMap((dataset) =>
    dataset.coverage === "global" ? [] : [dataset.coverage],
  );
  const flavor = namedFlavor(basemap);
  const worldLayers = layers(WORLD_SOURCE_ID, flavor, { lang: "en" }).map((layer) =>
    hideInside({ ...layer, id: `world-${layer.id}` }, regionBoxes),
  );
  const regionalLayers = regional.flatMap((dataset) =>
    layers(sourceId(dataset), flavor, { lang: "en" })
      .filter((layer) => layer.type !== "background")
      .map((layer) => ({ ...layer, id: `${dataset.id}-${layer.id}` })),
  );
  return {
    version: 8,
    glyphs: `${location.origin}/basemap-assets/${ASSETS_VERSION}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${location.origin}/basemap-assets/${ASSETS_VERSION}/sprites/v4/${basemap}`,
    sources: {
      [WORLD_SOURCE_ID]: vectorSource(world),
      ...Object.fromEntries(regional.map((dataset) => [sourceId(dataset), vectorSource(dataset)])),
    },
    layers: [...worldLayers, ...regionalLayers],
  };
}
