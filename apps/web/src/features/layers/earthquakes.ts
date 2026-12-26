import { ScatterplotLayer } from "@deck.gl/layers";
import { datasetById } from "@meridian/contracts";
import { z } from "zod";
import { LayerDataError } from "./population";

const feedUrl = datasetById("usgs-earthquakes").source.url;

const featureSchema = z.object({
  id: z.string(),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number(), z.number()]) }),
  properties: z.object({
    mag: z.number().nullable(),
    place: z.string().nullable(),
    time: z.number(),
  }),
});

const feedSchema = z.object({ features: z.array(z.unknown()).max(50_000) });

export interface Earthquake {
  id: string;
  position: [number, number];
  depthKm: number;
  magnitude: number;
  place: string;
  time: number;
}

export async function fetchEarthquakes(signal: AbortSignal): Promise<Earthquake[]> {
  const response = await fetch(feedUrl, { signal });
  if (!response.ok) throw new LayerDataError("earthquakes", `HTTP ${response.status}`);
  const feed = feedSchema.safeParse(await response.json());
  if (!feed.success) throw new LayerDataError("earthquakes", "feed failed validation");
  const quakes: Earthquake[] = [];
  for (const raw of feed.data.features) {
    const parsed = featureSchema.safeParse(raw);
    if (!parsed.success || parsed.data.properties.mag === null) continue;
    const [lng, lat, depthKm] = parsed.data.geometry.coordinates;
    quakes.push({
      id: parsed.data.id,
      position: [lng, lat],
      depthKm,
      magnitude: parsed.data.properties.mag,
      place: parsed.data.properties.place ?? "Unknown location",
      time: parsed.data.properties.time,
    });
  }
  return quakes;
}

export function earthquakeLayer(options: {
  data: Earthquake[];
  opacity: number;
  visible: boolean;
}): ScatterplotLayer<Earthquake> {
  return new ScatterplotLayer<Earthquake>({
    id: "earthquakes",
    data: options.data,
    getPosition: (quake) => quake.position,
    getRadius: (quake) => Math.max(2, quake.magnitude * 3),
    radiusUnits: "pixels",
    getFillColor: (quake) => (quake.depthKm < 70 ? [220, 60, 40, 200] : [240, 160, 40, 200]),
    getLineColor: [255, 255, 255, 220],
    lineWidthUnits: "pixels",
    getLineWidth: 1,
    stroked: true,
    pickable: true,
    opacity: options.opacity,
    visible: options.visible,
  });
}
