# Datasets

The source of truth is `packages/contracts/src/datasets.ts`. Every dataset records its source, licence, attribution, coverage, version, last-updated date and staleness budget, and the map's attribution control renders from it. A test fails if a layer points at an unregistered dataset.

## Adding a dataset

1. Read the licence on the publisher's page and record its name and URL. No licence, no ingest.
2. Pin the version (publisher release id or date) and, once downloaded, the SHA-256 of the file.
3. Validate geometry on ingest (`ST_IsValid`; repair with `ST_MakeValid` and log every repaired row).
4. Set `staleAfterDays` from the publisher's release cadence.

## Registered

| Id                     | Licence       | Version   | Coverage | Size                   |
| ---------------------- | ------------- | --------- | -------- | ---------------------- |
| `kontur-population-et` | CC BY 4.0     | 20261201  | Ethiopia | 34 MB compressed       |
| `usgs-earthquakes`     | Public domain | live feed | global   | under 1 MB per request |

The Protomaps basemap extract is added when it is downloaded. Its size is measured first with `pmtiles extract --dry-run`.
