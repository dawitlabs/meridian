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
