'use client';

import { useCallback } from 'react';
import { useMapStore } from '@/store/mapStore';
import { useFilterStore } from '@/store/filterStore';

/**
 * Selects a country across both stores in a single call:
 * - mapStore.activeCountry → the canonical selection (drives the camera and the
 *   `country` URL param written by useUrlSync).
 * - filterStore.countries  → the marker/list filter.
 *
 * The desktop map intentionally defers the filter update until its fly-to
 * animation lands (see MapContainer), so this immediate-both variant is for
 * surfaces without that animation (e.g. the mobile list). Without it, mobile
 * country changes never reached activeCountry — so they were absent from both
 * the map highlight and the shareable URL.
 */
export function useSelectCountry() {
  const setActiveCountry = useMapStore((s) => s.setActiveCountry);
  const setCountry = useFilterStore((s) => s.setCountry);

  return useCallback(
    (code: string) => {
      setActiveCountry(code);
      setCountry(code);
    },
    [setActiveCountry, setCountry]
  );
}
