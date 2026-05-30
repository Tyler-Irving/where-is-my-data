// Zustand store for datacenter data
import { create } from 'zustand';
import { Datacenter } from '@/types/datacenter';

interface DatacenterState {
  // Data
  datacenters: Datacenter[];
  lastFetched: number | null;
  isLoading: boolean;

  // Actions
  setDatacenters: (datacenters: Datacenter[]) => void;
  setLoading: (loading: boolean) => void;
  clearCache: () => void;
}

export const useDatacenterStore = create<DatacenterState>((set) => ({
  datacenters: [],
  lastFetched: null,
  isLoading: true,

  setDatacenters: (datacenters) =>
    set({ datacenters, lastFetched: Date.now() }),

  setLoading: (loading) => set({ isLoading: loading }),

  clearCache: () => set({ datacenters: [], lastFetched: null }),
}));
