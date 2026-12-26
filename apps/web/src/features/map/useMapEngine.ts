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

export function useMapEngine(options: {
  container: RefObject<HTMLDivElement | null>;
  initial: MapState;
  onCameraSettled: (camera: Camera) => void;
  onLayerError: (layerId: string, error: Error) => void;
}): MapEngine & { overlay: RefObject<MapLibreOverlay | null> } {
  const [engine, setEngine] = useState<MapEngine>({
    map: null,
    viewport: null,
    status: "starting",
    basemapFailed: false,
  });
  const overlay = useRef<MapLibreOverlay | null>(null);
  const callbacks = useRef(options);
  callbacks.current = options;

  useEffect(() => {
    const element = callbacks.current.container.current;
    if (!element) return;
    configureMapRuntime();
    const { camera, projection, basemap } = callbacks.current.initial;
    const map = new MapLibreMap({
      container: element,
      style: basemapStyle(basemap),
      center: [camera.lng, camera.lat],
      zoom: camera.zoom,
      pitch: camera.pitch,
      bearing: camera.bearing,
      maxPitch: 85,
      attributionControl: { compact: true },
    });
    const deck = new MapLibreOverlay({
      interleaved: false,
      layers: [],
      onError: (error: Error, layer?: Layer | null) => {
        callbacks.current.onLayerError(layer?.id ?? "unknown", error);
      },
    });
    map.addControl(deck);
    overlay.current = deck;

    map.on("style.load", () => map.setProjection({ type: projection }));
    map.once("load", () =>
      setEngine((current) => ({ ...current, map, status: "ready", viewport: readViewport(map) })),
    );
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
    map.on("webglcontextlost", () => setEngine((current) => ({ ...current, status: "gpu-lost" })));
    map.on("webglcontextrestored", () => setEngine((current) => ({ ...current, status: "ready" })));

    return () => {
      overlay.current = null;
      map.remove();
    };
  }, []);

  return { ...engine, overlay };
}
