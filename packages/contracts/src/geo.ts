export const MERCATOR_MAX_LATITUDE = 85.051129;
export const MIN_ZOOM = 0;
export const MAX_ZOOM = 24;
export const MIN_PITCH = 0;
export const MAX_PITCH = 85;

export type LngLat = readonly [lng: number, lat: number];

export type BBox = readonly [west: number, south: number, east: number, north: number];

export function wrapLongitude(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

export function normalizeBearing(bearing: number): number {
  const wrapped = ((((bearing + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function containsLngLat(bbox: BBox, [lng, lat]: LngLat): boolean {
  const [west, south, east, north] = bbox;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}
