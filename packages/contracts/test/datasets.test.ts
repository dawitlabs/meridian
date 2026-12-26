import { describe, expect, it } from "vitest";
import { DATASETS, isStale } from "../src/datasets";
import { LAYERS } from "../src/layers";

describe("dataset registry", () => {
  it("records source, licence, attribution and coverage for every dataset", () => {
    for (const dataset of DATASETS) {
      expect(dataset.source.url).toMatch(/^https:\/\//);
      expect(dataset.licence.url).toMatch(/^https:\/\//);
      expect(dataset.attribution.length).toBeGreaterThan(0);
      expect(dataset.coverage).toBeDefined();
      if (dataset.version !== "live") expect(dataset.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("backs every layer with a registered dataset and a unique URL key", () => {
    const datasetIds = new Set<string>(DATASETS.map((dataset) => dataset.id));
    for (const layer of LAYERS) expect(datasetIds.has(layer.datasetId)).toBe(true);
    expect(new Set(LAYERS.map((layer) => layer.urlKey)).size).toBe(LAYERS.length);
  });
});

describe("isStale", () => {
  const [, population, earthquakes] = DATASETS;

  it("flags a dated dataset once its staleness budget has passed", () => {
    expect(isStale(population, new Date("2027-06-01T00:00:00Z"))).toBe(false);
    expect(isStale(population, new Date("2028-02-01T00:00:00Z"))).toBe(true);
  });

  it("never flags a live feed", () => {
    expect(isStale(earthquakes, new Date("2099-01-01T00:00:00Z"))).toBe(false);
  });
});
