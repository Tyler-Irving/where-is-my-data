/**
 * DB-backed integration tests for the API routes.
 *
 * Guarded on DATABASE_URL so the default `npm test` stays hermetic. Runs in the
 * CI "db" job (against a postgis service container) and locally against
 * docker-compose. Assumes the DB has been migrated + seeded first:
 *
 *   docker compose up -d
 *   DATABASE_URL=... DIRECT_URL=... npm run db:migrate && npm run db:seed
 *   DATABASE_URL=... npm test
 */
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as datacentersGET } from '@/app/api/datacenters/route';
import { GET as pricingGET } from '@/app/api/pricing/route';

const req = (qs = '') =>
  new NextRequest(`http://localhost/api/datacenters${qs ? `?${qs}` : ''}`);

const dbDescribe = describe.skipIf(!process.env.DATABASE_URL);

dbDescribe('GET /api/datacenters (Postgres-backed)', () => {
  it('returns the full seeded set in the legacy shape when unfiltered', async () => {
    const res = await datacentersGET(req());
    const body = await res.json();

    expect(body.source).toBe('Postgres');
    expect(body.count).toBe(181);
    expect(body.total).toBe(181);
    expect(body.datacenters).toHaveLength(181);

    const dc = body.datacenters[0];
    expect(dc).toHaveProperty('id');
    expect(dc).toHaveProperty('provider');
    expect(dc).toHaveProperty('lat');
    expect(dc).toHaveProperty('lng');
    expect(dc.powerStatus).toBe('none');
    expect(dc.metadata).toBeTypeOf('object');
  });

  it('filters by country', async () => {
    const res = await datacentersGET(req('country=DE'));
    const body = await res.json();
    expect(body.count).toBe(17);
    expect(body.datacenters.every((d: { country: string }) => d.country === 'DE')).toBe(true);
  });

  it('filters by provider type', async () => {
    const res = await datacentersGET(req('type=hyperscale-cloud'));
    const body = await res.json();
    expect(body.count).toBeGreaterThan(0);
    expect(
      body.datacenters.every(
        (d: { metadata: { providerType: string } }) =>
          d.metadata.providerType === 'hyperscale-cloud'
      )
    ).toBe(true);
  });

  it('applies a ST_DWithin radius filter (near + radius)', async () => {
    // ~Ashburn, VA. A 50km radius should catch a handful; the whole US should not.
    const near = await datacentersGET(req('near=39.0438,-77.4874&radius=50'));
    const nearBody = await near.json();
    expect(nearBody.count).toBeGreaterThan(0);
    expect(nearBody.count).toBeLessThan(181);

    const wide = await datacentersGET(req('near=39.0438,-77.4874&radius=5000'));
    const wideBody = await wide.json();
    expect(wideBody.count).toBeGreaterThan(nearBody.count);
  });

  it('applies a bbox filter (map viewport)', async () => {
    // Germany bounding box — should match exactly the DE facilities.
    const res = await datacentersGET(req('bbox=5.0,46.5,16.0,56.0'));
    const body = await res.json();
    expect(body.count).toBe(17);
  });

  it('paginates with limit/offset while reporting the full total', async () => {
    const res = await datacentersGET(req('limit=10&offset=20'));
    const body = await res.json();
    expect(body.count).toBe(10);
    expect(body.total).toBe(181);
  });

  it('rejects invalid query params with 400', async () => {
    const res = await datacentersGET(req('type=not-a-real-type'));
    expect(res.status).toBe(400);
  });
});

dbDescribe('GET /api/pricing (Postgres-backed)', () => {
  it('returns pricing rows and a SQL-computed summary', async () => {
    const res = await pricingGET();
    const body = await res.json();

    expect(body.source).toBe('Postgres');
    expect(body.datacenters).toHaveLength(33);
    expect(body.summary.cheapest.datacenterId).toBeTruthy();
    expect(body.summary.mostExpensive.datacenterId).toBeTruthy();
    expect(body.summary.averageMonthly).toBeGreaterThan(0);
    expect(body.summary.cheapest.totalMonthly).toBeLessThanOrEqual(
      body.summary.mostExpensive.totalMonthly
    );
  });
});
