'use client';

import { useEffect, useRef } from 'react';
import { useDatacenterStore } from '@/store/datacenterStore';
import { usePricingStore } from '@/store/pricingStore';
import { mockDatacenters } from '@/lib/data/mockDatacenters';

/**
 * Loads datacenter + pricing data into the stores.
 *
 * Mounted once at the app root so the data is available on every layout — the
 * desktop map AND the mobile list — instead of only when the desktop
 * <MapContainer> happens to be rendered (previously the sole fetch site, which
 * left the mobile list permanently empty).
 */
export function useDatacenterData() {
  const setDatacenters = useDatacenterStore((s) => s.setDatacenters);
  const setLoading = useDatacenterStore((s) => s.setLoading);
  const setPricingData = usePricingStore((s) => s.setPricingData);

  // Guard against the dev StrictMode double-invoke so we fetch only once.
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    (async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/datacenters');
        if (!res.ok) throw new Error('Failed to fetch datacenters');
        const data = await res.json();
        setDatacenters(data.datacenters);
      } catch (error) {
        console.error('Error loading datacenters:', error);
        setDatacenters(mockDatacenters);
      } finally {
        setLoading(false);
      }
    })();

    (async () => {
      try {
        const res = await fetch('/api/pricing');
        if (!res.ok) return;
        const data = await res.json();
        setPricingData(data.datacenters);
      } catch {
        // silent — pricing badges render null until data is available
      }
    })();
  }, [setDatacenters, setLoading, setPricingData]);
}
