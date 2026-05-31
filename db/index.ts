/**
 * Drizzle client over postgres.js.
 *
 * Runtime (API routes) uses DATABASE_URL — on Supabase this is the *pooled*
 * connection (PgBouncer, port 6543) which needs `prepare: false`. Local docker
 * and CI use a plain connection string and work the same way.
 *
 * Migrations and the seed loader use DIRECT_URL (Supabase direct, port 5432)
 * via drizzle.config.ts / db/loadFromJson.ts — pooled connections can't run DDL.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;

/**
 * True when a database is configured. The API routes branch on this so the app
 * still builds/runs (falling back to the static JSON dump) when no DB is wired —
 * e.g. local dev without docker, or a preview deploy missing env vars.
 */
export const isDbConfigured = Boolean(connectionString);

// A single shared connection (postgres.js pools internally). `prepare: false`
// is required for transaction-mode poolers like Supabase's PgBouncer.
const client = connectionString
  ? postgres(connectionString, { prepare: false })
  : null;

export const db = client ? drizzle(client, { schema }) : null;

export { schema };
