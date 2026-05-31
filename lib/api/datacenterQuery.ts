/**
 * Parsing + query construction for GET /api/datacenters.
 *
 * Pure and DB-free so it's unit-testable: `parseDatacenterQuery` validates the
 * URL search params with Zod (the project's data-boundary validation), and
 * `buildWhere` turns the parsed filter into a Drizzle `SQL` predicate — including
 * the PostGIS spatial filters (`ST_DWithin` for radius/nearest, the `&&` bbox
 * operator for the map viewport).
 *
 * The `geom` column lives only in the database (a generated geography column —
 * see db/migrations/0001_postgis.sql), not in the Drizzle table object, so
 * spatial predicates reference it via a qualified raw `sql` fragment.
 */
import { z } from 'zod';
import { and, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { datacenters } from '@/db/schema';

const PROVIDER_TYPES = [
  'hyperscale-cloud',
  'colocation',
  'tech-giant',
  'regional-cloud',
  'edge-cdn',
] as const;

/** "a,b,c" -> ["a","b","c"] (trimmed, empties dropped, must be non-empty). */
const csv = z
  .string()
  .transform((s) => s.split(',').map((v) => v.trim()).filter(Boolean))
  .pipe(z.array(z.string()).min(1));

/** Comma-separated provider types, each validated against the enum. */
const providerTypeCsv = z
  .string()
  .transform((s) => s.split(',').map((v) => v.trim()).filter(Boolean))
  .pipe(z.array(z.enum(PROVIDER_TYPES)).min(1));

const boolParam = z.enum(['true', 'false']).transform((v) => v === 'true');

/** "lat,lng" -> {lat,lng}, range-checked. */
const latLng = z.string().transform((s, ctx) => {
  const parts = s.split(',').map((p) => Number(p.trim()));
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) {
    ctx.addIssue({ code: 'custom', message: 'near must be "lat,lng"' });
    return z.NEVER;
  }
  const [lat, lng] = parts;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    ctx.addIssue({ code: 'custom', message: 'near coordinates out of range' });
    return z.NEVER;
  }
  return { lat, lng };
});

/** "west,south,east,north" -> bbox, range/order-checked. */
const bboxParam = z.string().transform((s, ctx) => {
  const parts = s.split(',').map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    ctx.addIssue({ code: 'custom', message: 'bbox must be "west,south,east,north"' });
    return z.NEVER;
  }
  const [west, south, east, north] = parts;
  if (
    west < -180 || west > 180 || east < -180 || east > 180 ||
    south < -90 || south > 90 || north < -90 || north > 90 ||
    south > north
  ) {
    ctx.addIssue({ code: 'custom', message: 'bbox coordinates out of range' });
    return z.NEVER;
  }
  return { west, south, east, north };
});

const querySchema = z
  .object({
    country: csv.optional(),
    provider: csv.optional(),
    type: providerTypeCsv.optional(),
    verified: boolParam.optional(),
    renewable: boolParam.optional(),
    minPue: z.coerce.number().optional(),
    maxPue: z.coerce.number().optional(),
    minCapacity: z.coerce.number().optional(),
    maxCapacity: z.coerce.number().optional(),
    near: latLng.optional(),
    radius: z.coerce.number().positive().optional(),
    bbox: bboxParam.optional(),
    limit: z.coerce.number().int().positive().max(1000).optional(),
    offset: z.coerce.number().int().nonnegative().default(0),
  })
  .transform((q) => ({
    countries: q.country,
    providers: q.provider,
    types: q.type,
    verified: q.verified,
    renewable: q.renewable,
    minPue: q.minPue,
    maxPue: q.maxPue,
    minCapacity: q.minCapacity,
    maxCapacity: q.maxCapacity,
    // `radius` only makes sense alongside `near`; default to 100km when omitted.
    near: q.near ? { lat: q.near.lat, lng: q.near.lng, radiusKm: q.radius ?? 100 } : undefined,
    bbox: q.bbox,
    limit: q.limit,
    offset: q.offset,
  }));

export type DatacenterQuery = z.infer<typeof querySchema>;

/** Parse + validate URL search params. Throws ZodError on invalid input. */
export function parseDatacenterQuery(params: URLSearchParams): DatacenterQuery {
  return querySchema.parse(Object.fromEntries(params.entries()));
}

// Qualified reference to the DB-only generated geography column.
const geom = sql`"datacenters"."geom"`;

/** Build the Drizzle WHERE predicate for a parsed query (undefined = match all). */
export function buildWhere(q: DatacenterQuery): SQL | undefined {
  const conds: SQL[] = [];

  if (q.countries?.length) conds.push(inArray(datacenters.country, q.countries));
  if (q.providers?.length) conds.push(inArray(datacenters.provider, q.providers));
  if (q.types?.length) conds.push(inArray(datacenters.providerType, q.types));
  if (q.verified !== undefined) conds.push(eq(datacenters.verified, q.verified));
  if (q.renewable !== undefined) conds.push(eq(datacenters.renewable, q.renewable));
  if (q.minPue !== undefined) conds.push(gte(datacenters.pue, q.minPue));
  if (q.maxPue !== undefined) conds.push(lte(datacenters.pue, q.maxPue));
  if (q.minCapacity !== undefined) conds.push(gte(datacenters.capacityMw, q.minCapacity));
  if (q.maxCapacity !== undefined) conds.push(lte(datacenters.capacityMw, q.maxCapacity));

  if (q.near) {
    // ST_DWithin on geography measures in metres; radius is supplied in km.
    conds.push(
      sql`ST_DWithin(${geom}, ST_SetSRID(ST_MakePoint(${q.near.lng}, ${q.near.lat}), 4326)::geography, ${q.near.radiusKm * 1000})`
    );
  }
  if (q.bbox) {
    // Bounding-box overlap via the && operator (cast geography -> geometry).
    conds.push(
      sql`${geom}::geometry && ST_MakeEnvelope(${q.bbox.west}, ${q.bbox.south}, ${q.bbox.east}, ${q.bbox.north}, 4326)`
    );
  }

  return conds.length ? and(...conds) : undefined;
}
