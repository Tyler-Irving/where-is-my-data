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
 * Floor for the number of distinct operators in the dataset (currently 43).
 * Rendered as `${PROVIDER_COUNT}+` so the marketing copy stays true as the
 * long tail of regional colocation providers grows.
 */
export const PROVIDER_COUNT = 40;

/** Most recent `lastUpdated` across the dataset (ISO date). */
export const DATA_LAST_UPDATED = '2026-02-22';
