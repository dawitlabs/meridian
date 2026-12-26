import type { Layer } from "@deck.gl/core";
import {
  type Camera,
  canonicalizeCamera,
  decodeMapState,
  encodeMapState,
  type LayerId,
  type MapState,
  type UrlIssue,
} from "@meridian/contracts";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { earthquakeLayer } from "../layers/earthquakes";
import { populationLayer } from "../layers/population";
import { useEarthquakes, usePopulation } from "../layers/useLayerData";
import { useAdaptiveQuality } from "../map/adaptiveQuality";
import { basemapStyle } from "../map/basemap";
import { readCamera, useMapEngine } from "../map/useMapEngine";
import { DevPanel } from "./DevPanel";

function sameCamera(a: Camera, b: Camera): boolean {
  const x = canonicalizeCamera(a);
  const y = canonicalizeCamera(b);
  return (
    x.lng === y.lng &&
    x.lat === y.lat &&
    x.zoom === y.zoom &&
    x.pitch === y.pitch &&
    x.bearing === y.bearing
  );
}

export function Explorer({ state }: { state: MapState }) {
  const navigate = useNavigate();
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const latestState = useRef(state);
  latestState.current = state;
  // The router re-stringifies search through encodeMapState, so only the raw browser URL shows what was typed.
  const [initialIssues] = useState<UrlIssue[]>(() => decodeMapState(window.location.search).issues);
  const [renderErrors, setRenderErrors] = useState<Partial<Record<string, string>>>({});

  const update = useCallback(
    (next: (current: MapState) => MapState, options: { replace: boolean }) => {
      void navigate({ to: "/", search: (current) => next(current as MapState), ...options });
    },
    [navigate],
  );

  const engine = useMapEngine({
    container,
    getState: () => latestState.current,
    onCameraSettled: (camera) => update((current) => ({ ...current, camera }), { replace: true }),
    onLayerError: (layerId, error) =>
      setRenderErrors((current) => ({ ...current, [layerId]: error.message })),
  });

  useEffect(() => {
    const canonical = `?${encodeMapState(state)}`;
    if (window.location.search !== canonical) router.history.replace(`/${canonical}`);
  }, [state, router]);

  useEffect(() => {
    const { map } = engine;
    if (!map || sameCamera(readCamera(map), state.camera)) return;
    const { lng, lat, zoom, pitch, bearing } = state.camera;
    map.jumpTo({ center: [lng, lat], zoom, pitch, bearing });
  }, [engine, state.camera]);

  useEffect(() => {
    engine.map?.setProjection({ type: state.projection });
  }, [engine.map, state.projection]);

  const appliedBasemap = useRef(state.basemap);
  useEffect(() => {
    if (!engine.map || appliedBasemap.current === state.basemap) return;
    appliedBasemap.current = state.basemap;
    engine.map.setStyle(basemapStyle(state.basemap));
  }, [engine.map, state.basemap]);

  const layerState = (id: LayerId) => state.layers.find((layer) => layer.id === id);
  const populationState = layerState("population");
  const earthquakeState = layerState("earthquakes");
  const population = usePopulation(engine.viewport, populationState?.visible === true);
  const earthquakes = useEarthquakes(earthquakeState?.visible === true);

  useAdaptiveQuality(engine.map, engine.overlay);

  useEffect(() => {
    if (engine.map) setRenderErrors({});
  }, [engine.map]);

  // deck.gl layer instances hold GPU objects, so a rebuilt engine gets fresh instances.
  const layers = useMemo(() => {
    if (!engine.map) return [];
    const ordered: Layer[] = [];
    for (const entry of state.layers) {
      if (renderErrors[entry.id]) continue;
      if (entry.id === "population") {
        ordered.push(populationLayer({ data: population.data, max: population.max, ...entry }));
      } else {
        ordered.push(earthquakeLayer({ data: earthquakes.data, ...entry }));
      }
    }
    return ordered;
  }, [engine.map, state.layers, renderErrors, population.data, population.max, earthquakes.data]);

  useEffect(() => {
    if (!engine.map) return;
    engine.overlay.current?.setProps({ layers });
  }, [engine.map, engine.overlay, layers]);

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <div
        ref={container}
        className="h-dvh w-full"
        style={{ height: "100dvh", width: "100%" }}
        role="application"
        aria-label="Map"
      />
      <DevPanel
        state={state}
        issues={initialIssues}
        engine={engine}
        statuses={{ population: population.status, earthquakes: earthquakes.status }}
        renderErrors={renderErrors}
        resolution={population.resolution}
        onChange={update}
        onClearRenderError={(id) => setRenderErrors((current) => ({ ...current, [id]: undefined }))}
      />
    </main>
  );
}
