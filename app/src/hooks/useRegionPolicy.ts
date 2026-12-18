/**
 * Reactive hook exposing the current fail-closed regional paid-crate policy.
 * Screens (e.g. Collection / Crates) use this to hide the diamond open button
 * whenever `paidCratesEnabled` is false while keeping the free key button open.
 */
import { useSyncExternalStore } from 'react';
import {
  regionPolicy,
  type RegionPolicySnapshot,
} from '../services/regionPolicy';

export function useRegionPolicy(): RegionPolicySnapshot {
  return useSyncExternalStore(
    regionPolicy.subscribe,
    regionPolicy.getSnapshot,
    regionPolicy.getSnapshot,
  );
}
