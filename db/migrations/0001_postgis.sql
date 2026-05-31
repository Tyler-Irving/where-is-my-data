-- PostGIS spatial column for the datacenters table.
--
-- `geom` is a STORED generated column derived from lng/lat, so the seed/loader
-- only writes lng+lat and the point is maintained automatically. All three
-- functions (ST_MakePoint, ST_SetSRID, the ::geography cast) are IMMUTABLE,
-- which a STORED generated column requires.
--
-- IF NOT EXISTS guards keep this idempotent so it applies cleanly to both the
-- postgis/postgis docker image and a vanilla Supabase database.
CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint
ALTER TABLE "datacenters" ADD COLUMN IF NOT EXISTS "geom" geography(Point, 4326)
  GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("lng", "lat"), 4326)::geography) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "datacenters_geom_idx" ON "datacenters" USING GIST ("geom");