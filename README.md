# Meridian

An open-source geospatial intelligence platform: explore, measure and share maps whose entire state lives in the URL. Meridian is a codename.

## Status

Phase 1 is in progress: the core map engine, layers, camera and shareable URLs, with Ethiopia as the first region.

## Layout

- `packages/contracts`: URL state codec, Zod schemas, layer and dataset registries.
- `docs/decisions.md`: architecture decision records.
- `docs/technology-registry.md`: every technology in the master architecture, with its adoption condition.
- `docs/datasets.md`: dataset provenance and the ingest checklist.

## Develop

```sh
bun install
bun run check   # Biome, TypeScript, Vitest
```

## Licence

Apache-2.0. Map data © OpenStreetMap contributors. Other dataset licences are listed in `docs/datasets.md`.
