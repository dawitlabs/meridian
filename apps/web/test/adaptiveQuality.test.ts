import { describe, expect, it } from "vitest";
import { nextPixelRatio } from "../src/features/map/adaptiveQuality";

describe("nextPixelRatio", () => {
  it("waits for three interactions before changing anything", () => {
    expect(nextPixelRatio({ current: 2, native: 2, recentFps: [10, 10] })).toBe(2);
  });

  it("steps down one tier at a time when the median frame rate is low", () => {
    expect(nextPixelRatio({ current: 2, native: 2, recentFps: [20, 30, 35] })).toBe(1.5);
    expect(nextPixelRatio({ current: 1.5, native: 2, recentFps: [20, 30, 35] })).toBe(1);
    expect(nextPixelRatio({ current: 1, native: 2, recentFps: [5, 5, 5] })).toBe(1);
  });

  it("steps back up when the median frame rate is high, never past the native ratio", () => {
    expect(nextPixelRatio({ current: 1, native: 2, recentFps: [60, 60, 59] })).toBe(1.5);
    expect(nextPixelRatio({ current: 2, native: 2, recentFps: [60, 60, 60] })).toBe(2);
  });

  it("uses the median, so one slow interaction does not trigger a change", () => {
    expect(nextPixelRatio({ current: 2, native: 2, recentFps: [12, 50, 52] })).toBe(2);
  });

  it("does nothing on a 1x display", () => {
    expect(nextPixelRatio({ current: 1, native: 1, recentFps: [5, 5, 5] })).toBe(1);
  });
});
