import type { BBox } from "./geo";

export interface Region {
  id: string;
  name: string;
  bbox: BBox;
  initialCamera: { lng: number; lat: number; zoom: number };
}

export const REGION: Region = {
  id: "ethiopia",
  name: "Ethiopia",
  bbox: [32.99, 3.4, 47.99, 14.9],
  initialCamera: { lng: 39.6, lat: 8.6, zoom: 5.2 },
};
