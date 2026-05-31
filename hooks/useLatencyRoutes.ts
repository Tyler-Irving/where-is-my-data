'use client';

import { useEffect } from 'react';
import { useDatacenterStore } from '@/store/datacenterStore';
import { useLatencyStore } from '@/store/latencyStore';
import { buildLatencyRoutes } from '@/lib/utils/latency';

/**
 * Keeps latencyStore.activeRoutes in sync with the current latency selection so
 * <LatencyLines> draws a line for every selected pair on the map.
 *
 * Previously nothing ever called setActiveRoutes, so activeRoutes stayed empty
 * and the on-map latency visualization never rendered. Recomputing here also
 * clears stale routes when a datacenter is removed from the selection.
 */
export function useLatencyRoutes() {
  const datacenters = useDatacenterStore((s) => s.datacenters);
  const selectedForLatency = useLatencyStore((s) => s.selectedForLatency);
  const setActiveRoutes = useLatencyStore((s) => s.setActiveRoutes);

  useEffect(() => {
    const selected = datacenters.filter((dc) => selectedForLatency.includes(dc.id));
    setActiveRoutes(buildLatencyRoutes(selected));
  }, [datacenters, selectedForLatency, setActiveRoutes]);
}
