/**
 * Single source of truth for headline dataset stats shown in static surfaces
 * (SEO metadata, footer, "About" modal fallbacks).
 *
 * The live UI computes exact counts from the loaded dataset; these constants
 * back the build-time / no-data-yet cases so the numbers never drift apart.
 * Keep in sync with lib/data/datacenters.json on each data sync.
 */

/** Total facilities in lib/data/datacenters.json. */
export const DATACENTER_COUNT = 181;

/**
 * Number of distinct operators in lib/data/datacenters.json (currently 43).
 * Used only as the no-data-yet fallback; the live UI computes the exact count
 * from the loaded dataset. Keep in sync on each data sync.
 */
export const PROVIDER_COUNT = 43;

/** Most recent `lastUpdated` across the dataset (ISO date). */
export const DATA_LAST_UPDATED = '2026-02-22';
