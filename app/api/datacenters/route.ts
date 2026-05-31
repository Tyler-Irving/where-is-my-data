import { NextRequest, NextResponse } from 'next/server';
import { statSync } from 'fs';
import { join } from 'path';
import { sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { db, isDbConfigured } from '@/db';
import { datacenters as dcTable, type DatacenterRow } from '@/db/schema';
import { parseDatacenterQuery, buildWhere } from '@/lib/api/datacenterQuery';
import datacentersData from '@/lib/data/datacenters.json';

// Force dynamic: the response varies by query string (filters/spatial/paging).
export const dynamic = 'force-dynamic';

interface RawDatacenter {
  id: string;
  name?: string;
  displayName?: string;
  provider: string;
  providerType?: string;
  lat: number;
  lng: number;
  city?: string;
  state: string;
  country?: string;
  region?: string;
  availabilityZones?: number;
  opened?: number;
  capacityMW?: number;
  renewable?: boolean;
  pue?: number;
  certifications?: string[];
  verified: boolean;
  source: string;
  metadata?: Record<string, unknown>;
}

// Last-write time of the static file, used for the fallback path's ETag.
const DATA_LAST_UPDATED = statSync(
  join(process.cwd(), 'lib/data/datacenters.json')
).mtime.toISOString();

/** DB row -> the API response shape (root fields + reconstructed nested metadata),
 *  byte-compatible with the legacy static response so consumers don't change. */
function rowToResponse(r: DatacenterRow) {
  return {
    id: r.id,
    name: r.name ?? r.displayName ?? undefined,
    provider: r.provider,
    lat: r.lat,
    lng: r.lng,
    city: r.city ?? undefined,
    state: r.state ?? undefined,
    country: r.country ?? 'US',
    // Hardcoded today (no live resource-stress feed); kept for response parity.
    powerStatus: 'none' as const,
    waterStatus: 'none' as const,
    verified: r.verified,
    source: r.source ?? undefined,
    lastUpdated: (r.lastUpdated ?? new Date(DATA_LAST_UPDATED)).toISOString(),
    metadata: {
      url: r.url ?? undefined,
      providerType: r.providerType ?? undefined,
      region: r.region ?? undefined,
      displayName: r.displayName ?? undefined,
      opened: r.opened ?? undefined,
      capacityMW: r.capacityMw ?? undefined,
      renewable: r.renewable ?? undefined,
      pue: r.pue ?? undefined,
      certifications: r.certifications ?? undefined,
      availabilityZones: r.availabilityZones ?? undefined,
      peeringDbId: r.peeringDbId ?? undefined,
      netCount: r.netCount ?? undefined,
      ixCount: r.ixCount ?? undefined,
      carrierCount: r.carrierCount ?? undefined,
      address1: r.address1 ?? undefined,
      address2: r.address2 ?? undefined,
      zipcode: r.zipcode ?? undefined,
      clli: r.clli ?? undefined,
      statusDashboard: r.statusDashboard ?? undefined,
      ...(r.metadataExtra ?? {}),
    },
  };
}

/** Static-JSON full dump — the fallback when no DB is configured or a query fails. */
function staticResponse() {
  const datacenters = (datacentersData as RawDatacenter[]).map((dc) => ({
    id: dc.id,
    name: dc.name || dc.displayName,
    provider: dc.provider,
    lat: dc.lat,
    lng: dc.lng,
    city: dc.city,
    state: dc.state,
    country: dc.country ?? 'US',
    powerStatus: 'none' as const,
    waterStatus: 'none' as const,
    verified: dc.verified,
    source: dc.source,
    lastUpdated: DATA_LAST_UPDATED,
    metadata: {
      url: dc.metadata?.url,
      providerType: dc.providerType,
      region: dc.region,
      displayName: dc.displayName,
      opened: dc.opened,
      capacityMW: dc.capacityMW,
      renewable: dc.renewable,
      pue: dc.pue,
      certifications: dc.certifications,
      availabilityZones: dc.availabilityZones,
      ...dc.metadata,
    },
  }));

  const response = NextResponse.json({
    count: datacenters.length,
    total: datacenters.length,
    datacenters,
    source: 'Static Seed Data',
    providers: new Set(datacenters.map((dc) => dc.provider)).size,
    cached: true,
  });
  response.headers.set(
    'Cache-Control',
    'public, max-age=3600, stale-while-revalidate=86400'
  );
  response.headers.set('ETag', `"${DATA_LAST_UPDATED}"`);
  return response;
}

export async function GET(request: NextRequest) {
  // Validate query params up front; bad input is a 400, not a fallback.
  let query;
  try {
    query = parseDatacenterQuery(request.nextUrl.searchParams);
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Invalid query parameters',
        issues: err instanceof ZodError ? err.issues : undefined,
      },
      { status: 400 }
    );
  }

  if (isDbConfigured && db) {
    try {
      const where = buildWhere(query);

      const base = db.select().from(dcTable).where(where).orderBy(dcTable.id);
      const rows = await (query.limit != null
        ? base.limit(query.limit).offset(query.offset)
        : base.offset(query.offset));

      // Total matching the filter (ignoring pagination) for client paging.
      const [{ total }] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(dcTable)
        .where(where);

      const datacenters = rows.map(rowToResponse);
      const response = NextResponse.json({
        count: datacenters.length,
        total,
        datacenters,
        source: 'Postgres',
        providers: new Set(datacenters.map((dc) => dc.provider)).size,
      });
      // Responses vary per query string; CDN keys on the URL automatically.
      response.headers.set(
        'Cache-Control',
        'public, max-age=300, stale-while-revalidate=86400'
      );
      return response;
    } catch (error) {
      // DB unreachable / query error — degrade to the static dump rather than 500.
      console.error('Datacenter DB query failed, falling back to static data:', error);
    }
  }

  return staticResponse();
}
