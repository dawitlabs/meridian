import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LAYERS } from "../src/layers";
import { decodeMapState, encodeMapState } from "../src/url-state/codec";
import {
  BASEMAPS,
  CANONICAL_MAX_LATITUDE,
  canonicalizeMapState,
  DEFAULT_MAP_STATE,
  type MapState,
  mapStateSchema,
  PROJECTIONS,
} from "../src/url-state/schema";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const mapStateArbitrary: fc.Arbitrary<MapState> = fc.record({
  camera: fc.record({
    lng: finite(-180, 180),
    lat: finite(-CANONICAL_MAX_LATITUDE, CANONICAL_MAX_LATITUDE),
    zoom: finite(0, 24),
    pitch: finite(0, 85),
    bearing: finite(-179.9, 180),
  }),
  projection: fc.constantFrom(...PROJECTIONS),
  basemap: fc.constantFrom(...BASEMAPS),
  layers: fc
    .shuffledSubarray([...LAYERS])
    .chain((picked) =>
      fc.tuple(
        ...picked.map((layer) =>
          fc.record({ id: fc.constant(layer.id), opacity: finite(0, 1), visible: fc.boolean() }),
        ),
      ),
    ),
});

describe("URL state round trip", () => {
  it("decode(encode(state)) equals the canonical state with no issues", async () => {
    await fc.assert(
      fc.property(mapStateArbitrary, (state) => {
        const { state: decoded, issues } = decodeMapState(encodeMapState(state));
        expect(issues).toEqual([]);
        expect(decoded).toEqual(canonicalizeMapState(state));
      }),
      { numRuns: 2000 },
    );
  });

  it("encoding is deterministic: encode(decode(encode(state))) is stable", async () => {
    await fc.assert(
      fc.property(mapStateArbitrary, (state) => {
        const url = encodeMapState(state);
        expect(encodeMapState(decodeMapState(url).state)).toBe(url);
      }),
      { numRuns: 2000 },
    );
  });

  it("canonical states always satisfy the schema", async () => {
    await fc.assert(
      fc.property(mapStateArbitrary, (state) => {
        expect(mapStateSchema.safeParse(canonicalizeMapState(state)).success).toBe(true);
      }),
    );
  });
});

describe("decoding hostile input", () => {
  it("never throws and always yields a schema-valid state for arbitrary strings", async () => {
    await fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (search) => {
        const { state } = decodeMapState(search);
        expect(mapStateSchema.safeParse(state).success).toBe(true);
      }),
      { numRuns: 3000 },
    );
  });

  it("never throws for arbitrary values in known params", async () => {
    const value = fc.string({ maxLength: 60 });
    await fc.assert(
      fc.property(value, value, value, value, value, (v, c, p, b, l) => {
        const search = new URLSearchParams({ v, c, p, b, l }).toString();
        expect(mapStateSchema.safeParse(decodeMapState(search).state).success).toBe(true);
      }),
      { numRuns: 3000 },
    );
  });

  it("survives malformed percent-encoding", () => {
    const { state } = decodeMapState("v=1&c=%E0%A4%A&l=%ZZ");
    expect(mapStateSchema.safeParse(state).success).toBe(true);
  });
});

describe("canonical format", () => {
  it("produces the documented compact form", () => {
    const state: MapState = {
      camera: { lng: 39.271234, lat: 8.540149, zoom: 12.5, pitch: 60, bearing: 45 },
      projection: "globe",
      basemap: "dark",
      layers: [
        { id: "population", opacity: 0.85, visible: true },
        { id: "earthquakes", opacity: 1, visible: false },
      ],
    };
    expect(encodeMapState(state)).toBe(
      "v=1&c=12.5,8.54015,39.27123,45,60&p=globe&b=dark&l=pop:85,!eq",
    );
  });

  it("drops trailing zero camera fields but keeps a zero bearing before a pitch", () => {
    const flat = {
      ...DEFAULT_MAP_STATE,
      camera: { lng: 1, lat: 2, zoom: 3, pitch: 0, bearing: 0 },
    };
    expect(encodeMapState(flat)).toContain("c=3,2,1&");
    const tilted = { ...flat, camera: { ...flat.camera, pitch: 40 } };
    expect(encodeMapState(tilted)).toContain("c=3,2,1,0,40&");
  });

  it("writes an empty layer list explicitly", () => {
    expect(encodeMapState({ ...DEFAULT_MAP_STATE, layers: [] })).toMatch(/&l=$/);
    expect(decodeMapState("v=1&c=3,2,1&l=").state.layers).toEqual([]);
  });

  it("accepts a leading question mark", () => {
    expect(decodeMapState("?v=1&c=3,2,1&l=").state.camera.zoom).toBe(3);
  });
});

describe("fallbacks with notices", () => {
  it("falls back to the default camera for a malformed camera", () => {
    for (const c of ["", "1,2", "1,2,3,4,5,6", "a,b,c", "1e3,2,3", " 1,2,3", "Infinity,1,1"]) {
      const result = decodeMapState(`v=1&c=${encodeURIComponent(c)}`);
      expect(result.state.camera).toEqual(canonicalizeMapState(DEFAULT_MAP_STATE).camera);
      expect(result.issues).toContainEqual({ code: "malformed-camera", param: "c" });
    }
  });

  it("clamps latitude, zoom and pitch with an out-of-range notice", () => {
    const result = decodeMapState("v=1&c=30,95,10,0,120");
    expect(result.state.camera.lat).toBe(CANONICAL_MAX_LATITUDE);
    expect(result.state.camera.zoom).toBe(24);
    expect(result.state.camera.pitch).toBe(85);
    expect(result.issues.filter((issue) => issue.code === "out-of-range")).toHaveLength(3);
  });

  it("wraps longitude across the antimeridian without a notice", () => {
    const result = decodeMapState("v=1&c=4,0,190");
    expect(result.state.camera.lng).toBe(-170);
    expect(result.issues).toEqual([]);
    expect(decodeMapState("v=1&c=4,0,180").state.camera.lng).toBe(-180);
  });

  it("returns the default state for a future version", () => {
    const result = decodeMapState("v=7&c=3,2,1&b=dark");
    expect(result.state).toEqual(canonicalizeMapState(DEFAULT_MAP_STATE));
    expect(result.issues).toEqual([{ code: "future-version", param: "v" }]);
  });

  it("reads an invalid version as current with a notice", () => {
    const result = decodeMapState("v=one&c=3,2,1");
    expect(result.state.camera.zoom).toBe(3);
    expect(result.issues).toContainEqual({ code: "invalid-version", param: "v" });
  });

  it("drops unknown, duplicate and malformed layers", () => {
    const result = decodeMapState("v=1&c=3,2,1&l=pop:50,xyz,pop,EQ,eq:250");
    expect(result.state.layers).toEqual([
      { id: "population", opacity: 0.5, visible: true },
      { id: "earthquakes", opacity: 1, visible: true },
    ]);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      "unknown-layer",
      "duplicate-layer",
      "invalid-value",
      "out-of-range",
    ]);
  });

  it("bounds the work done on oversized layer lists", () => {
    const result = decodeMapState(`v=1&c=3,2,1&l=${Array(5000).fill("pop").join(",")}`);
    expect(result.state.layers).toHaveLength(1);
    expect(result.issues).toContainEqual({ code: "too-many-layers", param: "l" });
  });

  it("keeps the first of duplicate params and flags unknown params", () => {
    const result = decodeMapState("v=1&c=3,2,1&c=9,9,9&utm_source=x&b=sepia");
    expect(result.state.camera.zoom).toBe(3);
    expect(result.state.basemap).toBe("light");
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { code: "duplicate-param", param: "c" },
        { code: "unknown-param", param: "utm_source" },
        { code: "invalid-value", param: "b" },
      ]),
    );
  });

  it("returns the default state for an empty query", () => {
    expect(decodeMapState("")).toEqual({
      state: canonicalizeMapState(DEFAULT_MAP_STATE),
      issues: [],
    });
  });
});
