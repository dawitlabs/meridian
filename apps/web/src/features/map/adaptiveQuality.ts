import type { MapLibreOverlay } from "@deck.gl/maplibre";
import type { Map as MapLibreMap } from "maplibre-gl";
import { type RefObject, useEffect } from "react";

export const LOW_FPS = 40;
export const HIGH_FPS = 55;
const WINDOW = 3;
const MIN_INTERACTION_MS = 400;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

// Only the canvas pixel ratio changes: geometry, precision and data are never simplified.
export function nextPixelRatio(options: {
  current: number;
  native: number;
  recentFps: readonly number[];
}): number {
  const { current, native, recentFps } = options;
  if (recentFps.length < WINDOW) return current;
  const fps = median(recentFps.slice(-WINDOW));
  const tiers = [...new Set([native, Math.min(native, 1.5), 1])].sort((a, b) => b - a);
  const index = Math.max(0, tiers.indexOf(current));
  if (fps < LOW_FPS) return tiers[Math.min(tiers.length - 1, index + 1)] ?? current;
  if (fps > HIGH_FPS) return tiers[Math.max(0, index - 1)] ?? current;
  return current;
}

export function useAdaptiveQuality(
  map: MapLibreMap | null,
  overlay: RefObject<MapLibreOverlay | null>,
): void {
  useEffect(() => {
    if (!map) return;
    const native = window.devicePixelRatio || 1;
    const recentFps: number[] = [];
    let frames = 0;
    let startedAt = 0;
    let frame = 0;
    const count = () => {
      frames++;
      frame = requestAnimationFrame(count);
    };
    const handleMoveStart = () => {
      frames = 0;
      startedAt = performance.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(count);
    };
    const handleMoveEnd = () => {
      cancelAnimationFrame(frame);
      const elapsed = performance.now() - startedAt;
      if (elapsed < MIN_INTERACTION_MS) return;
      recentFps.push((frames * 1000) / elapsed);
      const current = map.getPixelRatio();
      const next = nextPixelRatio({ current, native, recentFps });
      if (next === current) return;
      map.setPixelRatio(next);
      overlay.current?.setProps({ useDevicePixels: next });
      recentFps.length = 0;
      performance.mark("meridian:pixel-ratio", { detail: { from: current, to: next } });
    };
    map.on("movestart", handleMoveStart);
    map.on("moveend", handleMoveEnd);
    return () => {
      cancelAnimationFrame(frame);
      map.off("movestart", handleMoveStart);
      map.off("moveend", handleMoveEnd);
    };
  }, [map, overlay]);
}
