import { MAX_PITCH, MAX_ZOOM, MERCATOR_MAX_LATITUDE, MIN_PITCH, MIN_ZOOM, roundTo } from "../geo";
import { layerById, layerByUrlKey } from "../layers";
import {
  BASEMAPS,
  type Camera,
  canonicalizeMapState,
  DEFAULT_MAP_STATE,
  type LayerState,
  type MapState,
  PRECISION,
  PROJECTIONS,
  URL_STATE_VERSION,
} from "./schema";

export type UrlIssueCode =
  | "unknown-param"
  | "duplicate-param"
  | "invalid-version"
  | "future-version"
  | "malformed-camera"
  | "out-of-range"
  | "invalid-value"
  | "unknown-layer"
  | "duplicate-layer"
  | "too-many-layers";

export interface UrlIssue {
  code: UrlIssueCode;
  param: string;
}

export interface DecodeResult {
  state: MapState;
  issues: UrlIssue[];
}

const KNOWN_PARAMS = new Set(["v", "c", "p", "b", "l"]);
const MAX_LAYER_TOKENS = 32;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const LAYER_TOKEN = /^(!?)([a-z0-9]+)(?::(\d{1,3}))?$/;

function formatNumber(value: number, decimals: number): string {
  return String(roundTo(value, decimals));
}

function encodeCamera(camera: Camera): string {
  const fields = [
    formatNumber(camera.zoom, PRECISION.zoom),
    formatNumber(camera.lat, PRECISION.lngLat),
    formatNumber(camera.lng, PRECISION.lngLat),
    formatNumber(camera.bearing, PRECISION.angle),
    formatNumber(camera.pitch, PRECISION.angle),
  ];
  while (fields.length > 3 && fields.at(-1) === "0") fields.pop();
  return fields.join(",");
}

function encodeLayer(layer: LayerState): string {
  const percent = Math.round(layer.opacity * 100);
  const opacity = percent === 100 ? "" : `:${percent}`;
  return `${layer.visible ? "" : "!"}${layerById(layer.id).urlKey}${opacity}`;
}

export function encodeMapState(state: MapState): string {
  const canonical = canonicalizeMapState(state);
  const parts = [`v=${URL_STATE_VERSION}`, `c=${encodeCamera(canonical.camera)}`];
  if (canonical.projection !== DEFAULT_MAP_STATE.projection)
    parts.push(`p=${canonical.projection}`);
  if (canonical.basemap !== DEFAULT_MAP_STATE.basemap) parts.push(`b=${canonical.basemap}`);
  parts.push(`l=${canonical.layers.map(encodeLayer).join(",")}`);
  return parts.join("&");
}

type VersionRead = { kind: "current" } | { kind: "future" };

function readVersion(raw: string | null, issues: UrlIssue[]): VersionRead {
  if (raw === null || raw === String(URL_STATE_VERSION)) return { kind: "current" };
  if (/^\d{1,6}$/.test(raw) && Number(raw) > URL_STATE_VERSION) {
    issues.push({ code: "future-version", param: "v" });
    return { kind: "future" };
  }
  issues.push({ code: "invalid-version", param: "v" });
  return { kind: "current" };
}

function rangeCheck(value: number, min: number, max: number, issues: UrlIssue[]): void {
  if (value < min || value > max) issues.push({ code: "out-of-range", param: "c" });
}

function decodeCamera(raw: string | null, issues: UrlIssue[]): Camera {
  if (raw === null) return DEFAULT_MAP_STATE.camera;
  const fields = raw.split(",");
  if (fields.length < 3 || fields.length > 5 || !fields.every((field) => DECIMAL.test(field))) {
    issues.push({ code: "malformed-camera", param: "c" });
    return DEFAULT_MAP_STATE.camera;
  }
  const [zoom = 0, lat = 0, lng = 0, bearing = 0, pitch = 0] = fields.map(Number);
  rangeCheck(lat, -MERCATOR_MAX_LATITUDE, MERCATOR_MAX_LATITUDE, issues);
  rangeCheck(zoom, MIN_ZOOM, MAX_ZOOM, issues);
  rangeCheck(pitch, MIN_PITCH, MAX_PITCH, issues);
  return { lng, lat, zoom, pitch, bearing };
}

function decodeEnum<T extends string>(
  raw: string | null,
  options: { allowed: readonly T[]; fallback: T; param: string; issues: UrlIssue[] },
): T {
  if (raw === null) return options.fallback;
  const match = options.allowed.find((value) => value === raw);
  if (match) return match;
  options.issues.push({ code: "invalid-value", param: options.param });
  return options.fallback;
}

function decodeLayerToken(token: string, issues: UrlIssue[]): LayerState | undefined {
  const match = LAYER_TOKEN.exec(token);
  if (!match) {
    issues.push({ code: "invalid-value", param: "l" });
    return undefined;
  }
  const [, hidden, key = "", percentRaw] = match;
  const layer = layerByUrlKey(key);
  if (!layer) {
    issues.push({ code: "unknown-layer", param: "l" });
    return undefined;
  }
  const percent = percentRaw === undefined ? 100 : Number(percentRaw);
  if (percent > 100) issues.push({ code: "out-of-range", param: "l" });
  return { id: layer.id, opacity: Math.min(percent, 100) / 100, visible: hidden !== "!" };
}

function decodeLayers(raw: string | null, issues: UrlIssue[]): LayerState[] {
  if (raw === null) return DEFAULT_MAP_STATE.layers;
  if (raw === "") return [];
  const tokens = raw.split(",");
  if (tokens.length > MAX_LAYER_TOKENS) issues.push({ code: "too-many-layers", param: "l" });
  const layers: LayerState[] = [];
  for (const token of tokens.slice(0, MAX_LAYER_TOKENS)) {
    const layer = decodeLayerToken(token, issues);
    if (!layer) continue;
    if (layers.some((existing) => existing.id === layer.id)) {
      issues.push({ code: "duplicate-layer", param: "l" });
      continue;
    }
    layers.push(layer);
  }
  return layers;
}

function collectParamIssues(params: URLSearchParams, issues: UrlIssue[]): void {
  for (const key of new Set(params.keys())) {
    if (!KNOWN_PARAMS.has(key)) issues.push({ code: "unknown-param", param: key });
    else if (params.getAll(key).length > 1) issues.push({ code: "duplicate-param", param: key });
  }
}

export function decodeMapState(search: string): DecodeResult {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const issues: UrlIssue[] = [];
  collectParamIssues(params, issues);
  if (readVersion(params.get("v"), issues).kind === "future") {
    return { state: canonicalizeMapState(DEFAULT_MAP_STATE), issues };
  }
  const state: MapState = {
    camera: decodeCamera(params.get("c"), issues),
    projection: decodeEnum(params.get("p"), {
      allowed: PROJECTIONS,
      fallback: DEFAULT_MAP_STATE.projection,
      param: "p",
      issues,
    }),
    basemap: decodeEnum(params.get("b"), {
      allowed: BASEMAPS,
      fallback: DEFAULT_MAP_STATE.basemap,
      param: "b",
      issues,
    }),
    layers: decodeLayers(params.get("l"), issues),
  };
  return { state: canonicalizeMapState(state), issues };
}
