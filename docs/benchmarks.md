# Benchmarks

`bun run bench` (or `MERIDIAN_URL=http://127.0.0.1:4173 bun run bench` against `vite preview`) drives headless Chromium through fixed scenarios. Results are written to `benchmarks/results/<commit>.json`. Always benchmark the production build: the Vite dev server serves unbundled modules and roughly doubles first idle.

Headless Chromium renders with SwiftShader (software) by default, which makes frame rates meaningless. The harness passes `--use-angle=gl` so it reaches the real GPU, and records the renderer string with every run.

## Budgets

| Metric                       | Budget         |
| ---------------------------- | -------------- |
| Initial JS (app chunk, gzip) | 350 KB         |
| First map idle               | under 4 s      |
| Pan frame rate               | 50 FPS or more |
| JS heap                      | under 300 MB   |
| Requests for the first view  | 60 or fewer    |

## 2026-12-26, commit d88ac6f, production build

Renderer: Intel HD Graphics 520 (Mesa, ANGLE over OpenGL ES 3.2), 1440x900, i5-6300U, 2 cores, with the dev and preview servers running.

Bundle: app chunk 150.7 KB gzip (within budget), MapLibre chunk 260.9 KB, deck.gl chunk 312.7 KB, CSS 12.5 KB.

| Scenario              | First idle | Pan FPS (run 1 / run 2) | Heap  | Requests |
| --------------------- | ---------- | ----------------------- | ----- | -------- |
| country-mercator (r5) | 3.9 s      | 47.2 / 56.3             | 35 MB | 25       |
| addis-r8-pitched (r8) | 3.0 s      | 37.6 / 45.2             | 50 MB | 36       |
| globe (r4)            | 4.1 s      | 58.6 / 59.1             | 26 MB | 17       |
| country, basemap only | 2.1 s      | 45.1                    | 23 MB | 23       |
| addis, basemap only   | 3.6 s      | 44.8                    | 22 MB | 30       |

## What this shows, and what it does not

- Heap and request budgets pass with wide margins.
- First idle is at the budget, and the globe misses it by 89 ms.
- Pan FPS misses the budget in the pitched view, but the pitched view runs at about 45 FPS with **no** deck.gl layers at all. That cost is MapLibre rendering the pitched basemap on this GPU, not the data layers.
- Run-to-run variance is up to 9 FPS on this machine, and a basemap-only run came out slower than a run with layers. Single runs cannot gate a budget. Next step: median of 5 runs per scenario, on a quiet machine, before any budget is enforced in a script.
- Tile latency is not reported here: the resource filter mixed local PMTiles range requests with remote glyph fetches. It needs separate buckets per origin.
