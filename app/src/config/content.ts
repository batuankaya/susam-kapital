import type { ContentWaveConfig, RegionComplianceDecision } from '../store/types';

/**
 * First-wave content configuration (79 Astra decision):
 * - Playable travel stops at Türkiye (cityIndex 0), Tour 1.
 * - US and later stops appear as "Yakında" and travel is closed in the engine.
 * - Legacy saves already on cityIndex > 0 are NEVER reset or moved back; they keep
 *   their own city menu and render with `'shared_fallback'` room visuals.
 */
export const DEFAULT_CONTENT_CONFIG: ContentWaveConfig = {
  waveId: 'wave_1_turkey',
  maxPlayableCityIndex: 0,
  maxPlayableTour: 1,
  availableRoomThemes: ['kadikoy'],
};

/**
 * Full 6-city, 2-tour content configuration used in Wave 2+, tests, and 1,000-seed
 * balance simulations.
 */
export const FULL_CONTENT_CONFIG: ContentWaveConfig = {
  waveId: 'full_world_2tours',
  maxPlayableCityIndex: 5,
  maxPlayableTour: 2,
  availableRoomThemes: [
    'kadikoy',
    'brooklyn',
    'namba',
    'kreuzberg',
    'la_latina',
    'bixiga',
  ],
};

/**
 * Default fail-closed region compliance decision (paid diamond crates disabled until
 * remote verification confirms approved store region and age compliance).
 */
export const DEFAULT_REGION_DECISION: RegionComplianceDecision = {
  paidCratesEnabled: false,
  storeRegionCode: null,
  storeRegionVerified: false,
  ageVerified: false,
  source: 'default_closed',
  fetchedAtMs: null,
  expiresAtMs: null,
};
