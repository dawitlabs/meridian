# Technology registry

Every technology in the master architecture, what it is for, and the measured condition that brings it in. **Adopted** means it is in the repository. **Phase 1** means it is planned for Phase 1. **Deferred** means it waits for its condition. A deferred technology is adopted only by a decision record that cites the measurement.

## Client

| Technology                    | Responsibility                | Adoption condition                                                 | Status    |
| ----------------------------- | ----------------------------- | ------------------------------------------------------------------ | --------- |
| TypeScript                    | Language                      | Always                                                             | Adopted   |
| React                         | UI                            | Always                                                             | Adopted   |
| Vite                          | Dev server and build          | Always                                                             | Adopted   |
| TanStack Router               | Routing and URL state         | Always                                                             | Adopted   |
| TanStack Query                | Server state, cancellation    | Always                                                             | Adopted   |
| Zod                           | Boundary validation           | Always                                                             | Adopted   |
| Tailwind CSS v4               | Styling                       | Always                                                             | Adopted   |
| Radix UI                      | Accessible primitives         | Chosen with the visual direction                                   | Phase 1   |
| MapLibre GL JS                | Map engine, globe             | Always                                                             | Adopted   |
| deck.gl (`@deck.gl/maplibre`) | GPU data layers               | Always                                                             | Adopted   |
| Turf.js                       | Client measurements           | Measure tools                                                      | Phase 1   |
| Web Workers                   | Off-main-thread work          | Any task over 16 ms on the main thread                             | Phase 1   |
| Comlink                       | Worker RPC                    | More than 3 worker message types                                   | Deferred  |
| RBush                         | Client spatial index          | Hit-testing over 10k client-side features                          | Deferred  |
| Zustand                       | Ephemeral UI state            | State that is neither URL nor server state and spans 3+ components | Deferred  |
| TanStack Table / Virtual      | Large attribute tables        | A table view over 1k rows                                          | Deferred  |
| Apache ECharts / D3           | Charts                        | The first analytics panel                                          | Deferred  |
| Yjs                           | Real-time collaboration       | Shared workspaces ship                                             | Deferred  |
| CesiumJS                      | Photorealistic 3D, terrain    | MapLibre globe + terrain fails a Phase 5 requirement               | Deferred  |
| Three.js                      | Custom 3D, digital twins      | A 3D model view MapLibre cannot express                            | Deferred  |
| luma.gl / regl                | Custom GPU passes             | A visual deck.gl layers cannot produce                             | Deferred  |
| loaders.gl                    | Binary formats in the browser | Client-side GeoParquet, FlatGeobuf or 3D Tiles                     | Deferred  |
| Potree                        | Point clouds                  | LiDAR data ingested                                                | Deferred  |
| OpenLayers                    | OGC client protocols          | A user needs WMS/WFS beyond raster tiles                           | Deferred  |
| Kepler.gl                     | Reference for exploration UX  | Reference only                                                     | Reference |

## Data and computation

| Technology                                                            | Responsibility             | Adoption condition                                                   | Status                  |
| --------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------- | ----------------------- |
| PostgreSQL + PostGIS                                                  | Primary spatial store      | Always                                                               | Adopted                 |
| Drizzle ORM                                                           | Application queries        | Always; spatial SQL stays raw and parameterised                      | Adopted                 |
| H3                                                                    | Hexagonal index            | Population layer                                                     | Adopted                 |
| DuckDB Spatial                                                        | Analytical SQL over files  | Ingestion of GeoParquet or files over 1 GB                           | Deferred                |
| GDAL / OGR                                                            | Format conversion, rasters | First dataset ingest                                                 | Phase 1 (install gated) |
| GEOS / PROJ                                                           | Geometry, reprojection     | Via PostGIS and GDAL                                                 | Indirect                |
| Python, Shapely, GeoPandas, Rasterio, Xarray, Rioxarray, NumPy, SciPy | Scientific processing      | The first raster or Earth observation analysis                       | Deferred                |
| Dask, Zarr                                                            | Parallel, chunked arrays   | Arrays larger than RAM                                               | Deferred                |
| Polars, Apache Arrow                                                  | Columnar processing        | Tabular joins over 10M rows                                          | Deferred                |
| Apache Sedona                                                         | Distributed spatial joins  | A join PostGIS + DuckDB cannot finish on one node in 1 hour          | Deferred                |
| ClickHouse                                                            | Event analytics            | Over 100M telemetry events                                           | Deferred                |
| S2 Geometry                                                           | Spherical index            | A need H3 cannot serve                                               | Deferred                |
| OpenSearch                                                            | Text and catalog search    | Over 10k catalog entries or full-text needs Postgres FTS cannot meet | Deferred                |

## Tiles and Earth observation

| Technology                         | Responsibility                 | Adoption condition                           | Status                |
| ---------------------------------- | ------------------------------ | -------------------------------------------- | --------------------- |
| PMTiles                            | Tile archives                  | Basemap                                      | Adopted               |
| Protomaps basemaps                 | Vector basemap and styles      | Basemap                                      | Adopted               |
| Martin                             | Tiles from PostGIS and PMTiles | First PostGIS-backed layer                   | Phase 1 (start gated) |
| Planetiler                         | Generate tilesets              | A region the Protomaps build does not serve  | Deferred              |
| Tippecanoe                         | Custom dataset tiles           | A static dataset over 50 MB of GeoJSON       | Deferred              |
| TiTiler                            | Dynamic raster tiles           | First imagery or COG layer                   | Deferred              |
| MapProxy, GeoServer                | Caching proxy, OGC services    | A partner needs WMS/WFS endpoints            | Deferred              |
| STAC, PySTAC, pgSTAC, stac-fastapi | Imagery catalog                | First imagery collection                     | Deferred              |
| openEO                             | Standard EO processing         | EO processing offered to users               | Deferred              |
| OpenCV, PyTorch, TorchGeo          | Change detection, ML           | An ML feature with a labelled evaluation set | Deferred              |
| PDAL                               | LiDAR processing               | LiDAR data ingested                          | Deferred              |

## Mobility

| Technology                | Responsibility                 | Adoption condition                                | Status   |
| ------------------------- | ------------------------------ | ------------------------------------------------- | -------- |
| Valhalla                  | Routing, isochrones, matrices  | Phase 2 routing                                   | Deferred |
| OSRM, GraphHopper         | Alternative routers            | Valhalla fails a measured latency or profile need | Deferred |
| OpenTripPlanner, GTFS     | Transit routing                | A GTFS feed for the region                        | Deferred |
| SUMO                      | Traffic simulation             | A simulation feature                              | Deferred |
| OSMnx, NetworkX, OR-Tools | Network analysis, optimisation | A logistics or network-analysis feature           | Deferred |
| Nominatim, Pelias         | Geocoding                      | Search by place name                              | Deferred |

## Backend and platform

| Technology            | Responsibility             | Adoption condition                                                                      | Status   |
| --------------------- | -------------------------- | --------------------------------------------------------------------------------------- | -------- |
| Bun                   | Runtime, package manager   | Always                                                                                  | Adopted  |
| Hono                  | HTTP API                   | Always                                                                                  | Adopted  |
| OpenAPI               | External API contract      | Generated from Zod when the API is public                                               | Phase 1  |
| Python + FastAPI      | Scientific API             | The first Python processing endpoint                                                    | Deferred |
| Rust                  | Hot paths                  | A profile shows a TS hot path over 30% of request time                                  | Deferred |
| ConnectRPC / gRPC     | Internal RPC               | A second service exists                                                                 | Deferred |
| NATS JetStream        | Messaging                  | Two services must exchange events                                                       | Deferred |
| Apache Kafka          | High-volume streams        | Over 10k events/s sustained                                                             | Deferred |
| Temporal              | Durable workflows          | An ingest job longer than 10 min that must resume                                       | Deferred |
| Valkey                | Cache, coordination        | p95 cached API latency over 100 ms with HTTP caching in place, or a second API instance | Deferred |
| Better Auth           | Accounts                   | Pinning by owners, private workspaces                                                   | Deferred |
| OpenFGA               | Fine-grained authorisation | Shared workspaces with roles                                                            | Deferred |
| Open Policy Agent     | Infrastructure policy      | More than one deploy environment with policy needs                                      | Deferred |
| S3-compatible storage | Datasets, tile archives    | Tile archives over 1 GB or a CDN in front                                               | Deferred |

## Formats

GeoJSON, MVT and PMTiles are adopted with Phase 1. GeoParquet, FlatGeobuf, GeoPackage, Shapefile, KML/KMZ, GPX, GeoTIFF/COG, Zarr, LAS/LAZ, 3D Tiles, glTF, STAC, WMS/WFS/WMTS, OGC API and GTFS arrive with the subsystem that first reads them. GeoPackage is first, because the Kontur population release ships as `.gpkg`.

## Operations and quality

| Technology                                                    | Responsibility                  | Adoption condition                                                            | Status                                           |
| ------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------ |
| Biome                                                         | Lint and format                 | Always                                                                        | Adopted                                          |
| Vitest, fast-check                                            | Unit and property tests         | Always                                                                        | Adopted                                          |
| Playwright, axe-core                                          | Browser and accessibility tests | First screen                                                                  | Adopted (Playwright); axe with the first real UI |
| Testcontainers                                                | PostGIS integration tests       | First query                                                                   | Adopted                                          |
| GitHub Actions                                                | CI                              | Repository published                                                          | Phase 1 (repo gated)                             |
| Docker, Docker Compose, Caddy                                 | Run and serve                   | Local PostGIS, then deploy                                                    | Phase 1                                          |
| Sentry (or GlitchTip)                                         | Error tracking                  | First deploy                                                                  | Phase 1                                          |
| k6                                                            | Load tests                      | Before the first public launch                                                | Deferred                                         |
| Lighthouse, Spector.js                                        | Web perf, WebGL debugging       | Budget work                                                                   | Phase 1 (as tools)                               |
| Toxiproxy                                                     | Network fault injection         | Degraded-network tests need more than Playwright throttling                   | Deferred                                         |
| pytest, Hypothesis                                            | Python tests                    | Python enters                                                                 | Deferred                                         |
| OpenTelemetry, Prometheus, Grafana, Loki, Tempo, Alertmanager | Observability stack             | A second service, or an SLO to report                                         | Deferred                                         |
| pgBackRest                                                    | Postgres backups                | Production holds data that cannot be regenerated (snapshots pinned by owners) | Deferred                                         |
| Trivy, Cosign                                                 | Image scanning, signing         | Images published to a registry                                                | Deferred                                         |
| Kubernetes / K3s, Helm, Argo CD                               | Orchestration, GitOps           | More than one node                                                            | Deferred                                         |
| OpenTofu, Ansible                                             | Infrastructure as code          | More than one server                                                          | Deferred                                         |
