import { DEFAULT_REGION_DECISION } from '../config/content';
import { BASE_OFFLINE_CAP_SEC } from '../config/shop';
import type { GameState } from '../store/types';
import { createInitialCollectionState } from './collection';
import { createInitialMasteryState } from './mastery';
import { DEFAULT_RNG_SEED, normalizeRngSeed } from './rng';
import { createInitialServiceState, toCalendarDate } from './service';
import { createInitialCityRecipes } from './travel';

/** Current persisted save schema version (Tur 3 = v3). */
export const GAME_STATE_VERSION = 3;

/**
 * Creates a clean initial v3 `GameState` in İstanbul, Kadıköy (`tour: 1, cityIndex: 0`):
 * - Free Simit at level 1, 1 table (2 seated customers waiting for "Servisi başlat"),
 *   1 chef, 1 waiter.
 * - Region compliance decision defaults strictly closed (`paidCratesEnabled: false`).
 */
export function createInitialGameState(
  nowMs: number = Date.now(),
  seed: number = DEFAULT_RNG_SEED,
): GameState {
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  return {
    version: GAME_STATE_VERSION,
    tour: 1,
    cityIndex: 0,
    restaurantSize: 2,
    totalTravels: 0,
    cash: 0,
    cashLedgerRemainder: 0,
    runLifetimeCash: 0,
    lifetimeCash: 0,
    diamonds: 0,
    claimedFame: 0,
    recipes: createInitialCityRecipes(),
    service: createInitialServiceState({
      tablesOwned: 1,
      chefsOwned: 1,
      waitersOwned: 1,
      serviceStarted: false,
      activeTimeSec: 0,
      dailyDate: toCalendarDate(safeNow),
    }),
    totalDeliveries: 0,
    cityDeliveries: 0,
    mastery: createInitialMasteryState(),
    collection: createInitialCollectionState(),
    rngState: normalizeRngSeed(seed),
    timeWarpUnlocked: false,
    adBoostEndsAt: 0,
    offlineCapSec: BASE_OFFLINE_CAP_SEC,
    diamondOfflineCapUpgrades: 0,
    firstTravelCapGranted: false,
    pendingOffline: null,
    claimedOfflineIds: [],
    quests: {
      currentQuestIndex: 0,
      completedQuestIds: [],
      reachedQuestIds: [],
      repeatablePrestigeRewardsClaimed: 0,
      totalTaps: 0,
    },
    starterPack: {
      offered: false,
      offeredAt: null,
      expiresAt: null,
      purchased: false,
      modalVisible: false,
    },
    removeAds: false,
    permanentX2: false,
    purchasedProducts: {},
    processedTransactionIds: [],
    pendingAnalytics: [],
    buyMode: 'x1',
    totalPlayTimeSec: 0,
    stalledSec: 0,
    lastInteractionAtSec: null,
    lastActiveAt: safeNow,
    lastWallClockAt: safeNow,
    clockAnomalyCount: 0,
    firstLaunchAt: safeNow,
    offerAdReady: true,
    regionDecision: { ...DEFAULT_REGION_DECISION },
    saveError: null,
    loadError: null,
  };
}
