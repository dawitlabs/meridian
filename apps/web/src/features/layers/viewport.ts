import { type BBox, clamp, MERCATOR_MAX_LATITUDE } from "@meridian/contracts";
import type { Map as MapLibreMap } from "maplibre-gl";

export interface Viewport {
  zoom: number;
  bounds: BBox;
}

export function readViewport(map: MapLibreMap): Viewport {
  const bounds = map.getBounds();
  return {
    zoom: map.getZoom(),
    bounds: [
      clamp(bounds.getWest(), -180, 180),
      clamp(bounds.getSouth(), -MERCATOR_MAX_LATITUDE, MERCATOR_MAX_LATITUDE),
      clamp(bounds.getEast(), -180, 180),
      clamp(bounds.getNorth(), -MERCATOR_MAX_LATITUDE, MERCATOR_MAX_LATITUDE),
    ],
  };
}
