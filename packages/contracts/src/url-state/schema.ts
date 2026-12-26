import { z } from "zod";
import {
  clamp,
  MAX_PITCH,
  MAX_ZOOM,
  MERCATOR_MAX_LATITUDE,
  MIN_PITCH,
  MIN_ZOOM,
  normalizeBearing,
  roundTo,
  wrapLongitude,
} from "../geo";
import { LAYER_IDS, LAYERS } from "../layers";
import { DEFAULT_REGION_ID, regionById } from "../region";

export const URL_STATE_VERSION = 1;

export const PRECISION = { lngLat: 5, zoom: 2, angle: 1, opacity: 2 } as const;

// MERCATOR_MAX_LATITUDE rounded down to PRECISION.lngLat, so a canonical latitude never rounds past the limit.
export const CANONICAL_MAX_LATITUDE = 85.05112;

export const cameraSchema = z.object({
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-MERCATOR_MAX_LATITUDE).max(MERCATOR_MAX_LATITUDE),
  zoom: z.number().min(MIN_ZOOM).max(MAX_ZOOM),
  pitch: z.number().min(MIN_PITCH).max(MAX_PITCH),
  bearing: z.number().gt(-180).lte(180),
});

export const layerStateSchema = z.object({
  id: z.enum(LAYER_IDS),
  opacity: z.number().min(0).max(1),
  visible: z.boolean(),
});

export const PROJECTIONS = ["mercator", "globe"] as const;
export const BASEMAPS = ["light", "dark"] as const;

export const mapStateSchema = z.object({
  camera: cameraSchema,
  projection: z.enum(PROJECTIONS),
  basemap: z.enum(BASEMAPS),
  layers: z
    .array(layerStateSchema)
    .max(LAYERS.length)
    .refine((layers) => new Set(layers.map((layer) => layer.id)).size === layers.length, {
      message: "Layer ids must be unique",
    }),
});

export type Camera = z.infer<typeof cameraSchema>;
export type LayerState = z.infer<typeof layerStateSchema>;
export type Projection = (typeof PROJECTIONS)[number];
export type Basemap = (typeof BASEMAPS)[number];
export type MapState = z.infer<typeof mapStateSchema>;

export const DEFAULT_MAP_STATE: MapState = {
  camera: { ...regionById(DEFAULT_REGION_ID).initialCamera, pitch: 0, bearing: 0 },
  projection: "mercator",
  basemap: "light",
  layers: LAYERS.map((layer) => ({ id: layer.id, opacity: layer.defaultOpacity, visible: true })),
};

export function canonicalizeCamera(camera: Camera): Camera {
  const lng = roundTo(wrapLongitude(camera.lng), PRECISION.lngLat);
  const bearing = roundTo(normalizeBearing(camera.bearing), PRECISION.angle);
  return {
    lng: lng === 180 ? -180 : lng,
    lat: clamp(
      roundTo(camera.lat, PRECISION.lngLat),
      -CANONICAL_MAX_LATITUDE,
      CANONICAL_MAX_LATITUDE,
    ),
    zoom: roundTo(clamp(camera.zoom, MIN_ZOOM, MAX_ZOOM), PRECISION.zoom),
    pitch: roundTo(clamp(camera.pitch, MIN_PITCH, MAX_PITCH), PRECISION.angle),
    bearing: bearing === -180 ? 180 : bearing,
  };
}

export function canonicalizeMapState(state: MapState): MapState {
  return {
    camera: canonicalizeCamera(state.camera),
    projection: state.projection,
    basemap: state.basemap,
    layers: state.layers.map((layer) => ({
      id: layer.id,
      opacity: clamp(roundTo(layer.opacity, PRECISION.opacity), 0, 1),
      visible: layer.visible,
    })),
  };
}
