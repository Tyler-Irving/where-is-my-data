import { describe, it, expect } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { parseDatacenterQuery, buildWhere } from '../datacenterQuery';

const parse = (qs: string) => parseDatacenterQuery(new URLSearchParams(qs));
const toSql = (qs: string) => new PgDialect().sqlToQuery(buildWhere(parse(qs))!);

describe('parseDatacenterQuery', () => {
  it('defaults to an empty filter with offset 0', () => {
    const q = parse('');
    expect(q.offset).toBe(0);
    expect(q.countries).toBeUndefined();
    expect(q.near).toBeUndefined();
    expect(q.bbox).toBeUndefined();
    expect(q.limit).toBeUndefined();
  });

  it('splits comma-separated country/provider/type lists', () => {
    const q = parse('country=US,DE&provider=AWS,GCP&type=colocation,tech-giant');
    expect(q.countries).toEqual(['US', 'DE']);
    expect(q.providers).toEqual(['AWS', 'GCP']);
    expect(q.types).toEqual(['colocation', 'tech-giant']);
  });

  it('rejects an unknown provider type', () => {
    expect(() => parse('type=not-a-type')).toThrow();
  });

  it('coerces boolean and numeric params', () => {
    const q = parse('verified=true&renewable=false&minPue=1.1&maxPue=1.8&minCapacity=10&maxCapacity=400');
    expect(q.verified).toBe(true);
    expect(q.renewable).toBe(false);
    expect(q.minPue).toBe(1.1);
    expect(q.maxPue).toBe(1.8);
    expect(q.minCapacity).toBe(10);
    expect(q.maxCapacity).toBe(400);
  });

  it('rejects a non-boolean verified value', () => {
    expect(() => parse('verified=yes')).toThrow();
  });

  it('parses near with a radius and defaults radius to 100km', () => {
    expect(parse('near=39.04,-77.49&radius=50').near).toEqual({
      lat: 39.04,
      lng: -77.49,
      radiusKm: 50,
    });
    expect(parse('near=39.04,-77.49').near?.radiusKm).toBe(100);
  });

  it('rejects malformed or out-of-range near coordinates', () => {
    expect(() => parse('near=39.04')).toThrow();
    expect(() => parse('near=200,0')).toThrow();
    expect(() => parse('near=foo,bar')).toThrow();
  });

  it('parses a bbox and rejects bad ones', () => {
    expect(parse('bbox=-80,38,-76,40').bbox).toEqual({
      west: -80,
      south: 38,
      east: -76,
      north: 40,
    });
    expect(() => parse('bbox=-80,40,-76,38')).toThrow(); // south > north
    expect(() => parse('bbox=-80,38,-76')).toThrow(); // only 3 values
  });

  it('parses pagination and rejects invalid values', () => {
    const q = parse('limit=10&offset=20');
    expect(q.limit).toBe(10);
    expect(q.offset).toBe(20);
    expect(() => parse('limit=0')).toThrow();
    expect(() => parse('offset=-1')).toThrow();
    expect(() => parse('limit=5000')).toThrow();
  });

  it('ignores unknown params', () => {
    expect(() => parse('_=cachebuster&country=US')).not.toThrow();
    expect(parse('_=cachebuster&country=US').countries).toEqual(['US']);
  });
});

describe('buildWhere', () => {
  it('returns undefined for an empty filter (match all)', () => {
    expect(buildWhere(parse(''))).toBeUndefined();
  });

  it('builds IN predicates for list filters', () => {
    const { sql, params } = toSql('country=US,DE');
    expect(sql).toContain('in (');
    expect(params).toEqual(expect.arrayContaining(['US', 'DE']));
  });

  it('emits a ST_DWithin geography predicate for near, radius in metres', () => {
    const { sql, params } = toSql('near=39.04,-77.49&radius=50');
    expect(sql).toContain('ST_DWithin');
    expect(sql).toContain('ST_MakePoint');
    expect(sql).toContain('::geography');
    // lng, lat, then radius converted km -> m (50 * 1000)
    expect(params).toEqual(expect.arrayContaining([-77.49, 39.04, 50000]));
  });

  it('emits a && bbox predicate for bbox', () => {
    const { sql, params } = toSql('bbox=-80,38,-76,40');
    expect(sql).toContain('ST_MakeEnvelope');
    expect(sql).toContain('&&');
    expect(params).toEqual(expect.arrayContaining([-80, 38, -76, 40]));
  });

  it('ANDs multiple conditions together', () => {
    const { sql } = toSql('country=DE&verified=true&minPue=1.1');
    expect(sql).toContain(' and ');
  });
});
