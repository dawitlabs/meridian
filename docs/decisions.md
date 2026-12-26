# Decision records

Each record: context, decision, consequences. Superseded records stay, marked as such.

## D-001 Modular monolith on Bun (2026-12-26)

- **Context:** Phase 1 needs a map client, one API and shared contracts. The master architecture names many services; none has a load that justifies a process boundary yet.
- **Decision:** One repository, Bun workspaces: `apps/web` (Vite, React, TanStack Router), `apps/api` (Hono on Bun), `packages/contracts` (Zod schemas, URL codec, dataset and layer registries). Subsystems talk through each package's `src/index.ts` only.
- **Consequences:** One lockfile, one CI pipeline. A subsystem is split into a service only when its adoption condition in `technology-registry.md` is met.

## D-002 Vite SPA, not Next.js (2026-12-26)

- **Context:** The product is a full-screen WebGL canvas whose state lives in the URL. Server rendering adds nothing to a canvas and complicates WebGL lifecycles.
- **Decision:** Vite + React + TanStack Router, with search params owned by the router through a custom `parseSearch`/`stringifySearch` built on `decodeMapState`/`encodeMapState`. No nuqs.
- **Consequences:** Static hosting for the client. Share previews (Open Graph) need a small server route later.

## D-003 URL state format v1 (2026-12-26)

- **Decision:** `v=1&c=<zoom>,<lat>,<lng>[,<bearing>[,<pitch>]][&p=globe][&b=dark]&l=<layers>`.
  - Camera follows the zoom/lat/lng order used by OSM and MapLibre hashes. Trailing zero bearing and pitch are dropped.
  - Layers are comma separated in draw order: `!` prefix means hidden, `:<0-100>` suffix is opacity percent, omitted when 100. `l=` (empty) means no layers.
  - `p` and `b` are omitted at their defaults. `c` and `l` are always written, because their defaults depend on region config, and a link must not move when the region changes.
- **Determinism:** fixed key order, fixed precision (lng/lat 5 dp, zoom 2 dp, angles 1 dp, opacity 2 dp), defaults omitted, `-0` normalised to `0`. Property tests prove `decode(encode(s)) = canonical(s)` and that encoding is stable.
- **Fail safe:** decoding never throws. Every field falls back on its own and reports a typed issue (`UrlIssue`), so one bad field does not discard the rest.
- **Consequences:** the format is hand-serialised rather than `URLSearchParams.toString()`, which would percent-encode `,` and `:` and hurt readability.

## D-004 URL versions and migrations (2026-12-26)

- **Decision:** `v` is required on write. A missing `v` reads as current. A higher `v` than the client knows returns the default state with a `future-version` issue, because guessing at an unknown format is worse than a clean fallback. When v2 exists, a pure `migrateV1ToV2(params)` runs before decoding, and every later version adds one step, so old links keep working forever.
- **Consequences:** no migration code exists until there is a second version to migrate to.

## D-005 Coordinate conventions (2026-12-26)

- **Decision:**
  - `[lng, lat]` order in all code, GeoJSON and storage. The URL camera alone uses zoom/lat/lng (D-003).
  - Storage in EPSG:4326 (`geometry(..., 4326)`). Rendering in Web Mercator, or MapLibre's globe.
  - Longitude wraps to [-180, 180). Latitude clamps to ±85.05112 in the URL (Web Mercator's limit, rounded down to 5 dp).
  - URL precision 5 dp, about 1.1 m at the equator.
- **Consequences:** an out-of-range latitude in a URL is clamped with an `out-of-range` notice. A longitude past the antimeridian is wrapped silently, because MapLibre can report it after panning across.

## D-006 Basemaps are vector, never called satellite (2026-12-26)

- **Decision:** Phase 1 basemaps are Protomaps vector styles named `light` and `dark`. Imagery needs its own source and a licence check first; Sentinel-2 cloudless is CC BY-NC-SA, so non-commercial only.

## D-007 Snapshot links (2026-12-26)

- **Decision:**
  - Ids are 128 random bits from `crypto.getRandomValues`, base64url-encoded (22 chars).
  - Create and read only, no update. Only the canonical state is stored, keyed by its SHA-256 for idempotent creation.
  - Body size capped before parsing, then Zod-validated.
  - Rate-limited per client by an IP hash with a daily salt. Raw IPs are never stored.
  - Expiry is 30 days, enforced on read (410). Pinning needs an admin token in Phase 1, and the owner once accounts exist.
  - Reads send `Cache-Control: immutable` and `X-Robots-Tag: noindex`. Logs carry the id and the size, never the state.
- **Consequences:** the full URL stays the primary share format. A snapshot is offered when the URL passes the configured byte threshold.

## D-008 Property tests await `fc.assert` (2026-12-26)

- **Context:** in fast-check 5, `fc.assert` returns `Promise<void>`. Unawaited, a failing property surfaced as an unhandled rejection while Vitest reported the test as passed. A mutation test caught this.
- **Decision:** every property test is `async` and awaits `fc.assert`. Biome's `nursery/noFloatingPromises` is enabled as an error to enforce it.

## D-009 deck.gl 9.4.x, not 10.0 (2026-12-26)

- **Context:** deck.gl 10.0.0 was published on 2026-12-25, one day before this decision. 9.4.3 (2026-12-22) declares `maplibre-gl ^4.5.1 || ^5 || ^6`.
- **Decision:** pin deck.gl 9.4.3. Revisit 10.x after its first patch releases, with the globe spike re-run as the acceptance test.

## D-010 MapLibre 6 worker URL (2026-12-26)

- **Context:** MapLibre 6 ships its worker as a sibling file, `dist/maplibre-gl-worker.mjs`. Vite's dependency pre-bundling moves the library into `.vite/deps` without that file, so the worker 404s and the map never reaches `load`. It fails silently in the UI and shows only as "Worker failed to load" in the console.
- **Decision:** import the worker with `?url` and call `setWorkerUrl()` before the first map is created. The worker file is self-contained (no imports), so a URL is enough in both dev and build.

## D-011 Globe spike result (2026-12-26)

- **Tested:** MapLibre 6.23.1 globe with deck.gl 9.4.3 `MapLibreOverlay` (non-interleaved), an H3HexagonLayer and a ScatterplotLayer, on an Intel HD 520.
- **Result:** both layers project correctly onto the globe and render without errors. Pan holds about 59 FPS at r4. TextLayer and IconLayer were not tested, since Phase 1 does not use them.
- **Gap:** the regional basemap extract only holds tiles around Ethiopia's bounding box, so the rest of the globe is grey. Worldwide coverage needs a low-zoom planet basemap (z0-6) beside the regional high-zoom extract.
- **Decision:** globe is kept for Phase 1, with interleaving off.

## D-012 Real GPU in headless tests (2026-12-26)

- **Context:** headless Chromium renders with SwiftShader. One map drag took 6 to 11 s, which timed out browser tests and made frame rates meaningless.
- **Decision:** locally, Playwright and the benchmark harness launch Chromium with `--use-angle=gl --ignore-gpu-blocklist`, which reaches the real GPU. CI keeps SwiftShader: functional tests stay valid there, while frame-rate budgets are measured locally only.

## D-013 Raw browser URL for canonicalisation (2026-12-26)

- **Context:** TanStack Router's `location.searchStr` is produced by our own `stringifySearch`, so it always looks canonical. It also hid malformed-URL issues from the notice.
- **Decision:** issues are decoded from `window.location.search` once at mount. When the raw URL differs from the canonical encoding, it is rewritten with `router.history.replace`, because the router skips a navigation whose search object is deep-equal to the current one.

## D-014 Population pyramid as static H3 binaries (2026-12-26)

- **Decision:** the population layer is served as static files, not tiles. Resolutions 4-6 are single files (9 KB to 279 KB). Resolutions 7-8 are partitioned by res-3 parent, 126 files each, the largest 181 KB. The client picks a resolution from the zoom, fetches only the partitions around the viewport (capped at 24), and cancels outdated requests through TanStack Query's abort signal.
- **Why:** the Kontur release already carries H3 ids, so no geometry needs serving, and immutable files cache forever on any CDN. PostGIS and Martin are kept for data that needs queries.

## D-015 Snapshot API storage (2026-12-26)

- **Decision:**
  - `snapshots` table: random text id, unique SHA-256 of the canonical URL encoding, canonical state as `jsonb`, size, `expires_at` (null when pinned).
  - Creation is one atomic upsert on the hash. A repeat share extends the expiry and keeps the same id (`201` when new, `200` when existing). Pinned rows are never touched by an upsert.
  - Rate limits live in Postgres in hourly windows (`rate_limits`), keyed by HMAC(secret, day + client IP), until Valkey's adoption condition is met.
  - Expired rows answer 410 for a 7-day grace, then an hourly job purges them.
- **Rollback:** migration `0000_init` only creates tables. Its rollback is `DROP TABLE snapshots, rate_limits;`, which loses only share links.

## D-016 Worldwide by construction (2026-12-26)

- **Context:** Meridian must serve worldwide coverage, even while the first datasets cover only Ethiopia.
- **Decision:**
  - Regions are a registry (`REGIONS`, `DEFAULT_REGION_ID`). Datasets are looked up by id, never by array position.
  - The basemap is a stack: a global z0-6 extract (45 MB) is always present, and every regional extract (Ethiopia z14, 328 MB) draws on top of it. Adding a region means adding a registry entry and a file, with no code change.
  - World labels are hidden inside regional coverage with a `within` filter, so places are never labelled twice. Protomaps mixes legacy and expression filters, so legacy ones are converted with the style-spec's `convertFilter` first.
  - The population pipeline validates cells against the dataset's own coverage, not a global constant.
- **Consequences:** `@maplibre/maplibre-gl-style-spec` 27.7.0 becomes a direct dependency, at the version MapLibre already installs.

## D-017 CI scope (2026-12-26)

- **Decision:** GitHub Actions runs `bun run check` on every pull request and on `main`: Biome, every type check, unit tests, and the PostGIS integration tests through Testcontainers. Actions are pinned to commit SHAs.
- **Not in CI yet:** the browser suite and the benchmarks. They need the basemap and population builds, which come from Protomaps daily builds that expire after a week. They join CI once pinned extracts are mirrored to durable object storage. Frame-rate budgets stay local-only regardless (D-012).

## D-018 GPU context loss recovery (2026-12-26)

- **Found by test:** after a simulated context loss (`WEBGL_lose_context`), the map stayed blank grey while its status read "ready". MapLibre restored its own context with an empty canvas, and deck.gl's canvas could not be restored, because nothing called `preventDefault()` on its `webglcontextlost` event.
- **Decision:**
  - One capture-phase listener on the map container catches context loss from every canvas and calls `preventDefault()`.
  - The map and overlay are then rebuilt from the current URL state, with exponential backoff (1 s, 2 s, 4 s, up to 5 attempts) in case the GPU is not back yet.
  - deck.gl layer instances are re-created for each engine, because they hold GPU objects from the context that was lost.
- **Guard:** `apps/web/e2e/resilience.spec.ts` loses every context, restores it, and requires the rebuilt view to match the original within a mean colour difference of 3. It failed at 51 before this change.

## D-019 Adaptive quality without accuracy loss (2026-12-26)

- **Decision:**
  - Frame rate is sampled during each map movement. When the median of the last three movements falls under 40 FPS, the canvas pixel ratio steps down one tier (native, then 1.5, then 1), for MapLibre and deck.gl together. It steps back up above 55 FPS.
  - Only sharpness changes. Geometry, data resolution and precision never do.
  - The H3 layer is set to `highPrecision: true`, so every cell is drawn as its exact polygon. The default `auto` mode uses an instanced approximation, which trades accuracy for speed.
- **Consequences:** on a 1x display, like this laptop's, adaptive quality has no lower tier to drop to, so its effect shows on high-DPI screens. The cost of `highPrecision` appears in the benchmarks.

## D-020 Basemap fonts and sprites must be self-hosted (2026-12-26, open)

- **Context:** basemap glyphs and sprites load from `protomaps.github.io`. A browser test failed with `net::ERR_NETWORK_CHANGED` while those requests were in flight, and in production, labels would vanish whenever that host is slow or down.
- **Decision:** mirror the glyph ranges and sprites the styles actually use (Noto Sans Regular, Medium and Italic, plus the light and dark sprites) into `data/build/basemap-assets`, pinned by checksum like every other dataset, and serve them same-origin. Measure the download size first.

## D-021 Deterministic browser fixtures in CI (2026-12-26)

- **Decision:** `fixtures/data` holds a 7 MB slice of every dataset, with the registry's own file names, so the app loads it unchanged. CI builds the app with `MERIDIAN_DATA_DIR=../../fixtures/data` and runs the whole browser suite on SwiftShader. The fixture builder records exactly which glyph ranges the suite needs.
- **Found while building it:** `polygonToCells` only returns cells whose centre lies inside the box. A zoomed-in viewport is much smaller than a res-3 partition, so the population layer loaded nothing at high zoom. `partitionsForBBox` in contracts now adds the cells under the corners and the centre. Its test fails against the old logic.

D-020 (self-hosted fonts and sprites) is resolved: they are a pinned, checksummed dataset (`protomaps-basemap-assets`, commit 028c18f, 6.4 MB) served same-origin.

## D-022 Durable dataset storage (2026-12-26, proposed)

- **Problem:** Protomaps daily builds are deleted after a week, so a pinned basemap cannot be fetched again, and production needs the large files (328 MB and up) served with HTTP range requests.
- **Proposal:** an S3-compatible bucket (Cloudflare R2: no egress fees, range requests supported) holding immutable objects at `datasets/<id>/<version>/<file>`, served behind a CDN. The registry gains a `mirror` URL per dataset, and `pipeline fetch` downloads by registry entry and verifies the SHA-256. Objects are never overwritten: a new version is a new path.
- **Needs the owner:** which account hosts the bucket, and the public hostname.
