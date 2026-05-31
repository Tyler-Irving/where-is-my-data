import { NextResponse } from 'next/server';
import { statSync } from 'fs';
import { join } from 'path';
import { sql } from 'drizzle-orm';
import { db, isDbConfigured } from '@/db';
import { pricing as pricingTable, type PricingRow } from '@/db/schema';
import pricingData from '@/lib/data/pricing.json';

export const dynamic = 'force-dynamic';

const DATA_LAST_UPDATED = statSync(
  join(process.cwd(), 'lib/data/pricing.json')
).mtime.toISOString();

/** DB row -> the nested DatacenterPricing shape the client expects. */
function rowToPricing(r: PricingRow) {
  return {
    datacenterId: r.datacenterId,
    provider: r.provider ?? undefined,
    region: r.region ?? undefined,
    displayName: r.displayName ?? undefined,
    country: r.country ?? undefined,
    pricing: {
      compute: {
        pricePerHour: r.computePricePerHour ?? 0,
        pricePerMonth: r.computePricePerMonth ?? 0,
      },
      storage: {
        pricePerGbMonth: r.storagePricePerGbMonth ?? 0,
        baseline1TbMonth: r.storageBaseline1TbMonth ?? 0,
      },
      dataTransfer: {
        egressPricePerGb: r.dataTransferEgressPerGb ?? 0,
        baseline10TbMonth: r.dataTransferBaseline10TbMonth ?? 0,
      },
      database: {
        pricePerHour: r.databasePricePerHour ?? 0,
        pricePerMonth: r.databasePricePerMonth ?? 0,
      },
    },
    totalBaselineMonthly: r.totalBaselineMonthly ?? 0,
    notes: r.notes ?? undefined,
  };
}

function staticResponse() {
  const response = NextResponse.json({
    lastUpdated: pricingData.lastUpdated,
    currency: pricingData.currency,
    datacenters: pricingData.datacenters,
    summary: pricingData.summary,
    cached: true,
  });
  response.headers.set(
    'Cache-Control',
    'public, max-age=3600, stale-while-revalidate=86400'
  );
  response.headers.set('ETag', `"${DATA_LAST_UPDATED}"`);
  return response;
}

export async function GET() {
  if (isDbConfigured && db) {
    try {
      const rows = await db.select().from(pricingTable).orderBy(pricingTable.totalBaselineMonthly);
      const datacenters = rows.map(rowToPricing);

      // Summary computed in-DB via aggregates (cheapest / priciest / average).
      const [agg] = await db.execute<{
        average: number | null;
        cheapest_id: string | null;
        cheapest_total: number | null;
        expensive_id: string | null;
        expensive_total: number | null;
      }>(sql`
        SELECT
          avg(total_baseline_monthly)                                          AS average,
          (array_agg(datacenter_id ORDER BY total_baseline_monthly ASC))[1]    AS cheapest_id,
          min(total_baseline_monthly)                                          AS cheapest_total,
          (array_agg(datacenter_id ORDER BY total_baseline_monthly DESC))[1]   AS expensive_id,
          max(total_baseline_monthly)                                          AS expensive_total
        FROM pricing
        WHERE total_baseline_monthly IS NOT NULL
      `);

      const summary = {
        cheapest: {
          datacenterId: agg?.cheapest_id ?? '',
          totalMonthly: Number(agg?.cheapest_total ?? 0),
        },
        mostExpensive: {
          datacenterId: agg?.expensive_id ?? '',
          totalMonthly: Number(agg?.expensive_total ?? 0),
        },
        averageMonthly: agg?.average != null ? Math.round(Number(agg.average) * 100) / 100 : 0,
        notes: pricingData.summary.notes,
      };

      const response = NextResponse.json({
        lastUpdated: pricingData.lastUpdated,
        currency: pricingData.currency,
        datacenters,
        summary,
        source: 'Postgres',
      });
      response.headers.set(
        'Cache-Control',
        'public, max-age=300, stale-while-revalidate=86400'
      );
      return response;
    } catch (error) {
      console.error('Pricing DB query failed, falling back to static data:', error);
    }
  }

  return staticResponse();
}
