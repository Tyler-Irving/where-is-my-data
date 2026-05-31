/**
 * Seed / ETL loader: lib/data/*.json  ->  Postgres.
 *
 *   npm run db:seed          # uses DIRECT_URL (or DATABASE_URL)
 *
 * Idempotent — every row is upserted (ON CONFLICT DO UPDATE), so this doubles as
 * the ETL's database write target: `scripts/sync-peeringdb.mjs` does the
 * entity-resolution into datacenters.json, then this pushes the result into the
 * serving DB. Re-running is safe and refreshes existing rows.
 *
 * Uses DIRECT_URL (un-pooled) because a transaction pooler is a poor fit for the
 * single big upsert batches here.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { getTableColumns, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import { datacenters, providers, pricing } from './schema';

const ROOT = resolve(__dirname, '..');
const readJson = (rel: string) =>
  JSON.parse(readFileSync(resolve(ROOT, rel), 'utf-8'));

/** Build an ON CONFLICT DO UPDATE `set` that copies every column from `excluded`
 *  except the listed keys (e.g. the conflict target + immutable created_at). */
function updateAllExcept<T extends PgTable>(table: T, except: string[]) {
  const cols = getTableColumns(table);
  const set: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(cols)) {
    if (except.includes(key)) continue;
    set[key] = sql.raw(`excluded."${col.name}"`);
  }
  return set;
}

// Loose shapes for the untyped source JSON. The index signature lets us iterate
// unknown metadata keys while still getting typed access to the known ones.
interface RawMeta {
  url?: string;
  peeringDbId?: number;
  netCount?: number;
  ixCount?: number;
  carrierCount?: number;
  address1?: string;
  address2?: string;
  zipcode?: string;
  clli?: string;
  statusDashboard?: string;
  [key: string]: unknown;
}

interface RawDatacenter {
  id: string;
  name?: string;
  displayName?: string;
  provider: string;
  providerType?: string;
  lat: number;
  lng: number;
  city?: string;
  state?: string;
  country?: string;
  region?: string;
  opened?: number;
  capacityMW?: number;
  pue?: number;
  renewable?: boolean;
  availabilityZones?: number;
  certifications?: string[];
  verified?: boolean;
  source?: string;
  powerStatus?: string;
  waterStatus?: string;
  lastUpdated?: string;
  metadata?: RawMeta;
}

interface RawPricing {
  datacenterId: string;
  provider?: string;
  region?: string;
  displayName?: string;
  country?: string;
  totalBaselineMonthly?: number;
  notes?: string;
  pricing?: {
    compute?: { pricePerHour?: number; pricePerMonth?: number };
    storage?: { pricePerGbMonth?: number; baseline1TbMonth?: number };
    dataTransfer?: { egressPricePerGb?: number; baseline10TbMonth?: number };
    database?: { pricePerHour?: number; pricePerMonth?: number };
  };
}

// Metadata sub-keys that get their own columns; everything else falls through to
// the metadata_extra jsonb blob (localZone, notes, sqft, statusPage, type, ...).
const META_COLUMN_KEYS = new Set([
  'url',
  'peeringDbId',
  'netCount',
  'ixCount',
  'carrierCount',
  'address1',
  'address2',
  'zipcode',
  'clli',
  'statusDashboard',
]);

function toDatacenterRow(dc: RawDatacenter) {
  const meta: RawMeta = dc.metadata ?? {};
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!META_COLUMN_KEYS.has(k)) extra[k] = v;
  }

  return {
    id: dc.id,
    name: dc.name ?? null,
    displayName: dc.displayName ?? null,
    provider: dc.provider,
    providerType: dc.providerType ?? null,
    lat: dc.lat,
    lng: dc.lng,
    city: dc.city ?? null,
    state: dc.state ?? null,
    country: dc.country ?? 'US',
    region: dc.region ?? null,
    opened: dc.opened ?? null,
    capacityMw: dc.capacityMW ?? null,
    pue: dc.pue ?? null,
    renewable: dc.renewable ?? null,
    availabilityZones: dc.availabilityZones ?? null,
    certifications: dc.certifications ?? null,
    verified: dc.verified ?? false,
    source: dc.source ?? null,
    // The current API hardcodes these to 'none'; we still persist whatever the
    // dataset carries so the DB stays faithful to the source.
    powerStatus: dc.powerStatus ?? 'none',
    waterStatus: dc.waterStatus ?? 'none',
    peeringDbId: meta.peeringDbId ?? null,
    netCount: meta.netCount ?? null,
    ixCount: meta.ixCount ?? null,
    carrierCount: meta.carrierCount ?? null,
    address1: meta.address1 ?? null,
    address2: meta.address2 ?? null,
    zipcode: meta.zipcode ?? null,
    clli: meta.clli ?? null,
    url: meta.url ?? null,
    statusDashboard: meta.statusDashboard ?? null,
    metadataExtra: Object.keys(extra).length ? extra : null,
    lastUpdated: dc.lastUpdated ? new Date(dc.lastUpdated) : new Date(),
  };
}

function toPricingRow(p: RawPricing) {
  const pr = p.pricing ?? {};
  return {
    datacenterId: p.datacenterId,
    provider: p.provider ?? null,
    region: p.region ?? null,
    displayName: p.displayName ?? null,
    country: p.country ?? null,
    computePricePerHour: pr.compute?.pricePerHour ?? null,
    computePricePerMonth: pr.compute?.pricePerMonth ?? null,
    storagePricePerGbMonth: pr.storage?.pricePerGbMonth ?? null,
    storageBaseline1TbMonth: pr.storage?.baseline1TbMonth ?? null,
    dataTransferEgressPerGb: pr.dataTransfer?.egressPricePerGb ?? null,
    dataTransferBaseline10TbMonth: pr.dataTransfer?.baseline10TbMonth ?? null,
    databasePricePerHour: pr.database?.pricePerHour ?? null,
    databasePricePerMonth: pr.database?.pricePerMonth ?? null,
    totalBaselineMonthly: p.totalBaselineMonthly ?? null,
    notes: p.notes ?? null,
  };
}

async function main() {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('Error: set DIRECT_URL (or DATABASE_URL) to seed the database.');
    process.exit(1);
  }

  const client = postgres(connectionString, { prepare: false, max: 1 });
  const db = drizzle(client);

  try {
    const providerRows = readJson('lib/data/providers.json');
    const dcRows = readJson('lib/data/datacenters.json').map(toDatacenterRow);
    const pricingRows = readJson('lib/data/pricing.json').datacenters.map(toPricingRow);

    console.log(
      `Seeding ${providerRows.length} providers, ${dcRows.length} datacenters, ${pricingRows.length} pricing rows...`
    );

    await db
      .insert(providers)
      .values(providerRows)
      .onConflictDoUpdate({
        target: providers.id,
        set: updateAllExcept(providers, ['id']),
      });

    // Datacenters before pricing (pricing.datacenter_id FKs into datacenters).
    await db
      .insert(datacenters)
      .values(dcRows)
      .onConflictDoUpdate({
        target: datacenters.id,
        set: { ...updateAllExcept(datacenters, ['id', 'createdAt']), updatedAt: sql`now()` },
      });

    await db
      .insert(pricing)
      .values(pricingRows)
      .onConflictDoUpdate({
        target: pricing.datacenterId,
        set: updateAllExcept(pricing, ['datacenterId']),
      });

    const [{ count: dcCount }] = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from datacenters`
    );
    const [{ count: geomCount }] = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from datacenters where geom is not null`
    );
    console.log(`Done. ${dcCount} datacenters in DB (${geomCount} with geometry).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('\nSeed failed:', err);
  process.exit(1);
});
