# Datasets

The source of truth is `packages/contracts/src/datasets.ts`. Every dataset records its source, licence, attribution, coverage, version, last-updated date and staleness budget, and the map's attribution control renders from it. A test fails if a layer points at an unregistered dataset.

## Adding a dataset

1. Read the licence on the publisher's page and record its name and URL. No licence, no ingest.
2. Pin the version (publisher release id or date) and, once downloaded, the SHA-256 of the file.
3. Validate geometry on ingest (`ST_IsValid`; repair with `ST_MakeValid` and log every repaired row).
4. Set `staleAfterDays` from the publisher's release cadence.

## Registered

| Id                        | Licence       | Version      | Coverage | Size                   |
| ------------------------- | ------------- | ------------ | -------- | ---------------------- |
| `protomaps-basemap-world` | ODbL 1.0      | 20261226-z6  | global   | 45 MB                  |
| `protomaps-basemap-et`    | ODbL 1.0      | 20261226-z14 | Ethiopia | 328 MB                 |
| `kontur-population-et`    | CC BY 4.0     | 20261201     | Ethiopia | 34 MB compressed       |
| `usgs-earthquakes`        | Public domain | live feed    | global   | under 1 MB per request |

Basemap sizes were measured first with `pmtiles extract --dry-run`. Protomaps daily builds are only retained for a week, so pinned extracts must be mirrored to durable storage before CI can fetch them.
