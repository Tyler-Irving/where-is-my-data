/**
 * Drizzle schema for the Postgres data tier.
 *
 * Mirrors the fields the app consumes (see types/datacenter.ts + types/pricing.ts),
 * flattening the nested `Datacenter.metadata` into real columns so they're
 * filterable/indexable. The long tail of rarely-used metadata lives in
 * `metadataExtra` (jsonb).
 *
 * NOTE: the PostGIS `geom geography(Point,4326)` column is intentionally NOT
 * declared here. It is a STORED generated column derived from lat/lng, created
 * (with its GiST index + the postgis extension) in the hand-written migration
 * db/migrations/0001_postgis.sql. Spatial queries reference `geom` via raw
 * `sql` fragments — see lib/api/datacenterQuery.ts. Keeping it out of the
 * Drizzle table keeps drizzle-kit from trying to manage a generated column.
 */
import {
  pgTable,
  text,
  doublePrecision,
  integer,
  boolean,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core';

export const providers = pgTable('providers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  fullName: text('full_name'),
  type: text('type'),
  color: text('color'),
  textColor: text('text_color'),
  website: text('website'),
  logoUrl: text('logo_url'),
});

export const datacenters = pgTable('datacenters', {
  id: text('id').primaryKey(),
  name: text('name'),
  displayName: text('display_name'),
  provider: text('provider').notNull(),
  providerType: text('provider_type'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  city: text('city'),
  state: text('state'),
  country: text('country').notNull().default('US'),
  region: text('region'),
  opened: integer('opened'),
  capacityMw: doublePrecision('capacity_mw'),
  pue: doublePrecision('pue'),
  renewable: boolean('renewable'),
  availabilityZones: integer('availability_zones'),
  certifications: jsonb('certifications').$type<string[]>(),
  verified: boolean('verified').notNull().default(false),
  source: text('source'),
  powerStatus: text('power_status').notNull().default('none'),
  waterStatus: text('water_status').notNull().default('none'),
  // PeeringDB enrichment
  peeringDbId: integer('peering_db_id'),
  netCount: integer('net_count'),
  ixCount: integer('ix_count'),
  carrierCount: integer('carrier_count'),
  address1: text('address1'),
  address2: text('address2'),
  zipcode: text('zipcode'),
  clli: text('clli'),
  url: text('url'),
  statusDashboard: text('status_dashboard'),
  // Untyped long tail (statusPage, type, sqft, aka, npanxx, notes, ...)
  metadataExtra: jsonb('metadata_extra').$type<Record<string, unknown>>(),
  lastUpdated: timestamp('last_updated', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const pricing = pgTable('pricing', {
  // Logical (not DB-enforced) reference to datacenters.id. The seed pricing set
  // includes cloud regions (e.g. aws-eu-central-1) that aren't present as map
  // facilities in datacenters, so a hard FK would reject faithful data.
  datacenterId: text('datacenter_id').primaryKey(),
  provider: text('provider'),
  region: text('region'),
  displayName: text('display_name'),
  country: text('country'),
  computePricePerHour: doublePrecision('compute_price_per_hour'),
  computePricePerMonth: doublePrecision('compute_price_per_month'),
  storagePricePerGbMonth: doublePrecision('storage_price_per_gb_month'),
  storageBaseline1TbMonth: doublePrecision('storage_baseline_1tb_month'),
  dataTransferEgressPerGb: doublePrecision('data_transfer_egress_per_gb'),
  dataTransferBaseline10TbMonth: doublePrecision('data_transfer_baseline_10tb_month'),
  databasePricePerHour: doublePrecision('database_price_per_hour'),
  databasePricePerMonth: doublePrecision('database_price_per_month'),
  totalBaselineMonthly: doublePrecision('total_baseline_monthly'),
  notes: text('notes'),
});

export type DatacenterRow = typeof datacenters.$inferSelect;
export type DatacenterInsert = typeof datacenters.$inferInsert;
export type ProviderRow = typeof providers.$inferSelect;
export type PricingRow = typeof pricing.$inferSelect;
export type PricingInsert = typeof pricing.$inferInsert;
