import { defineConfig } from 'drizzle-kit';

/**
 * drizzle-kit uses DIRECT_URL (un-pooled, port 5432 on Supabase) because
 * migrations run DDL, which transaction-mode poolers reject. Falls back to
 * DATABASE_URL for local docker / CI where there's only one connection string.
 */
export default defineConfig({
  schema: './db/schema.ts',
  out: './db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  },
  // The geom column + postgis extension are managed by 0001_postgis.sql, not by
  // schema diffing — don't let drizzle-kit try to drop them.
  migrations: {
    prefix: 'index',
  },
});
