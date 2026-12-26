import { describe, expect, it } from "vitest";
import { basemapDatasets, DATASETS, datasetById, isStale } from "../src/datasets";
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

describe("basemap datasets", () => {
  it("has exactly one global basemap and only bounded regional extracts", () => {
    const { world, regional } = basemapDatasets();
    expect(world.coverage).toBe("global");
    for (const dataset of regional) expect(dataset.coverage).not.toBe("global");
  });
});

describe("isStale", () => {
  const population = datasetById("kontur-population-et");
  const earthquakes = datasetById("usgs-earthquakes");

  it("flags a dated dataset once its staleness budget has passed", () => {
    expect(isStale(population, new Date("2027-06-01T00:00:00Z"))).toBe(false);
    expect(isStale(population, new Date("2028-02-01T00:00:00Z"))).toBe(true);
  });

  it("never flags a live feed", () => {
    expect(isStale(earthquakes, new Date("2099-01-01T00:00:00Z"))).toBe(false);
  });
});
