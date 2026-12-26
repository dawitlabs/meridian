import { describe, expect, it } from "vitest";
import { containsLngLat, normalizeBearing, roundTo, wrapLongitude } from "../src/geo";

describe("wrapLongitude", () => {
  it.each([
    [0, 0],
    [180, -180],
    [-180, -180],
    [190, -170],
    [-190, 170],
    [540, -180],
    [-725, -5],
  ])("wraps %d to %d", (input, expected) => {
    expect(wrapLongitude(input)).toBeCloseTo(expected, 10);
  });
});

describe("normalizeBearing", () => {
  it.each([
    [0, 0],
    [180, 180],
    [-180, 180],
    [270, -90],
    [-270, 90],
    [720, 0],
  ])("normalizes %d to %d", (input, expected) => {
    expect(normalizeBearing(input)).toBeCloseTo(expected, 10);
  });
});

describe("roundTo", () => {
  it("never returns negative zero", () => {
    expect(Object.is(roundTo(-0.000001, 5), 0)).toBe(true);
  });

  it("rounds to the requested decimals", () => {
    expect(roundTo(8.540149, 5)).toBe(8.54015);
    expect(roundTo(12.345, 2)).toBe(12.35);
  });
});

describe("containsLngLat", () => {
  it("includes the boundary and excludes points outside", () => {
    const bbox = [33, 3, 48, 15] as const;
    expect(containsLngLat(bbox, [33, 3])).toBe(true);
    expect(containsLngLat(bbox, [39.27, 8.54])).toBe(true);
    expect(containsLngLat(bbox, [32.99, 8])).toBe(false);
  });
});
