import type { DatasetId } from "./datasets";

export interface LayerDefinition {
  id: string;
  urlKey: string;
  datasetId: DatasetId;
  defaultOpacity: number;
}

export const LAYERS = [
  { id: "population", urlKey: "pop", datasetId: "kontur-population-et", defaultOpacity: 0.85 },
  { id: "earthquakes", urlKey: "eq", datasetId: "usgs-earthquakes", defaultOpacity: 1 },
] as const satisfies readonly LayerDefinition[];

export type LayerId = (typeof LAYERS)[number]["id"];

export const LAYER_IDS = LAYERS.map((layer) => layer.id) as [LayerId, ...LayerId[]];

export function layerByUrlKey(key: string): (typeof LAYERS)[number] | undefined {
  return LAYERS.find((layer) => layer.urlKey === key);
}

export function layerById(id: LayerId): (typeof LAYERS)[number] {
  const layer = LAYERS.find((candidate) => candidate.id === id);
  if (!layer) throw new Error(`Unknown layer id: ${id}`);
  return layer;
}
