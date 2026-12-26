import type { Basemap } from "@meridian/contracts";
import { DATASETS } from "@meridian/contracts";
import { layers, namedFlavor } from "@protomaps/basemaps";
import type { StyleSpecification } from "maplibre-gl";

export const BASEMAP_SOURCE_ID = "protomaps";

const basemapDataset = DATASETS[0];
const ASSETS = "https://protomaps.github.io/basemaps-assets";

export function basemapStyle(basemap: Basemap): StyleSpecification {
  return {
    version: 8,
    glyphs: `${ASSETS}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${ASSETS}/sprites/v4/${basemap}`,
    sources: {
      [BASEMAP_SOURCE_ID]: {
        type: "vector",
        url: `pmtiles://${location.origin}/basemap/${basemapDataset.version}.pmtiles`,
        attribution: basemapDataset.attribution,
      },
    },
    layers: layers(BASEMAP_SOURCE_ID, namedFlavor(basemap), { lang: "en" }),
  };
}
