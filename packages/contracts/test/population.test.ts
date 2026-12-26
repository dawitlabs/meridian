import { cellToParent, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import { partitionsForBBox } from "../src/population";

describe("partitionsForBBox", () => {
  it("finds the partition under a viewport too small to contain any res-3 cell centre", () => {
    const addisPartition = cellToParent(latLngToCell(9.03, 38.74, 8), 3);
    const partitions = partitionsForBBox([38.72, 9.01, 38.76, 9.05]);
    expect(partitions.has(addisPartition)).toBe(true);
  });

  it("covers every corner of a large viewport", () => {
    const bbox = [33, 3.5, 47.9, 14.8] as const;
    const partitions = partitionsForBBox(bbox, 0);
    for (const [lat, lng] of [
      [3.5, 33],
      [14.8, 47.9],
      [9, 40],
    ]) {
      expect(partitions.has(latLngToCell(lat ?? 0, lng ?? 0, 3))).toBe(true);
    }
  });
});
