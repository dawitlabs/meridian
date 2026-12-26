import { decodeH3Records, encodeH3Records } from "@meridian/contracts";
import * as fc from "fast-check";
import {
  cellToParent,
  gridDisk,
  h3IndexToSplitLong,
  latLngToCell,
  splitLongToH3Index,
} from "h3-js";
import { describe, expect, it } from "vitest";
import {
  aggregateToResolution,
  partitionCells,
  sum,
  validateCells,
} from "../src/population/pyramid";

const BBOX = [32.99, 3.4, 47.99, 14.9] as const;
const ADDIS = latLngToCell(9.03, 38.74, 8);

describe("validateCells", () => {
  it("rejects invalid cells, wrong resolutions, bad populations and cells outside the region", () => {
    const result = validateCells(
      [
        { h3: ADDIS, population: 10 },
        { h3: "not-a-cell", population: 5 },
        { h3: cellToParent(ADDIS, 7), population: 5 },
        { h3: gridDisk(ADDIS, 1)[1] ?? ADDIS, population: Number.NaN },
        { h3: gridDisk(ADDIS, 1)[2] ?? ADDIS, population: 0 },
        { h3: latLngToCell(51.5, -0.12, 8), population: 7 },
      ],
      { resolution: 8, bbox: BBOX },
    );
    expect([...result.cells]).toEqual([[ADDIS, 10]]);
    expect(result.rejected).toEqual({
      "invalid-cell": 1,
      "wrong-resolution": 1,
      "bad-population": 2,
      "outside-region": 1,
    });
  });

  it("counts duplicates and sums their population", () => {
    const result = validateCells(
      [
        { h3: ADDIS, population: 1 },
        { h3: ADDIS, population: 2 },
      ],
      { resolution: 8, bbox: BBOX },
    );
    expect(result.duplicates).toBe(1);
    expect(result.cells.get(ADDIS)).toBe(3);
  });
});

describe("aggregation", () => {
  const cells = new Map(gridDisk(ADDIS, 12).map((h3, index) => [h3, (index % 50) + 1]));

  it("conserves population at every resolution", () => {
    const total = sum(cells.values());
    for (const resolution of [3, 4, 5, 6, 7, 8]) {
      expect(sum(aggregateToResolution(cells, resolution).values())).toBe(total);
    }
  });

  it("puts every cell in exactly one partition keyed by its parent", () => {
    const partitions = partitionCells(cells, 3);
    let count = 0;
    for (const [key, partition] of partitions) {
      for (const h3 of partition.keys()) expect(cellToParent(h3, 3)).toBe(key);
      count += partition.size;
    }
    expect(count).toBe(cells.size);
  });
});

describe("H3 binary format", () => {
  it("round-trips cells and integer populations exactly", async () => {
    const cell = fc
      .tuple(
        fc.double({ min: 3.4, max: 14.9, noNaN: true }),
        fc.double({ min: 33, max: 47.9, noNaN: true }),
      )
      .map(([lat, lng]) => latLngToCell(lat, lng, 8));
    await fc.assert(
      fc.property(
        fc.uniqueArray(cell, { maxLength: 200 }),
        fc.integer({ min: 1, max: 16_000_000 }),
        (h3s, value) => {
          const records = h3s.map((h3) => {
            const [low, high] = h3IndexToSplitLong(h3);
            return { low, high, value };
          });
          const bytes = encodeH3Records(8, records);
          const decoded = decodeH3Records(bytes.buffer as ArrayBuffer);
          if (!decoded.ok) throw new Error(decoded.error.kind);
          expect(decoded.resolution).toBe(8);
          expect(
            decoded.records.map((record) => splitLongToH3Index(record.low, record.high)),
          ).toEqual(h3s);
          expect(decoded.records.every((record) => record.value === value)).toBe(true);
        },
      ),
    );
  });

  it("rejects truncated, foreign and oversized buffers with typed errors", () => {
    const valid = encodeH3Records(8, [{ low: 1, high: 2, value: 3 }]);
    expect(decodeH3Records(new ArrayBuffer(4))).toEqual({
      ok: false,
      error: { kind: "too-short" },
    });
    expect(decodeH3Records(valid.slice(0, 20).buffer as ArrayBuffer)).toMatchObject({
      ok: false,
      error: { kind: "length-mismatch" },
    });
    const foreign = new Uint8Array(valid);
    foreign[0] = 0;
    expect(decodeH3Records(foreign.buffer as ArrayBuffer)).toMatchObject({
      error: { kind: "bad-magic" },
    });
    const huge = new Uint8Array(valid);
    new DataView(huge.buffer).setUint32(8, 0xffffffff, true);
    expect(decodeH3Records(huge.buffer as ArrayBuffer)).toMatchObject({
      error: { kind: "too-many-records" },
    });
  });
});
