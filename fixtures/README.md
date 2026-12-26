# Test fixtures

A small, deterministic slice of every dataset, so the browser suite runs in CI without downloading anything. 7 MB in total.

- `data/basemap/`: the world basemap to zoom 3, plus the Ethiopia extract clipped to Addis Ababa (38.6, 8.9 to 38.95, 9.15) to zoom 11. © OpenStreetMap contributors, Protomaps. ODbL 1.0.
- `data/basemap-assets/`: the Noto Sans glyph ranges the suite requests (measured from a full run), plus the v4 sprites. Fonts SIL OFL 1.1, icons MIT (tangrams/icons).
- `data/population/`: resolutions 4 to 6 in full, and resolution 7 and 8 partitions around Addis Ababa, with a matching manifest. Kontur Population, CC BY 4.0.

File names and versions match the dataset registry, so the app loads them unchanged. The USGS earthquake feed is mocked inside the tests themselves.

## Rebuild

With the full datasets installed in `data/build` and the raw extracts in `data/raw`:

```sh
cd packages/pipeline
MERIDIAN_GLYPH_RANGES=0-255,256-511,1536-1791,4608-4863,4864-5119,8192-8447,65024-65279 bun run fixtures
```

Run the suite against them with `MERIDIAN_DATA_DIR=../../fixtures/data bun run e2e`.
