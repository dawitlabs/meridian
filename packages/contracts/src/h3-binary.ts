const MAGIC = 0x5033484d; // "MH3P" read as a little-endian uint32
const FORMAT_VERSION = 1;
const HEADER_BYTES = 12;
const RECORD_BYTES = 12;

export const MAX_H3_RECORDS = 2_000_000;

export interface H3Record {
  low: number;
  high: number;
  value: number;
}

export type H3DecodeError =
  | { kind: "too-short" }
  | { kind: "bad-magic" }
  | { kind: "unsupported-version"; version: number }
  | { kind: "length-mismatch"; expected: number; actual: number }
  | { kind: "too-many-records"; count: number };

export type H3DecodeResult =
  { ok: true; resolution: number; records: H3Record[] } | { ok: false; error: H3DecodeError };

export function encodeH3Records(resolution: number, records: readonly H3Record[]): Uint8Array {
  const buffer = new ArrayBuffer(HEADER_BYTES + records.length * RECORD_BYTES);
  const view = new DataView(buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint8(4, FORMAT_VERSION);
  view.setUint8(5, resolution);
  view.setUint32(8, records.length, true);
  records.forEach((record, index) => {
    const offset = HEADER_BYTES + index * RECORD_BYTES;
    view.setUint32(offset, record.low, true);
    view.setUint32(offset + 4, record.high, true);
    view.setFloat32(offset + 8, record.value, true);
  });
  return new Uint8Array(buffer);
}

export function decodeH3Records(bytes: ArrayBuffer): H3DecodeResult {
  if (bytes.byteLength < HEADER_BYTES) return { ok: false, error: { kind: "too-short" } };
  const view = new DataView(bytes);
  if (view.getUint32(0, true) !== MAGIC) return { ok: false, error: { kind: "bad-magic" } };
  const version = view.getUint8(4);
  if (version !== FORMAT_VERSION) {
    return { ok: false, error: { kind: "unsupported-version", version } };
  }
  const count = view.getUint32(8, true);
  if (count > MAX_H3_RECORDS) return { ok: false, error: { kind: "too-many-records", count } };
  const expected = HEADER_BYTES + count * RECORD_BYTES;
  if (bytes.byteLength !== expected) {
    return { ok: false, error: { kind: "length-mismatch", expected, actual: bytes.byteLength } };
  }
  const records: H3Record[] = new Array(count);
  for (let index = 0; index < count; index++) {
    const offset = HEADER_BYTES + index * RECORD_BYTES;
    records[index] = {
      low: view.getUint32(offset, true),
      high: view.getUint32(offset + 4, true),
      value: view.getFloat32(offset + 8, true),
    };
  }
  return { ok: true, resolution: view.getUint8(5), records };
}
