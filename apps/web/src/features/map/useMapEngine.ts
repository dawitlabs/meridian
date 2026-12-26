import type { Layer } from "@deck.gl/core";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import type { Camera, MapState } from "@meridian/contracts";
import { canonicalizeCamera } from "@meridian/contracts";
import { addProtocol, Map as MapLibreMap, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import { type RefObject, useEffect, useRef, useState } from "react";
import { readViewport, type Viewport } from "../layers/viewport";
import { BASEMAP_SOURCE_IDS, basemapStyle } from "./basemap";

export type EngineStatus = "starting" | "ready" | "gpu-lost";

export interface MapEngine {
  map: MapLibreMap | null;
  viewport: Viewport | null;
  status: EngineStatus;
  basemapFailed: boolean;
}

let runtimeConfigured = false;

// Vite pre-bundles maplibre-gl into .vite/deps without its sibling worker file, so the default worker URL 404s.
function configureMapRuntime(): void {
  if (runtimeConfigured) return;
  setWorkerUrl(workerUrl);
  addProtocol("pmtiles", new Protocol().tile);
  runtimeConfigured = true;
}

export function readCamera(map: MapLibreMap): Camera {
  const centre = map.getCenter();
  return canonicalizeCamera({
    lng: centre.lng,
    lat: centre.lat,
    zoom: map.getZoom(),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
  });
}

const RECOVERY_DELAY_MS = 1000;
const MAX_RECOVERY_ATTEMPTS = 5;

function createEngine(element: HTMLDivElement, state: MapState): MapLibreMap {
  const { camera, basemap } = state;
  return new MapLibreMap({
    container: element,
    style: basemapStyle(basemap),
    center: [camera.lng, camera.lat],
    zoom: camera.zoom,
    pitch: camera.pitch,
    bearing: camera.bearing,
    maxPitch: 85,
    attributionControl: { compact: true },
  });
}

// A lost WebGL context is recovered by rebuilding the map and overlay from the current URL state:
// MapLibre's own restore leaves an empty canvas and deck.gl's canvas cannot be restored at all.
export function useMapEngine(options: {
  container: RefObject<HTMLDivElement | null>;
  getState: () => MapState;
  onCameraSettled: (camera: Camera) => void;
  onLayerError: (layerId: string, error: Error) => void;
}): MapEngine & { overlay: RefObject<MapLibreOverlay | null> } {
  const [engine, setEngine] = useState<MapEngine>({
    map: null,
    viewport: null,
    status: "starting",
    basemapFailed: false,
  });
  const [generation, setGeneration] = useState(0);
  const overlay = useRef<MapLibreOverlay | null>(null);
  const attempts = useRef(0);
  const callbacks = useRef(options);
  callbacks.current = options;

  // biome-ignore lint/correctness/useExhaustiveDependencies: generation is the rebuild trigger.
  useEffect(() => {
    const element = callbacks.current.container.current;
    if (!element) return;
    configureMapRuntime();
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRebuild = () => {
      if (recoveryTimer !== undefined || attempts.current >= MAX_RECOVERY_ATTEMPTS) return;
      const delay = RECOVERY_DELAY_MS * 2 ** attempts.current;
      attempts.current++;
      recoveryTimer = setTimeout(() => setGeneration((value) => value + 1), delay);
    };
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setEngine((current) => ({ ...current, map: null, status: "gpu-lost" }));
      scheduleRebuild();
    };
    element.addEventListener("webglcontextlost", handleContextLost, { capture: true });

    const state = callbacks.current.getState();
    let map: MapLibreMap;
    try {
      map = createEngine(element, state);
    } catch {
      setEngine((current) => ({ ...current, map: null, status: "gpu-lost" }));
      scheduleRebuild();
      return () => {
        clearTimeout(recoveryTimer);
        element.removeEventListener("webglcontextlost", handleContextLost, { capture: true });
      };
    }
    const deck = new MapLibreOverlay({
      interleaved: false,
      layers: [],
      onError: (error: Error, layer?: Layer | null) => {
        callbacks.current.onLayerError(layer?.id ?? "unknown", error);
      },
    });
    map.addControl(deck);
    overlay.current = deck;

    map.on("style.load", () =>
      map.setProjection({ type: callbacks.current.getState().projection }),
    );
    map.once("load", () => {
      attempts.current = 0;
      setEngine((current) => ({ ...current, map, status: "ready", viewport: readViewport(map) }));
    });
    map.once("idle", () => performance.mark("meridian:first-idle"));
    map.on("moveend", () => {
      setEngine((current) => ({ ...current, viewport: readViewport(map) }));
      callbacks.current.onCameraSettled(readCamera(map));
    });
    map.on("error", (event) => {
      if (
        "sourceId" in event &&
        typeof event.sourceId === "string" &&
        BASEMAP_SOURCE_IDS.has(event.sourceId)
      ) {
        setEngine((current) => ({ ...current, basemapFailed: true }));
      }
    });

    return () => {
      clearTimeout(recoveryTimer);
      element.removeEventListener("webglcontextlost", handleContextLost, { capture: true });
      overlay.current = null;
      map.remove();
    };
  }, [generation]);

  return { ...engine, overlay };
}
