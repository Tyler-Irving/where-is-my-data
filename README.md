# Where Is My Data?

Interactive map of cloud and colocation datacenters. Browse 181 facilities across AWS, Google Cloud, Azure, Equinix, Meta, Apple, Cloudflare, and 35+ other providers — with latency estimation and cost comparison built in.

**Live:** [datacenter-globe.vercel.app](https://datacenter-globe.vercel.app)

<!-- SCREENSHOTS: add captures to docs/ (see docs/README.md for the shot list),
     then uncomment this block.

## Screenshots

| Map & filters | Compare & latency |
| --- | --- |
| ![Datacenter map](docs/screenshot-map.png) | ![Comparison & latency](docs/screenshot-compare.png) |

![Demo](docs/demo.gif)

-->

---

## What it does

**Map & Search**
- 181 datacenters across 40+ cloud, colocation, and edge providers
- Real-time search by name, provider, city, or state
- Filter by provider type, capacity (MW), PUE, and renewable energy status
- Shareable URLs — any filtered view is bookmarkable and linkable

**Compare & Analyze**
- Side-by-side comparison of up to 3 datacenters
- Latency calculator between any two selected facilities (Haversine + routing overhead model)
- Cost estimator across 33 AWS, GCP, and Azure regions (compute, storage, transfer, database)
- Export filtered results as CSV or JSON

---

## Tech stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript** (strict)
- **Postgres + PostGIS** data tier (Supabase) with **Drizzle ORM** + SQL migrations
- **Mapbox GL JS 3** + **react-map-gl 8** for map rendering
- **Zustand 5** for state management (6 stores)
- **Tailwind CSS 4**
- **Vitest 3** for unit + DB-integration tests
- Deployed on **Vercel** (auto-deploy from `master`)

---

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>Next.js 16 · React 19 · Zustand"] -->|"filters · bbox · near/radius"| API["GET /api/datacenters<br/>Zod-validated boundary"]
    API -->|valid| Q["buildWhere → Drizzle SQL<br/>ST_DWithin · &amp;&amp; bbox envelope"]
    API -->|invalid input| E["400 Bad Request"]
    Q --> PG[("Postgres + PostGIS<br/>geom geography(Point,4326) · GiST")]
    PG -->|rows| API
    Q -. "DB error / not configured" .-> FB["Static JSON fallback<br/>lib/data/*.json"]
    FB -.-> API
    API -->|"legacy-shape JSON"| U
```

Requests are validated at the boundary (bad input → `400`), while infrastructure
failures degrade **transparently to bundled JSON** — so the deployed app never
hard-fails. Spatial filters run as parameterized PostGIS queries against a
GiST-indexed generated geography column (see the schema below).

---

## Setup

**Requirements:** Node.js 18+, a [Mapbox token](https://account.mapbox.com/access-tokens/) (free tier), and optionally a [PeeringDB API key](https://www.peeringdb.com/apidocs/) for data sync.

```bash
git clone https://github.com/Tyler-Irving/where-is-my-data.git
cd where-is-my-data
npm install
```

Create `.env.local`:
```
NEXT_PUBLIC_MAPBOX_TOKEN=your_mapbox_token
PEERING_DB_KEY=your_peeringdb_key   # optional, for data sync only
```

```bash
npm run dev     # http://localhost:3000
```

---

## Development commands

```bash
npm run dev          # Start dev server
npm run build        # Production build
npm run test         # Run Vitest tests
npm run test:watch   # Watch mode
npm run lint         # ESLint
npm run typecheck    # TypeScript check
```

---

## Data tier (Postgres + PostGIS)

The datacenter, provider, and pricing data is served from **Postgres** (Supabase in
production, local Docker in dev) through **Drizzle ORM**. The `lib/data/*.json` files
are the source of truth the ETL writes; `db/loadFromJson.ts` upserts them into the
database, which is the queryable serving layer. If no database is configured (or a
query fails) the API routes transparently fall back to the bundled JSON, so the app
always runs.

**Schema** (`db/schema.ts`)

```
providers                 datacenters                         pricing
──────────                ──────────────────────────          ──────────────────────────
id (PK)                   id (PK)                             datacenter_id (PK)·──┐
name                      provider ──────────────────┐        provider              │ logical
full_name                 provider_type              │ name   region                │ ref to
type                      lat, lng                   └─(by name)                     │ datacenters.id
color, text_color         geom geography(Point,4326)  ◀ GiST  compute/storage/       │ (not FK-
website, logo_url         capacity_mw, pue, renewable        dataTransfer/database   │  enforced)
                          country, region, certs[]            total_baseline_monthly │
                          peering_db_id, net/ix/carrier       notes      ◀───────────┘
                          metadata_extra (jsonb)
```

`geom` is a **stored generated column** derived from `lng`/`lat`, indexed with GiST —
so the loader only writes coordinates and the spatial point is maintained automatically.

**Query API** — `GET /api/datacenters` supports attribute filters, pagination, and
PostGIS spatial queries (with no params it returns the full set in the legacy shape):

```bash
# attribute filters (comma-separated lists)
curl '/api/datacenters?country=DE'
curl '/api/datacenters?provider=AWS,GCP&type=hyperscale-cloud'
curl '/api/datacenters?renewable=true&minPue=1.0&maxPue=1.2'

# pagination (response includes `total` for the full filtered count)
curl '/api/datacenters?limit=25&offset=50'

# spatial: everything within 50 km of Ashburn, VA  (ST_DWithin, radius in km)
curl '/api/datacenters?near=39.0438,-77.4874&radius=50'

# spatial: map-viewport bounding box  (west,south,east,north — the && operator)
curl '/api/datacenters?bbox=5.0,46.5,16.0,56.0'
```

Query params are validated with **Zod** at the route boundary (invalid input → `400`).

**Local development**

```bash
docker compose up -d                       # Postgres + PostGIS on :5432
# DATABASE_URL / DIRECT_URL → see .env.example
npm run db:migrate                         # apply schema + PostGIS migrations
npm run db:seed                            # load lib/data/*.json into Postgres
npm run db:studio                          # browse the data (Drizzle Studio)

DATABASE_URL=... npm test                  # also runs the DB-integration tests
```

CI provisions a real Postgres + PostGIS service container and runs the migrate → seed
→ integration-test flow on every PR (see `.github/workflows/ci.yml`).

---

## Data sync (ETL)

Two scripts maintain `lib/data/datacenters.json`, the source of truth the DB seeds from.
After either sync, run `npm run db:seed` to push the changes into Postgres.

**PeeringDB enrichment** — `scripts/sync-peeringdb.mjs` (alias: `npm run sync`) enriches
colocation and tech-giant facilities with PeeringDB metadata (network count, IX count,
carrier count, address) via fuzzy name/city entity resolution, and can discover new
notable facilities not already in the dataset.

```bash
npm run sync                                 # Sync US facilities (default)
node scripts/sync-peeringdb.mjs --country DE # Sync a specific country
```

Requires `PEERING_DB_KEY` in `.env.local`.

**Cloud region coordinates** — `scripts/sync-providers.mjs` refreshes AWS/GCP/Azure region
lat/lng (AWS & Azure from maintained coordinate maps; GCP fetched live from Google's
public `locations.json`), updating existing entries and adding any missing regions.

```bash
node scripts/sync-providers.mjs                       # all three providers
node scripts/sync-providers.mjs --providers gcp,azure # a subset
```

---

## Project structure

```
app/
  page.tsx                    # Root page
  api/datacenters/route.ts    # GET /api/datacenters (Postgres-backed, spatial)
  api/pricing/route.ts        # GET /api/pricing (Postgres-backed)
db/
  schema.ts                   # Drizzle schema (providers, datacenters, pricing)
  index.ts                    # Drizzle client (postgres.js)
  loadFromJson.ts             # JSON -> Postgres seed/ETL loader
  migrations/                 # SQL migrations incl. 0001_postgis (geom + GiST)
components/
  map/        MapContainer, DatacenterMarkers, DatacenterTooltip, FilterBar, SearchBar,
              MapControls, CountrySwitcher, ExportButton, ShareButton
  latency/    LatencyCalculator, LatencyBadge, LatencyLines, LatencyFooter
  pricing/    CostCalculator, PricingBadge
  comparison/ ComparisonFooter, DatacenterThumbnail
  modals/     ComparisonModal, AboutModal, KeyboardShortcutsModal
lib/
  data/       datacenters.json, providers.json, pricing.json (seed + fallback)
  api/        datacenterQuery.ts (Zod parsing + Drizzle/PostGIS where-builder)
  utils/      latency.ts, pricing.ts, filterDatacenters.ts, providerColors.ts
store/        datacenterStore, filterStore, mapStore, comparisonStore,
              latencyStore, pricingStore   (6 stores)
hooks/        useUrlSync, useDatacenterData, useLatencyRoutes, useSelectCountry
types/        datacenter.ts, latency.ts, pricing.ts
scripts/      sync-peeringdb.mjs, sync-providers.mjs
```

---

## Data sources

- **AWS, GCP, Azure**: Official region and availability zone documentation
- **Meta, Apple, xAI, Cloudflare**: Public announcements and infrastructure pages
- **Equinix, Digital Realty, CyrusOne, and other colos**: Facility directories
- **PeeringDB**: Colocation facility data

Data is a mix of `source: official`, `community`, and `estimated` — each datacenter entry is tagged accordingly.

---

## Roadmap

**In progress**
- International expansion — Germany (Frankfurt, Berlin, Munich) as first non-US region
- 3D globe view to support multi-country navigation

**Planned**
- Live pricing API (replace static estimates)
- Historical timeline — datacenter growth by year
- Compliance indicators — GDPR, HIPAA, SOC 2, ISO 27001 per region
- Public REST API for the datacenter dataset
- Live status / outage feed integration

---

## Contributing

Pull requests are welcome. For data corrections, open an issue with the datacenter name, what's wrong, and a source link (official documentation preferred).

---

## License

MIT — see [LICENSE](LICENSE).

Built by [Tyler Irving](https://tyler-irving.github.io) · Map tiles by [Mapbox](https://www.mapbox.com/)

<!-- Topics: datacenter map, cloud infrastructure, aws regions, gcp regions, azure regions, equinix, network peering, peeringdb, mapbox, nextjs, colocation, latency calculator, datacenter comparison -->
