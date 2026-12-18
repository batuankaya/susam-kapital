import { LEGACY_FAME_MULTIPLIER_PER_POINT, WORLD_CITIES } from '../config/world';
import type { GameState, WorldCityConfig } from '../store/types';

/**
 * Frozen legacy v2 Fame multiplier (`1 + 0.15 * claimedFame`).
 * Per 73 §1 & M1: no new Fame is produced in v3; existing `claimedFame` stays preserved.
 */
export function getLegacyFameMultiplier(
  state: Pick<GameState, 'claimedFame'>,
): number {
  return (
    1 + Math.max(0, state.claimedFame) * LEGACY_FAME_MULTIPLIER_PER_POINT
  );
}

/** Returns the current world city config (clamped 0..5). */
export function getCurrentCity(cityIndex: number): WorldCityConfig {
  const clamped = Math.max(0, Math.min(WORLD_CITIES.length - 1, Math.floor(cityIndex)));
  return WORLD_CITIES[clamped];
}

/** Returns the next world city config, or `null` at São Paulo (index 5). */
export function getNextCity(cityIndex: number): WorldCityConfig | null {
  const nextIndex = Math.floor(cityIndex) + 1;
  if (nextIndex < 0 || nextIndex >= WORLD_CITIES.length) {
    return null;
  }
  return WORLD_CITIES[nextIndex];
}
