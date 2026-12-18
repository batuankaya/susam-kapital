import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import { MAX_MASTERY_POINTS } from '../config/mastery';
import { QUESTS } from '../config/quests';
import {
  AD_BOOST_MAX_SEC,
  DIAMOND_SHOP_MAP,
  IAP_PRODUCT_MAP,
  MIN_OFFLINE_MODAL_SEC,
} from '../config/shop';
import {
  AD_GLOBAL_SILENCE_SEC,
  RUSH_DURATION_SEC, RUSH_COOLDOWN_SEC, RUSH_TURNOVER_FACTOR,
  MAX_CHEFS,
  MAX_RECIPE_LEVEL,
  stationCapacity,
  installedMachines,
  MAX_TABLES,
  MAX_WAITERS,
} from '../config/world';
import {
  equipCollectionItemPure,
  getCiniKeyAwardKey,
  getCrateOddsPreview,
  openCratePure,
  unequipCollectionSlotPure,
} from '../engine/collection';
import {
  canDiamondSpend,
  getAveragePlateValue,
  getChefCost,
  getRecipeBuyPreview,
  getRevenueEstimate,
  getTableCost,
  getTimeWarpRewardCash,
  getWaiterCost,
  isValidFiniteCost,
} from '../engine/economy';
import {
  createInitialGameState,
  GAME_STATE_VERSION,
} from '../engine/initialState';
import {
  applyMasteryReset,
  applyMasteryUpgrade,
  getMasteryRecipeAwardKey,
} from '../engine/mastery';
import {
  accumulateOfflineSummary,
  calculateOfflineEarnings,
  computeOfflineCashForInterval,
  getEffectiveOfflineCapSec,
} from '../engine/offline';
import { getQuestProgress, recordReachedQuest } from '../engine/quests';
import {
  ANALYTICS_HARD_CAP,
  appendOutboxEvent,
  createDefaultM1State,
  OFFER_QUEUE_CAP,
  TX_LOG_CAP,
} from '../engine/migrate';
import { sanitizeGameState } from '../engine/sanitize';
import {
  addChefToService,
  addTableToService,
  addWaiterToService,
  beginOfferAdPure,
  cancelOfferAdPure,
  claimOfferPure,
  collectTipsPure,
  dismissOfferPure,
  prioritizeOrderPure,
  startServicePure,
  bootstrapServiceAssignments,
} from '../engine/service';
import {
  CLOCK_BACKWARD_TOLERANCE_MS,
  CLOCK_EXTREME_FORWARD_MS,
  stepGameState,
} from '../engine/tick';
import {
  getCompletedRecipeCount,
  startSecondTourPure,
  travelToNextCityPure,
} from '../engine/travel';
import {
  clearLastSaveError,
  flushSave,
  getLastLoadError,
  getLastSaveError,
  guardedPersistStorage,
  STORAGE_BACKUP_SUFFIX,
  stripTransientFieldsForDisk,
} from './storage';
import type { LoadGateListener } from './storage';
import type {
  AdRewardKind,
  AdRewardResult,
  BuyMode,
  BuyRecipeResult,
  CollectionItemId,
  CollectionSlot,
  CollectTipsResult,
  ContentWaveConfig,
  CourtyardVisibility,
  CrateOpenResult,
  CratePaymentMethod,
  CrateType,
  DurableOutcome,
  DiamondItemId,
  DiamondSpendResult,
  FlushResult,
  GameState,
  GameStore,
  GrantPurchaseResult,
  IAPProductId,
  LastCrateOutcome,
  LoadGateSnapshot,
  M1PersistedState,
  MasteryNodeId,
  MasteryResetResult,
  MasteryUpgradeResult,
  OfferActionResult,
  OfflineSummary,
  PendingAnalyticsEvent,
  PrioritizeOrderResult,
  QuestClaimResult,
  RegionComplianceDecision,
  SafeClock,
  SimplePurchaseResult,
  SlotIndex,
  TravelResult,
  TxKind,
  TxLogEntry,
  TxStatus,
} from './types';

export { createInitialGameState, GAME_STATE_VERSION } from '../engine/initialState';
export {
  clearLastSaveError,
  flushSave,
  getLastLoadError,
  getLastSaveError,
} from './storage';

/** Preserved across v1 -> v2 -> v3 including simulator (73 M1). */
export const STORAGE_KEY = 'sokak-lezzetleri-save-v1';
export const STORAGE_BACKUP_KEY = `${STORAGE_KEY}${STORAGE_BACKUP_SUFFIX}`;

const MAX_CLAIMED_OFFLINE_HISTORY = 50;
const MAX_PROCESSED_TX_HISTORY = 100;

/** Extracts plain serializable `GameState` fields from the store for pure engine calls. */
function pickGameState(store: GameStore): GameState {
  return {
    version: store.version,
    tour: store.tour,
    cityIndex: store.cityIndex,
    restaurantSize: store.restaurantSize,
    totalTravels: store.totalTravels,
    cash: store.cash,
    cashLedgerRemainder: store.cashLedgerRemainder,
    runLifetimeCash: store.runLifetimeCash,
    lifetimeCash: store.lifetimeCash,
    diamonds: store.diamonds,
    claimedFame: store.claimedFame,
    recipes: store.recipes,
    service: store.service,
    totalDeliveries: store.totalDeliveries,
    cityDeliveries: store.cityDeliveries,
    mastery: store.mastery,
    collection: store.collection,
    rngState: store.rngState,
    timeWarpUnlocked: store.timeWarpUnlocked,
    adBoostEndsAt: store.adBoostEndsAt,
    offlineCapSec: store.offlineCapSec,
    diamondOfflineCapUpgrades: store.diamondOfflineCapUpgrades,
    firstTravelCapGranted: store.firstTravelCapGranted,
    pendingOffline: store.pendingOffline,
    claimedOfflineIds: store.claimedOfflineIds,
    quests: store.quests,
    starterPack: store.starterPack,
    removeAds: store.removeAds,
    permanentX2: store.permanentX2,
    purchasedProducts: store.purchasedProducts,
    processedTransactionIds: store.processedTransactionIds,
    pendingAnalytics: store.pendingAnalytics,
    m1: store.m1,
    buyMode: store.buyMode,
    totalPlayTimeSec: store.totalPlayTimeSec,
    stalledSec: store.stalledSec,
    lastInteractionAtSec: store.lastInteractionAtSec,
    lastActiveAt: store.lastActiveAt,
    lastWallClockAt: store.lastWallClockAt,
    clockAnomalyCount: store.clockAnomalyCount,
    firstLaunchAt: store.firstLaunchAt,
    offerAdReady: store.offerAdReady,
    regionDecision: store.regionDecision,
    saveError: store.saveError,
    loadError: store.loadError,
  };
}

function appendCapped(list: string[], item: string, maxLen: number): string[] {
  if (list.includes(item)) return list;
  const next = [...list, item];
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}

/**
 * Outbox append that never evicts the oldest event (96 §3). Store-created events are all critical:
 * they may use the reserve up to `ANALYTICS_HARD_CAP`; anything beyond is refused and counted by the
 * `set` wrapper below (`m1.analyticsDropped`).
 */
function appendPendingEvent(
  list: PendingAnalyticsEvent[],
  event: PendingAnalyticsEvent,
): PendingAnalyticsEvent[] {
  return appendOutboxEvent(list, event, true).list;
}

// ---------------------------------------------------------------------------
// M1 v4 runtime (transient): courtyard visibility, load gate, safe clock
// ---------------------------------------------------------------------------

let courtyardVisibility: CourtyardVisibility = {
  drawable: false,
  offerEligible: false,
  changedAtMs: 0,
};
const courtyardListeners = new Set<() => void>();

/** Window owner (Sonnet-8) reports the Avlu state. Default is closed: no visitor is generated. */
export function setCourtyardVisibility(
  next: { drawable: boolean; offerEligible: boolean },
  nowMs: number = Date.now(),
): void {
  if (
    next.drawable === courtyardVisibility.drawable &&
    next.offerEligible === courtyardVisibility.offerEligible
  ) {
    return;
  }
  courtyardVisibility = {
    drawable: next.drawable,
    offerEligible: next.offerEligible,
    changedAtMs: nowMs,
  };
  for (const l of [...courtyardListeners]) l();
}
export function getCourtyardVisibility(): CourtyardVisibility {
  return courtyardVisibility;
}
export function subscribeCourtyardVisibility(listener: () => void): () => void {
  courtyardListeners.add(listener);
  return () => {
    courtyardListeners.delete(listener);
  };
}

export function getLoadGate(): LoadGateSnapshot {
  return guardedPersistStorage.getLoadGate();
}
export function subscribeLoadGate(listener: LoadGateListener): () => void {
  return guardedPersistStorage.subscribeLoadGate(listener);
}

/** One safe time reading: `nowMs = max(raw, lastActiveAt)`; never moves backwards. */
export function getSafeClock(rawNowMs: number = Date.now()): SafeClock {
  const s = useGameStore.getState();
  const raw = Number.isFinite(rawNowMs) ? rawNowMs : 0;
  return {
    nowMs: Math.max(raw, s.lastActiveAt),
    activeSec: s.service.activeTimeSec,
    clockBehindMs: Math.max(0, s.lastActiveAt - raw),
  };
}

function isLoadLocked(state: GameStore): boolean {
  return state.loadError !== null || guardedPersistStorage.isWriteLocked();
}

export const useGameStore = create<GameStore>()(
  persist(
    (rawSet, get) => {
      /**
       * Every state write goes through here: engine helpers still trim their private copy of the outbox to
       * 100 (evicting the oldest). Events that vanished from the outbox without an explicit ack are put back
       * in front (oldest first), up to the hard cap; refusals are counted so loss is never silent.
       */
      const set: typeof rawSet = (partial, replace) => {
        const prev = get().pendingAnalytics;
        (rawSet as (p: unknown, r?: boolean) => void)(partial, replace as boolean | undefined);
        const cur = get().pendingAnalytics;
        if (cur === prev || prev.length === 0) return;
        const curIds = new Set(cur.map((e) => e.id));
        const lost = prev.filter((e) => !curIds.has(e.id));
        if (lost.length === 0) return;
        const merged = [...lost, ...cur];
        const kept = merged.length > ANALYTICS_HARD_CAP ? merged.slice(0, ANALYTICS_HARD_CAP) : merged;
        const refused = merged.length - kept.length;
        const m1 = get().m1 ?? createDefaultM1State();
        rawSet({
          pendingAnalytics: kept,
          ...(refused > 0 ? { m1: { ...m1, analyticsDropped: m1.analyticsDropped + refused } } : {}),
        });
      };
      return {
      ...createInitialGameState(),
      m1: createDefaultM1State(),

      startService: (): boolean => {
        const state = get();
        if (isLoadLocked(state) || state.service.serviceStarted) {
          return false;
        }
        const snapshot = pickGameState(state);
        const started = startServicePure(snapshot);
        set({
          service: started.service,
          rngState: started.rngState,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return true;
      },

      startRush: (): boolean => {
        const state = get();
        const s = state.service;
        const now = s.activeTimeSec;
        if (isLoadLocked(state) || !s.serviceStarted || s.tablesOwned < 2 ||
            (s.rush && now < s.rush.endsAtSec + RUSH_COOLDOWN_SEC)) return false;
        const seats = s.seats.map(seat => {
          if (seat.status !== 'eating' || seat.eatingEndsAtSec == null) return seat;
          const remaining = Math.max(0, seat.eatingEndsAtSec - now);
          return { ...seat, eatingEndsAtSec: now + remaining * RUSH_TURNOVER_FACTOR };
        });
        const rush = { endsAtSec: now + RUSH_DURATION_SEC, deliveries: 0 };
        set({ service: { ...s, seats, rush }, lastInteractionAtSec: state.totalPlayTimeSec });
        void flushSave();
        return true;
      },

      installMachine: (slotIndex: SlotIndex, index: number): boolean => {
        const state = get();
        const recipe = state.recipes[slotIndex];
        if (isLoadLocked(state) || !recipe || index < 1 || index !== installedMachines(recipe) ||
            index >= stationCapacity(recipe.level)) return false;
        const recipes = state.recipes.map((r, i) =>
          i === slotIndex ? { ...r, machines: index + 1 } : r) as unknown as GameState['recipes'];
        const next = bootstrapServiceAssignments({ ...pickGameState(state), recipes });
        set({ recipes, service: next.service, rngState: next.rngState, lastInteractionAtSec: state.totalPlayTimeSec });
        void flushSave();
        return true;
      },

      buyRecipe: (slotIndex: SlotIndex, mode?: BuyMode): BuyRecipeResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return {
            bought: 0,
            cost: 0,
            unlocked: false,
            reachedMax: false,
            masteryPointGranted: false,
            ciniKeyGranted: false,
          };
        }

        const snapshot = pickGameState(state);
        const effectiveMode = mode ?? state.buyMode;
        const preview = getRecipeBuyPreview(snapshot, slotIndex, effectiveMode);

        if (!preview.canAfford || preview.count <= 0) {
          set({ lastInteractionAtSec: state.totalPlayTimeSec });
          return {
            bought: 0,
            cost: 0,
            unlocked: false,
            reachedMax: false,
            masteryPointGranted: false,
            ciniKeyGranted: false,
          };
        }

        const prevSlot = state.recipes[slotIndex];
        const nextLevel = Math.min(MAX_RECIPE_LEVEL, prevSlot.level + preview.count);
        const unlockFloor =
          preview.isUnlock && slotIndex > 0
            ? getAveragePlateValue(state.recipes)
            : prevSlot.valueFloor;

        const nextRecipes = state.recipes.map((r, idx) =>
          idx === slotIndex
            ? { ...r, level: nextLevel, valueFloor: unlockFloor, machines: Math.max(1, installedMachines(r)) }
            : r,
        ) as unknown as GameState['recipes'];

        const reachedMax =
          prevSlot.level < MAX_RECIPE_LEVEL && nextLevel >= MAX_RECIPE_LEVEL;

        // One-time mastery point on reaching level 25 in Tour 1 (max 36 total)
        let nextMastery = state.mastery;
        let masteryPointGranted = false;
        let nextPendingAnalytics = state.pendingAnalytics;

        if (reachedMax) {
          if (state.tour === 1) {
            const mKey = getMasteryRecipeAwardKey(state.cityIndex, slotIndex);
            if (
              !state.mastery.awardedRecipeKeys[mKey] &&
              state.mastery.totalPointsEarned < MAX_MASTERY_POINTS
            ) {
              masteryPointGranted = true;
              nextMastery = {
                ...state.mastery,
                availablePoints: state.mastery.availablePoints + 1,
                totalPointsEarned: state.mastery.totalPointsEarned + 1,
                awardedRecipeKeys: {
                  ...state.mastery.awardedRecipeKeys,
                  [mKey]: true,
                },
              };
            }
          }
          nextPendingAnalytics = appendPendingEvent(nextPendingAnalytics, {
            id: `ev_recipe_maxed_t${state.tour}_c${state.cityIndex}_s${slotIndex}`,
            name: 'recipe_maxed',
            props: {
              tour: state.tour,
              cityIndex: state.cityIndex,
              slotIndex,
              masteryPointGranted,
            },
          });
        }

        // One-time 6/6 Çini Key per `(tour, cityIndex)` immediately upon completing 6/6 (79)
        let nextCollection = state.collection;
        let ciniKeyGranted = false;
        if (getCompletedRecipeCount(nextRecipes) === 6) {
          const cKey = getCiniKeyAwardKey(state.tour, state.cityIndex);
          if (!state.collection.ciniKeyAwardedKeys[cKey]) {
            ciniKeyGranted = true;
            nextCollection = {
              ...state.collection,
              ciniKeys: state.collection.ciniKeys + 1,
              ciniKeyAwardedKeys: {
                ...state.collection.ciniKeyAwardedKeys,
                [cKey]: true,
              },
            };
          }
        }

        const nextState: GameState = {
          ...snapshot,
          cash: Math.max(0, state.cash - preview.cost),
          recipes: nextRecipes,
          mastery: nextMastery,
          collection: nextCollection,
          pendingAnalytics: nextPendingAnalytics,
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        };

        set({
          cash: nextState.cash,
          recipes: nextRecipes,
          mastery: nextMastery,
          collection: nextCollection,
          pendingAnalytics: nextPendingAnalytics,
          quests: recordReachedQuest(nextState),
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();

        return {
          bought: preview.count,
          cost: preview.cost,
          unlocked: preview.isUnlock,
          reachedMax,
          masteryPointGranted,
          ciniKeyGranted,
        };
      },

      buyTable: (): SimplePurchaseResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return {
            ok: false,
            cost: 0,
            newCount: state.service.tablesOwned,
            reason: 'save_load_error',
          };
        }
        if (state.service.tablesOwned >= MAX_TABLES) {
          return {
            ok: false,
            cost: 0,
            newCount: state.service.tablesOwned,
            reason: 'already_max',
          };
        }
        const cost = getTableCost(
          state.service.tablesOwned,
          state.cityIndex,
          state.tour,
        );
        if (!isValidFiniteCost(cost) || state.cash < cost) {
          set({ lastInteractionAtSec: state.totalPlayTimeSec });
          return {
            ok: false,
            cost,
            newCount: state.service.tablesOwned,
            reason: 'insufficient_cash',
          };
        }

        const snapshot = pickGameState(state);
        const expanded = addTableToService({
          ...snapshot,
          cash: Math.max(0, state.cash - cost),
        });
        const newCount = expanded.service.tablesOwned;
        const event: PendingAnalyticsEvent = {
          id: `ev_table_t${state.tour}_c${state.cityIndex}_${newCount}`,
          name: 'table_purchased',
          props: {
            tour: state.tour,
            cityIndex: state.cityIndex,
            tablesOwned: newCount,
            cost,
          },
        };
        const nextPendingAnalytics = appendPendingEvent(
          expanded.pendingAnalytics,
          event,
        );
        const finalState: GameState = {
          ...expanded,
          pendingAnalytics: nextPendingAnalytics,
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        };

        set({
          cash: finalState.cash,
          service: finalState.service,
          rngState: finalState.rngState,
          timeWarpUnlocked: finalState.timeWarpUnlocked,
          pendingAnalytics: nextPendingAnalytics,
          quests: recordReachedQuest(finalState),
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();

        return { ok: true, cost, newCount };
      },

      hireChef: (): SimplePurchaseResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return {
            ok: false,
            cost: 0,
            newCount: state.service.chefsOwned,
            reason: 'save_load_error',
          };
        }
        if (state.service.chefsOwned >= MAX_CHEFS) {
          return {
            ok: false,
            cost: 0,
            newCount: state.service.chefsOwned,
            reason: 'already_max',
          };
        }
        const cost = getChefCost(
          state.service.chefsOwned,
          state.cityIndex,
          state.tour,
        );
        if (!isValidFiniteCost(cost) || state.cash < cost) {
          set({ lastInteractionAtSec: state.totalPlayTimeSec });
          return {
            ok: false,
            cost,
            newCount: state.service.chefsOwned,
            reason: 'insufficient_cash',
          };
        }

        const snapshot = pickGameState(state);
        const expanded = addChefToService({
          ...snapshot,
          cash: Math.max(0, state.cash - cost),
        });
        const newCount = expanded.service.chefsOwned;
        const event: PendingAnalyticsEvent = {
          id: `ev_chef_t${state.tour}_c${state.cityIndex}_${newCount}`,
          name: 'chef_hired',
          props: {
            tour: state.tour,
            cityIndex: state.cityIndex,
            chefsOwned: newCount,
            cost,
          },
        };
        const nextPendingAnalytics = appendPendingEvent(
          expanded.pendingAnalytics,
          event,
        );
        const finalState: GameState = {
          ...expanded,
          pendingAnalytics: nextPendingAnalytics,
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        };

        set({
          cash: finalState.cash,
          service: finalState.service,
          pendingAnalytics: nextPendingAnalytics,
          quests: recordReachedQuest(finalState),
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();

        return { ok: true, cost, newCount };
      },

      hireWaiter: (): SimplePurchaseResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return {
            ok: false,
            cost: 0,
            newCount: state.service.waitersOwned,
            reason: 'save_load_error',
          };
        }
        if (state.restaurantSize === 2 || state.service.waitersOwned >= MAX_WAITERS) {
          return {
            ok: false,
            cost: 0,
            newCount: state.service.waitersOwned,
            reason: 'already_max',
          };
        }
        const cost = getWaiterCost(
          state.service.waitersOwned,
          state.cityIndex,
          state.tour,
        );
        if (!isValidFiniteCost(cost) || state.cash < cost) {
          set({ lastInteractionAtSec: state.totalPlayTimeSec });
          return {
            ok: false,
            cost,
            newCount: state.service.waitersOwned,
            reason: 'insufficient_cash',
          };
        }

        const snapshot = pickGameState(state);
        const expanded = addWaiterToService({
          ...snapshot,
          cash: Math.max(0, state.cash - cost),
        });
        const newCount = expanded.service.waitersOwned;
        const event: PendingAnalyticsEvent = {
          id: `ev_waiter_t${state.tour}_c${state.cityIndex}_${newCount}`,
          name: 'waiter_hired',
          props: {
            tour: state.tour,
            cityIndex: state.cityIndex,
            waitersOwned: newCount,
            cost,
          },
        };
        const nextPendingAnalytics = appendPendingEvent(
          expanded.pendingAnalytics,
          event,
        );
        const finalState: GameState = {
          ...expanded,
          pendingAnalytics: nextPendingAnalytics,
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        };

        set({
          cash: finalState.cash,
          service: finalState.service,
          pendingAnalytics: nextPendingAnalytics,
          quests: recordReachedQuest(finalState),
          stalledSec: 0,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();

        return { ok: true, cost, newCount };
      },

      prioritizeOrder: (orderId: string): PrioritizeOrderResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const snapshot = pickGameState(state);
        const { nextState, result } = prioritizeOrderPure(snapshot, orderId);
        if (!result.ok) return result;

        set({
          service: nextState.service,
          pendingAnalytics: nextState.pendingAnalytics,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        return result;
      },

      collectTips: (
        tableIndex: number,
        tipIds: string[],
      ): CollectTipsResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return {
            collectedCount: 0,
            cashAwarded: 0,
            exactAmount: 0,
            claimedIds: [],
            reason: 'save_load_error',
          };
        }
        const snapshot = pickGameState(state);
        const { nextState, result } = collectTipsPure(
          snapshot,
          tableIndex,
          tipIds,
        );
        if (result.collectedCount <= 0) return result;

        set({
          cash: nextState.cash,
          cashLedgerRemainder: nextState.cashLedgerRemainder,
          runLifetimeCash: nextState.runLifetimeCash,
          lifetimeCash: nextState.lifetimeCash,
          service: nextState.service,
          pendingAnalytics: nextState.pendingAnalytics,
          quests: recordReachedQuest(nextState),
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return result;
      },

      beginOfferAd: (
        offerId: string,
        nowMs: number = Date.now(),
      ): OfferActionResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const { nextState, result } = beginOfferAdPure(
          pickGameState(state),
          offerId,
          nowMs,
        );
        if (!result.ok) return result;
        set({
          service: nextState.service,
          pendingAnalytics: nextState.pendingAnalytics,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        return result;
      },

      cancelOfferAd: (offerId: string): OfferActionResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const { nextState, result } = cancelOfferAdPure(
          pickGameState(state),
          offerId,
        );
        if (!result.ok) return result;
        set({ service: nextState.service });
        return result;
      },

      dismissOffer: (offerId: string): OfferActionResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const { nextState, result } = dismissOfferPure(
          pickGameState(state),
          offerId,
        );
        if (!result.ok) return result;
        set({
          service: nextState.service,
          pendingAnalytics: nextState.pendingAnalytics,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        return result;
      },

      claimOffer: (
        offerId: string,
        nowMs: number = Date.now(),
      ): OfferActionResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const { nextState, result } = claimOfferPure(
          pickGameState(state),
          offerId,
          nowMs,
        );
        if (!result.ok) return result;

        set({
          adBoostEndsAt: nextState.adBoostEndsAt,
          cash: nextState.cash,
          runLifetimeCash: nextState.runLifetimeCash,
          lifetimeCash: nextState.lifetimeCash,
          service: nextState.service,
          pendingAnalytics: nextState.pendingAnalytics,
          quests: recordReachedQuest(nextState),
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return result;
      },

      upgradeMastery: (nodeId: MasteryNodeId): MasteryUpgradeResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return {
            ok: false,
            nodeId,
            newTier: state.mastery.nodes[nodeId] ?? 0,
            pointsSpent: 0,
            reason: 'save_load_error',
          };
        }
        const { mastery, result } = applyMasteryUpgrade(state.mastery, nodeId);
        if (!result.ok) return result;

        const event: PendingAnalyticsEvent = {
          id: `ev_mastery_upg_${nodeId}_t${result.newTier}_${state.mastery.availablePoints}`,
          name: 'mastery_upgraded',
          props: {
            nodeId,
            newTier: result.newTier,
            pointsSpent: result.pointsSpent,
          },
        };
        const nextPendingAnalytics = appendPendingEvent(
          state.pendingAnalytics,
          event,
        );

        set({
          mastery,
          pendingAnalytics: nextPendingAnalytics,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return result;
      },

      resetMastery: (): MasteryResetResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, pointsRefunded: 0, reason: 'save_load_error' };
        }
        const { mastery, result } = applyMasteryReset(state);
        if (!result.ok) return result;

        const event: PendingAnalyticsEvent = {
          id: `ev_mastery_reset_t${state.tour}_c${state.cityIndex}`,
          name: 'mastery_reset',
          props: {
            tour: state.tour,
            cityIndex: state.cityIndex,
            pointsRefunded: result.pointsRefunded,
          },
        };
        const nextPendingAnalytics = appendPendingEvent(
          state.pendingAnalytics,
          event,
        );

        set({
          mastery,
          pendingAnalytics: nextPendingAnalytics,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return result;
      },

      recordCrateRatesViewed: (crateType: CrateType): void => {
        const state = get();
        if (isLoadLocked(state)) return;
        const preview = getCrateOddsPreview(
          state,
          crateType,
          state.regionDecision,
          Date.now(),
        );
        const event: PendingAnalyticsEvent = {
          id: `ev_crate_rates_${crateType}_${Math.floor(state.service.activeTimeSec * 10)}`,
          name: 'crate_rates_view',
          props: {
            crateType,
            pityCount: preview.pityCount,
            guaranteed: preview.isGuaranteedEpicNow,
            showDiamondButton: preview.showDiamondButton,
          },
        };
        set({
          pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
        });
      },

      openCrate: (
        crateType: CrateType,
        payment: CratePaymentMethod,
        options?: {
          transactionId?: string;
          nowMs?: number;
          regionDecision?: RegionComplianceDecision;
        },
      ): CrateOpenResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const nowMs = options?.nowMs ?? Date.now();
        const decision = options?.regionDecision ?? state.regionDecision;
        const txId =
          options?.transactionId ??
          `crate_${crateType}_${payment}_${Math.floor(nowMs)}_${state.collection.recentCrateTxs.length + 1}`;

        const snapshot = pickGameState(state);
        const { nextState, result } = openCratePure(
          snapshot,
          crateType,
          payment,
          decision,
          nowMs,
          txId,
        );

        if (nextState !== snapshot) {
          set({
            diamonds: nextState.diamonds,
            rngState: nextState.rngState,
            collection: nextState.collection,
            pendingAnalytics: nextState.pendingAnalytics,
            lastInteractionAtSec: state.totalPlayTimeSec,
          });
          void flushSave();
        }
        return result;
      },

      equipItem: (itemId: CollectionItemId): boolean => {
        const state = get();
        if (isLoadLocked(state)) return false;
        const { collection, ok } = equipCollectionItemPure(
          state.collection,
          itemId,
        );
        if (!ok) return false;
        const event: PendingAnalyticsEvent = {
          id: `ev_equip_${itemId}_${Math.floor(state.service.activeTimeSec * 10)}`,
          name: 'item_equipped',
          props: { itemId },
        };
        set({
          collection,
          pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return true;
      },

      unequipSlot: (slot: CollectionSlot): boolean => {
        const state = get();
        if (isLoadLocked(state)) return false;
        const { collection, ok } = unequipCollectionSlotPure(
          state.collection,
          slot,
        );
        if (!ok) return false;
        set({
          collection,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();
        return true;
      },

      travelToNextCity: (
        nowMs: number = Date.now(),
        contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
      ): TravelResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const snapshot = pickGameState(state);
        // Preserve any reached-but-unclaimed quest before local reset!
        const preservedQuests = recordReachedQuest(snapshot);
        const { nextState, result } = travelToNextCityPure(
          { ...snapshot, quests: preservedQuests },
          nowMs,
          contentConfig,
        );
        if (!result.ok) return result;

        const finalQuests = recordReachedQuest(nextState);
        set({
          ...nextState,
          quests: finalQuests,
        });
        void flushSave();
        return result;
      },

      startSecondTour: (
        nowMs: number = Date.now(),
        contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
      ): TravelResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { ok: false, reason: 'save_load_error' };
        }
        const snapshot = pickGameState(state);
        const preservedQuests = recordReachedQuest(snapshot);
        const { nextState, result } = startSecondTourPure(
          { ...snapshot, quests: preservedQuests },
          nowMs,
          contentConfig,
        );
        if (!result.ok) return result;

        const finalQuests = recordReachedQuest(nextState);
        set({
          ...nextState,
          quests: finalQuests,
        });
        void flushSave();
        return result;
      },

      claimQuest: (): QuestClaimResult | null => {
        const state = get();
        if (isLoadLocked(state)) return null;

        const snapshot = pickGameState(state);
        const progress = getQuestProgress(snapshot);
        if (!progress.quest || !progress.isComplete) return null;

        const { id, rewardDiamonds, repeatable } = progress.quest;
        const nextQuestState = repeatable
          ? {
              ...state.quests,
              completedQuestIds: [...state.quests.completedQuestIds, id],
              reachedQuestIds: state.quests.reachedQuestIds.filter(
                (qId) => qId !== id,
              ),
              repeatablePrestigeRewardsClaimed:
                state.quests.repeatablePrestigeRewardsClaimed + 1,
            }
          : {
              ...state.quests,
              currentQuestIndex: Math.min(
                state.quests.currentQuestIndex + 1,
                QUESTS.length,
              ),
              completedQuestIds: [...state.quests.completedQuestIds, id],
              reachedQuestIds: state.quests.reachedQuestIds.filter(
                (qId) => qId !== id,
              ),
            };

        const event: PendingAnalyticsEvent = {
          id: `ev_quest_claim_${id}`,
          name: 'quest_claimed',
          props: { questId: id, rewardDiamonds },
        };
        const updatedSnapshot: GameState = {
          ...snapshot,
          diamonds: state.diamonds + rewardDiamonds,
          quests: nextQuestState,
          pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
          lastInteractionAtSec: state.totalPlayTimeSec,
        };

        const finalQuests = recordReachedQuest(updatedSnapshot);
        set({
          diamonds: updatedSnapshot.diamonds,
          quests: finalQuests,
          pendingAnalytics: updatedSnapshot.pendingAnalytics,
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();

        return { questId: id, diamondsAwarded: rewardDiamonds };
      },

      calculateOffline: (nowMs: number = Date.now()): OfflineSummary | null => {
        const state = get();
        if (isLoadLocked(state)) return null;
        if (!Number.isFinite(nowMs) || nowMs <= 0) {
          return state.pendingOffline;
        }

        let nextClockAnomalyCount = state.clockAnomalyCount;
        const wentBackwards =
          nowMs < state.lastWallClockAt - CLOCK_BACKWARD_TOLERANCE_MS ||
          nowMs < state.lastActiveAt - CLOCK_BACKWARD_TOLERANCE_MS;
        const extremeForward =
          nowMs - state.lastActiveAt > CLOCK_EXTREME_FORWARD_MS;

        if (wentBackwards || extremeForward) {
          nextClockAnomalyCount += 1;
        }

        if (nowMs <= state.lastActiveAt) {
          if (
            nextClockAnomalyCount !== state.clockAnomalyCount ||
            nowMs !== state.lastWallClockAt
          ) {
            set({
              lastWallClockAt: nowMs,
              clockAnomalyCount: nextClockAnomalyCount,
            });
          }
          return state.pendingOffline;
        }

        const snapshot = pickGameState(state);
        const elapsedSec = (nowMs - state.lastActiveAt) / 1_000;

        if (state.pendingOffline !== null) {
          const updatedPending = accumulateOfflineSummary(
            snapshot,
            state.pendingOffline,
            nowMs,
          );
          set({
            pendingOffline: updatedPending,
            lastActiveAt: nowMs,
            lastWallClockAt: nowMs,
            clockAnomalyCount: nextClockAnomalyCount,
          });
          void flushSave();
          return updatedPending;
        }

        if (elapsedSec < MIN_OFFLINE_MODAL_SEC) {
          const silentCash = computeOfflineCashForInterval(
            snapshot,
            state.lastActiveAt,
            elapsedSec,
          );
          if (silentCash > 0) {
            set({
              cash: state.cash + silentCash,
              runLifetimeCash: state.runLifetimeCash + silentCash,
              lifetimeCash: state.lifetimeCash + silentCash,
              lastActiveAt: nowMs,
              lastWallClockAt: nowMs,
              clockAnomalyCount: nextClockAnomalyCount,
            });
          } else {
            set({
              lastActiveAt: nowMs,
              lastWallClockAt: nowMs,
              clockAnomalyCount: nextClockAnomalyCount,
            });
          }
          return null;
        }

        const summary = calculateOfflineEarnings(snapshot, nowMs);
        if (!summary) {
          set({
            lastActiveAt: nowMs,
            lastWallClockAt: nowMs,
            clockAnomalyCount: nextClockAnomalyCount,
          });
          return null;
        }

        set({
          pendingOffline: summary,
          lastActiveAt: nowMs,
          lastWallClockAt: nowMs,
          clockAnomalyCount: nextClockAnomalyCount,
        });
        void flushSave();
        return summary;
      },

      applyOffline: (doubled: boolean, claimId?: string): number => {
        const state = get();
        if (isLoadLocked(state)) return 0;

        const pending = state.pendingOffline;
        if (!pending) return 0;
        if (claimId !== undefined && pending.claimId !== claimId) return 0;
        if (state.claimedOfflineIds.includes(pending.claimId)) {
          set({ pendingOffline: null });
          void flushSave();
          return 0;
        }

        const awarded =
          doubled && pending.adDoubledAvailable
            ? pending.baseEarned + pending.adBonusCash
            : pending.baseEarned;

        const nextClaimedIds = appendCapped(
          state.claimedOfflineIds,
          pending.claimId,
          MAX_CLAIMED_OFFLINE_HISTORY,
        );
        const event: PendingAnalyticsEvent = {
          id: `ev_offline_claim_${pending.claimId}`,
          name: 'offline_claimed',
          props: {
            claimId: pending.claimId,
            doubled: Boolean(doubled && pending.adDoubledAvailable),
            cashAwarded: awarded,
            creditedSec: Math.floor(pending.creditedSec),
          },
        };

        const snapshot = pickGameState(state);
        const nextState: GameState = {
          ...snapshot,
          cash: state.cash + awarded,
          runLifetimeCash: state.runLifetimeCash + awarded,
          lifetimeCash: state.lifetimeCash + awarded,
          pendingOffline: null,
          claimedOfflineIds: nextClaimedIds,
          pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
          lastInteractionAtSec: state.totalPlayTimeSec,
        };

        set({
          cash: nextState.cash,
          runLifetimeCash: nextState.runLifetimeCash,
          lifetimeCash: nextState.lifetimeCash,
          pendingOffline: null,
          claimedOfflineIds: nextClaimedIds,
          pendingAnalytics: nextState.pendingAnalytics,
          quests: recordReachedQuest(nextState),
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
        void flushSave();

        return awarded;
      },

      grantPurchase: (
        productId: IAPProductId,
        nowMs: number = Date.now(),
        transactionId?: string,
      ): GrantPurchaseResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { granted: false, reason: 'save_load_error' };
        }
        const product = IAP_PRODUCT_MAP[productId];
        if (!product) {
          return { granted: false, reason: 'unknown_product' };
        }

        if (
          transactionId &&
          state.processedTransactionIds.includes(transactionId)
        ) {
          return { granted: true, alreadyGranted: true };
        }

        const prevCount = state.purchasedProducts[productId] ?? 0;
        if (product.oneTime && prevCount >= 1) {
          return { granted: false, reason: 'already_purchased' };
        }

        const safeNow = Math.max(nowMs, state.lastActiveAt);

        if (productId === 'starter_pack') {
          if (state.starterPack.purchased) {
            return { granted: false, reason: 'already_purchased' };
          }
          if (!state.starterPack.offered) {
            return { granted: false, reason: 'starter_pack_not_offered' };
          }
          if (
            state.starterPack.expiresAt !== null &&
            safeNow >= state.starterPack.expiresAt
          ) {
            return { granted: false, reason: 'starter_pack_expired' };
          }
        }

        const snapshot = pickGameState(state);
        let addedCash = 0;
        if (product.timeWarpSec && product.timeWarpSec > 0) {
          addedCash = Math.floor(
            getRevenueEstimate(snapshot, safeNow).permanentR *
              product.timeWarpSec,
          );
        }

        let nextAdBoostEndsAt = state.adBoostEndsAt;
        if (product.boostSec && product.boostSec > 0) {
          const base = Math.max(state.adBoostEndsAt, safeNow);
          nextAdBoostEndsAt = Math.min(
            base + product.boostSec * 1_000,
            safeNow + AD_BOOST_MAX_SEC * 1_000,
          );
        }

        const effectiveTxId =
          transactionId ??
          `tx_${productId}_${Math.floor(safeNow)}_${prevCount + 1}`;
        const nextProcessedTx = appendCapped(
          state.processedTransactionIds,
          effectiveTxId,
          MAX_PROCESSED_TX_HISTORY,
        );
        const purchaseEvent: PendingAnalyticsEvent = {
          id: `ev_purchase_${effectiveTxId}`,
          name: 'purchase_completed',
          props: {
            transactionId: effectiveTxId,
            productId,
            priceTRY: product.priceTRY,
            isMock: true,
          },
        };

        set({
          cash: state.cash + addedCash,
          runLifetimeCash: state.runLifetimeCash + addedCash,
          lifetimeCash: state.lifetimeCash + addedCash,
          diamonds: state.diamonds + (product.diamonds ?? 0),
          adBoostEndsAt: nextAdBoostEndsAt,
          removeAds: state.removeAds || Boolean(product.removesAds),
          starterPack:
            productId === 'starter_pack'
              ? {
                  ...state.starterPack,
                  offered: true,
                  purchased: true,
                  modalVisible: false,
                }
              : state.starterPack,
          purchasedProducts: {
            ...state.purchasedProducts,
            [productId]: prevCount + 1,
          },
          processedTransactionIds: nextProcessedTx,
          pendingAnalytics: appendPendingEvent(
            state.pendingAnalytics,
            purchaseEvent,
          ),
          lastInteractionAtSec: state.totalPlayTimeSec,
          lastActiveAt: safeNow,
          lastWallClockAt: nowMs,
        });
        void flushSave();
        return { granted: true };
      },

      adReward: (
        kind: AdRewardKind,
        nowMs: number = Date.now(),
        claimId?: string,
      ): AdRewardResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { granted: false, reason: 'save_load_error' };
        }

        if (kind === 'offline_x2') {
          if (!state.pendingOffline) {
            return { granted: false, reason: 'no_pending_offline' };
          }
          if (
            claimId !== undefined &&
            state.pendingOffline.claimId !== claimId
          ) {
            return { granted: false, reason: 'claim_changed' };
          }
          const cashAwarded = get().applyOffline(
            true,
            state.pendingOffline.claimId,
          );
          if (cashAwarded <= 0) {
            return { granted: false, reason: 'already_claimed' };
          }
          return { granted: true, cashAwarded };
        }

        // First 60 active seconds are strictly closed to all ad offers (73 §4)
        if (state.totalPlayTimeSec < AD_GLOBAL_SILENCE_SEC) {
          return { granted: false, reason: 'locked_first_60s' };
        }

        // 'offer_man', 'income_boost_x2' and legacy 'customer_rush' are all verified-visitor rewards:
        // they route ONLY to the active, started courtyard visitor. No visitor => no reward.
        const activeOffer = state.service.activeOffer;
        const targetOfferId = claimId ?? activeOffer?.offerId;
        if (!targetOfferId || !activeOffer || activeOffer.offerId !== targetOfferId) {
          return { granted: false, reason: 'no_active_offer' };
        }
        if (
          kind === 'income_boost_x2' &&
          activeOffer.rewardKind !== 'income_boost_x2'
        ) {
          return { granted: false, reason: 'offer_kind_mismatch' };
        }
        const claimRes = get().claimOffer(targetOfferId, nowMs);
        if (!claimRes.ok) {
          return {
            granted: false,
            reason:
              claimRes.reason === 'offer_expired' ||
              claimRes.reason === 'already_claimed' ||
              claimRes.reason === 'offer_not_started' ||
              claimRes.reason === 'boost_active' ||
              claimRes.reason === 'save_load_error'
                ? claimRes.reason
                : 'no_active_offer',
          };
        }
        if (claimRes.boostEndsAt !== undefined) {
          return {
            granted: true,
            boostEndsAt: claimRes.boostEndsAt,
            addedBoostSec: claimRes.addedBoostSec,
          };
        }
        return { granted: true, cashAwarded: claimRes.cashAwarded };
      },

      diamondSpend: (
        itemId: DiamondItemId,
        nowMs: number = Date.now(),
      ): DiamondSpendResult => {
        const state = get();
        if (isLoadLocked(state)) {
          return { success: false, reason: 'save_load_error' };
        }
        const safeNow = Math.max(nowMs, state.lastActiveAt);
        const snapshot = pickGameState(state);
        const check = canDiamondSpend(snapshot, itemId);
        if (!check.ok) {
          return { success: false, reason: check.reason };
        }

        const item = DIAMOND_SHOP_MAP[itemId];

        if (
          itemId === 'time_warp_10m' ||
          itemId === 'time_warp_1h' ||
          itemId === 'time_warp_4h'
        ) {
          const cashAwarded = getTimeWarpRewardCash(
            snapshot,
            item.warpDurationSec ?? 0,
          );
          const event: PendingAnalyticsEvent = {
            id: `ev_warp_${itemId}_${Math.floor(safeNow)}_${state.diamonds}`,
            name: 'time_warp_purchased',
            props: {
              itemId,
              costDiamonds: item.costDiamonds,
              cashAwarded,
            },
          };
          const nextState: GameState = {
            ...snapshot,
            diamonds: state.diamonds - item.costDiamonds,
            cash: state.cash + cashAwarded,
            runLifetimeCash: state.runLifetimeCash + cashAwarded,
            lifetimeCash: state.lifetimeCash + cashAwarded,
            pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
            lastInteractionAtSec: state.totalPlayTimeSec,
            lastActiveAt: safeNow,
            lastWallClockAt: nowMs,
          };
          set({
            diamonds: nextState.diamonds,
            cash: nextState.cash,
            runLifetimeCash: nextState.runLifetimeCash,
            lifetimeCash: nextState.lifetimeCash,
            pendingAnalytics: nextState.pendingAnalytics,
            quests: recordReachedQuest(nextState),
            lastInteractionAtSec: state.totalPlayTimeSec,
            lastActiveAt: safeNow,
            lastWallClockAt: nowMs,
          });
          void flushSave();
          return { success: true, cashAwarded };
        }

        if (itemId === 'permanent_x2') {
          const event: PendingAnalyticsEvent = {
            id: `ev_diamond_permanent_x2`,
            name: 'diamond_spent',
            props: { itemId, costDiamonds: item.costDiamonds },
          };
          set({
            diamonds: state.diamonds - item.costDiamonds,
            permanentX2: true,
            pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
            lastInteractionAtSec: state.totalPlayTimeSec,
            lastActiveAt: safeNow,
            lastWallClockAt: nowMs,
          });
          void flushSave();
          return { success: true };
        }

        // offline_cap_plus_2h
        const nextUpgrades = state.diamondOfflineCapUpgrades + 1;
        const newOfflineCapSec = getEffectiveOfflineCapSec({
          diamondOfflineCapUpgrades: nextUpgrades,
          firstTravelCapGranted: state.firstTravelCapGranted,
        });
        const event: PendingAnalyticsEvent = {
          id: `ev_diamond_cap_${nextUpgrades}`,
          name: 'diamond_spent',
          props: {
            itemId,
            costDiamonds: item.costDiamonds,
            newOfflineCapSec,
          },
        };
        set({
          diamonds: state.diamonds - item.costDiamonds,
          diamondOfflineCapUpgrades: nextUpgrades,
          offlineCapSec: newOfflineCapSec,
          pendingAnalytics: appendPendingEvent(state.pendingAnalytics, event),
          lastInteractionAtSec: state.totalPlayTimeSec,
          lastActiveAt: safeNow,
          lastWallClockAt: nowMs,
        });
        void flushSave();
        return { success: true, newOfflineCapSec };
      },

      setBuyMode: (mode: BuyMode): void => {
        if (isLoadLocked(get())) return;
        set({
          buyMode: mode,
          lastInteractionAtSec: get().totalPlayTimeSec,
        });
      },

      setRegionDecision: (decision: RegionComplianceDecision): void => {
        set({ regionDecision: decision });
      },

      setOfferAdReady: (ready: boolean): void => {
        set({ offerAdReady: ready });
      },

      startNewSession: (): void => {
        const state = get();
        if (isLoadLocked(state)) return;
        set({
          service: {
            ...state.service,
            offerPacing: {
              ...state.service.offerPacing,
              sessionShows: 0,
            },
          },
        });
      },

      recordInteraction: (): void => {
        if (isLoadLocked(get())) return;
        set({ lastInteractionAtSec: get().totalPlayTimeSec });
      },

      dismissStarterPackModal: (): void => {
        const state = get();
        if (isLoadLocked(state) || !state.starterPack.modalVisible) return;
        set({
          starterPack: { ...state.starterPack, modalVisible: false },
          lastInteractionAtSec: state.totalPlayTimeSec,
        });
      },

      drainPendingAnalytics: (): PendingAnalyticsEvent[] => {
        return [...get().pendingAnalytics];
      },

      ackPendingAnalytics: (ids: string[]): void => {
        if (ids.length === 0 || isLoadLocked(get())) return;
        const idSet = new Set(ids);
        const current = get().pendingAnalytics;
        const remaining = current.filter((ev) => !idSet.has(ev.id));
        if (remaining.length !== current.length) {
          // Explicit ack: bypass the eviction guard of the local `set`.
          useGameStore.setState({ pendingAnalytics: remaining });
          void flushSave();
        }
      },

      retryLoad: async (): Promise<void> => {
        try {
          await useGameStore.persist.rehydrate();
        } catch {
          // loadErrorListener already set loadError and locked writes.
        }
        const currentLoadError = getLastLoadError();
        if (useGameStore.getState().loadError !== currentLoadError) {
          useGameStore.setState({ loadError: currentLoadError });
        }
        if (currentLoadError === null) {
          guardedPersistStorage.unlockAfterHydration();
          reconcileRuntimeWithDisk();
        }
      },

      clearSaveError: (): void => {
        clearLastSaveError();
        set({ saveError: null });
      },

      tick: (dtMs: number, nowMs: number = Date.now()): void => {
        const state = get();
        if (isLoadLocked(state)) return;
        const current = pickGameState(state);
        const vis = courtyardVisibility;
        const next = stepGameState(current, dtMs, nowMs, {
          offerVisible: vis.drawable && vis.offerEligible,
        });
        if (next !== current) {
          set(next);
        }
      },

      resetGame: (nowMs: number = Date.now()): void => {
        if (isLoadLocked(get())) return;
        clearLastSaveError();
        txRuntime.clear(); // a new game is a new transaction id space
        set({ ...createInitialGameState(nowMs), m1: createDefaultM1State() });
        void flushSave();
      },
      };
    },
    {
      name: STORAGE_KEY,
      version: GAME_STATE_VERSION,
      storage: guardedPersistStorage,
      migrate: (persistedState: unknown, _fromVersion: number) => {
        return sanitizeGameState(persistedState);
      },
      partialize: (state) => {
        return stripTransientFieldsForDisk(pickGameState(state));
      },
      merge: (persistedState, currentState) => {
        if (!persistedState) {
          return {
            ...currentState,
            loadError: getLastLoadError(),
            saveError: getLastSaveError(),
          };
        }
        const sanitized = sanitizeGameState(persistedState);
        return {
          ...currentState,
          ...sanitized,
          // Preserve live runtime compliance/ad readiness injected before hydration if any
          regionDecision: currentState.regionDecision,
          offerAdReady: currentState.offerAdReady,
          loadError: null,
          saveError: getLastSaveError(),
        };
      },
      onRehydrateStorage: () => (_state, error) => {
        if (error || getLastLoadError() !== null) {
          const msg =
            getLastLoadError() ??
            (error instanceof Error ? error.message : 'Kayıt yüklenemedi');
          if (useGameStore.getState().loadError !== msg) {
            useGameStore.setState({ loadError: msg });
          }
          return;
        }
        if (useGameStore.getState().loadError !== null) {
          useGameStore.setState({ loadError: null });
        }
        guardedPersistStorage.unlockAfterHydration();
      },
    },
  ),
);

guardedPersistStorage.setErrorListener((err) => {
  if (useGameStore.getState().saveError !== err) {
    useGameStore.setState({ saveError: err });
  }
});

guardedPersistStorage.setLoadErrorListener((err) => {
  if (useGameStore.getState().loadError !== err) {
    useGameStore.setState({ loadError: err });
  }
});

// ---------------------------------------------------------------------------
// Durable Flush-Confirmed Wrappers (Success ONLY after flushSave)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// M1 v4 transaction layer: one id, one mutation, one result, one event set.
// ---------------------------------------------------------------------------

interface TxRuntime {
  status: TxStatus;
  seq: number;
  error: string | null;
}
const txRuntime = new Map<string, TxRuntime>();
const TX_RUNTIME_CAP = 300;

function m1Of(state: GameState): M1PersistedState {
  return state.m1 ?? createDefaultM1State();
}

function rememberRuntime(txId: string, rt: TxRuntime): void {
  txRuntime.delete(txId);
  txRuntime.set(txId, rt);
  if (txRuntime.size > TX_RUNTIME_CAP) {
    for (const [k, v] of txRuntime) {
      if (v.status === 'verified' || v.status === 'rejected') {
        txRuntime.delete(k);
        if (txRuntime.size <= TX_RUNTIME_CAP) break;
      }
    }
  }
}

/** Status of a transaction id: runtime state, else `verified` if it was loaded from disk, else `null`. */
export function getTxStatus(txId: string): TxStatus | null {
  const rt = txRuntime.get(txId);
  if (rt) return rt.status;
  return m1Of(useGameStore.getState()).txLog.some((t) => t.id === txId) ? 'verified' : null;
}

function reconcileRuntimeWithDisk(): void {
  const log = m1Of(useGameStore.getState()).txLog;
  for (const [id, rt] of [...txRuntime]) {
    if (rt.status === 'pending' || rt.status === 'uncertain') {
      if (log.some((t) => t.id === id)) rememberRuntime(id, { ...rt, status: 'verified', error: null });
      else txRuntime.delete(id); // disk does not contain it: it was never applied
    }
  }
}

function isDurable(f: { ok: boolean; persistedSeq?: number }, seq: number): boolean {
  return f.ok && (f.persistedSeq ?? 0) >= seq;
}

async function diskHasTx(txId: string): Promise<boolean> {
  try {
    const raw = await guardedPersistStorage.readDisk(STORAGE_KEY);
    if (raw === null) return false;
    const parsed = JSON.parse(raw) as { state?: { m1?: { txLog?: { id?: unknown }[] } } };
    return Boolean(parsed.state?.m1?.txLog?.some((t) => t.id === txId));
  } catch {
    return false;
  }
}

/**
 * Re-verifies a pending/uncertain transaction under the SAME id. Never repeats the mutation:
 * forces the (identical) pending bytes out and/or proves the id is on disk.
 */
export async function reconcileTx(txId: string): Promise<TxStatus | null> {
  const rt = txRuntime.get(txId);
  if (!rt) return getTxStatus(txId);
  if (rt.status === 'verified' || rt.status === 'rejected') return rt.status;
  const f = await flushSave();
  if (isDurable(f, rt.seq) || (await diskHasTx(txId))) {
    rememberRuntime(txId, { ...rt, status: 'verified', error: null });
    return 'verified';
  }
  rememberRuntime(txId, { ...rt, status: 'uncertain', error: f.error ?? 'save_unconfirmed' });
  return 'uncertain';
}

export interface CommitSpec<T> {
  txId: string;
  kind: TxKind;
  /**
   * Runs the synchronous store action. `applied=false` means nothing changed (-> `rejected`).
   * `crate` attaches the crate record to `m1.lastCrate` in the same state version.
   */
  apply: () => {
    applied: boolean;
    result: T;
    reason?: string;
    crate?: LastCrateOutcome['record'];
  };
}

/**
 * Applies a mutation exactly once for `txId`, writes the ledger row (+ event ids) in the same state
 * version, then reports success ONLY after `flushSave` confirms that exact version on disk.
 */
export async function commitDurable<T>(spec: CommitSpec<T>): Promise<DurableOutcome<T>> {
  const { txId, kind } = spec;
  const base = { txId, result: null as T | null, repeated: false };
  const st0 = useGameStore.getState();
  if (isLoadLocked(st0)) {
    return {
      ...base,
      status: 'rejected',
      saved: false,
      error: st0.loadError ?? 'save_load_error',
      reconcilable: false,
    };
  }
  const known = txRuntime.get(txId);
  const persisted = m1Of(st0).txLog.some((t) => t.id === txId);
  if (known || persisted) {
    if (known?.status === 'pending') {
      return { ...base, status: 'pending', saved: false, error: null, reconcilable: false, repeated: true };
    }
    if (known?.status === 'uncertain') {
      const status = (await reconcileTx(txId)) ?? 'uncertain';
      return {
        ...base,
        status,
        saved: status === 'verified',
        error: status === 'verified' ? null : (txRuntime.get(txId)?.error ?? 'save_unconfirmed'),
        reconcilable: status !== 'verified',
        repeated: true,
      };
    }
    if (known?.status !== 'rejected') {
      return { ...base, status: 'verified', saved: true, error: null, reconcilable: false, repeated: true };
    }
  }

  const eventsBefore = new Set(st0.pendingAnalytics.map((e) => e.id));
  const cashBefore = st0.cash;
  const diamondsBefore = st0.diamonds;
  const out = spec.apply();
  if (!out.applied) {
    rememberRuntime(txId, { status: 'rejected', seq: 0, error: out.reason ?? null });
    return {
      ...base,
      result: out.result,
      status: 'rejected',
      saved: false,
      error: out.reason ?? null,
      reconcilable: false,
    };
  }

  const st1 = useGameStore.getState();
  const m1 = m1Of(st1);
  const entry: TxLogEntry = {
    id: txId,
    kind,
    eventIds: st1.pendingAnalytics.filter((e) => !eventsBefore.has(e.id)).map((e) => e.id).slice(0, 20),
    atSec: st1.totalPlayTimeSec,
    cashDelta: st1.cash - cashBefore,
    diamondDelta: st1.diamonds - diamondsBefore,
  };
  const txLog = [...m1.txLog.filter((t) => t.id !== txId), entry];
  useGameStore.setState({
    m1: {
      ...m1,
      txLog: txLog.length > TX_LOG_CAP ? txLog.slice(txLog.length - TX_LOG_CAP) : txLog,
      lastCrate: out.crate ? { txId, record: out.crate, consumed: false } : m1.lastCrate,
    },
  });
  const seq = guardedPersistStorage.getWriteSeq();
  rememberRuntime(txId, { status: 'pending', seq, error: null });

  const f = await flushSave();
  if (isDurable(f, seq)) {
    rememberRuntime(txId, { status: 'verified', seq, error: null });
    return { ...base, result: out.result, status: 'verified', saved: true, error: null, reconcilable: false };
  }
  const error = f.error ?? 'save_unconfirmed';
  rememberRuntime(txId, { status: 'uncertain', seq, error });
  return { ...base, result: out.result, status: 'uncertain', saved: false, error, reconcilable: true };
}

let txCounter = 0;
function autoTxId(prefix: string, nowMs: number): string {
  txCounter += 1;
  return `${prefix}_${Math.floor(nowMs)}_${txCounter}`;
}

/** Durable IAP fulfillment keyed by the store transaction id (generated when absent). */
export async function grantPurchaseDurable(
  productId: IAPProductId,
  nowMs: number = Date.now(),
  transactionId?: string,
): Promise<GrantPurchaseResult & { saved: boolean; txId: string; status: TxStatus; error: string | null }> {
  const txId = transactionId ?? autoTxId(`iap_${productId}`, nowMs);
  const o = await commitDurable<GrantPurchaseResult>({
    txId,
    kind: 'purchase',
    apply: () => {
      const r = useGameStore.getState().grantPurchase(productId, nowMs, transactionId);
      return { applied: r.granted && r.alreadyGranted !== true, result: r, reason: r.reason };
    },
  });
  const r: GrantPurchaseResult = o.result ?? (o.repeated && o.status === 'verified'
    ? { granted: true, alreadyGranted: true }
    : { granted: false });
  return { ...r, saved: o.saved, txId, status: o.status, error: o.error };
}

/** Durable crate opening. `lastCrate` is written in the same version as payment, roll and pity. */
export async function openCrateDurable(
  crateType: CrateType,
  payment: CratePaymentMethod,
  options?: {
    transactionId?: string;
    nowMs?: number;
    regionDecision?: RegionComplianceDecision;
  },
): Promise<CrateOpenResult & { saved: boolean; txId: string; status: TxStatus; error: string | null }> {
  const nowMs = options?.nowMs ?? Date.now();
  const txId = options?.transactionId ?? autoTxId(`crate_${crateType}_${payment}`, nowMs);
  const o = await commitDurable<CrateOpenResult>({
    txId,
    kind: 'crate',
    apply: () => {
      const r = useGameStore.getState().openCrate(crateType, payment, { ...options, nowMs, transactionId: txId });
      return {
        applied: r.ok && r.alreadyProcessed !== true,
        result: r,
        reason: r.reason,
        crate: r.ok ? r.record : undefined,
      };
    },
  });
  let r: CrateOpenResult = o.result ?? { ok: false, reason: undefined };
  if (o.repeated && o.status !== 'rejected') {
    const rec =
      m1Of(useGameStore.getState()).lastCrate?.record ??
      useGameStore.getState().collection.recentCrateTxs.find((t) => t.transactionId === txId);
    r = { ok: true, alreadyProcessed: true, record: rec };
  }
  return { ...r, saved: o.saved, txId, status: o.status, error: o.error };
}

/** Durable Offer Man claim: one tx per offer id; a second call while pending/after verified is refused. */
export async function claimOfferDurable(
  offerId: string,
  nowMs: number = Date.now(),
): Promise<OfferActionResult & { saved: boolean; txId: string; status: TxStatus; error: string | null }> {
  const txId = `offer_claim:${offerId}`;
  const o = await commitDurable<OfferActionResult>({
    txId,
    kind: 'offer_claim',
    apply: () => {
      const r = useGameStore.getState().claimOffer(offerId, nowMs);
      return { applied: r.ok, result: r, reason: r.reason };
    },
  });
  const r: OfferActionResult = o.repeated
    ? { ok: false, offerId, reason: 'already_claimed' }
    : (o.result ?? { ok: false });
  return { ...r, saved: o.saved, txId, status: o.status, error: o.error };
}

/** Durable travel to next city. One tx per `(tour, city, totalTravels)`. */
export async function travelDurable(
  nowMs: number = Date.now(),
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): Promise<TravelResult & { saved: boolean; txId: string; status: TxStatus; error: string | null }> {
  const s = useGameStore.getState();
  const txId = `travel:t${s.tour}_c${s.cityIndex}_r${s.restaurantSize ?? 6}_n${s.totalTravels}`;
  const o = await commitDurable<TravelResult>({
    txId,
    kind: 'travel',
    apply: () => {
      const r = useGameStore.getState().travelToNextCity(nowMs, contentConfig);
      return { applied: r.ok, result: r, reason: r.reason };
    },
  });
  const r: TravelResult = o.repeated ? { ok: false } : (o.result ?? { ok: false });
  return { ...r, saved: o.saved, txId, status: o.status, error: o.error };
}

/** Durable mastery upgrade (tier-specific id so a repeated tap on the same tier is refused). */
export async function upgradeMasteryDurable(
  nodeId: MasteryNodeId,
): Promise<MasteryUpgradeResult & { saved: boolean; txId: string; status: TxStatus; error: string | null }> {
  const s = useGameStore.getState();
  const txId = `mastery:${nodeId}:${s.mastery.nodes[nodeId] ?? 0}:${s.mastery.totalPointsEarned}`;
  const o = await commitDurable<MasteryUpgradeResult>({
    txId,
    kind: 'mastery_upgrade',
    apply: () => {
      const r = useGameStore.getState().upgradeMastery(nodeId);
      return { applied: (r as { ok?: boolean }).ok === true, result: r };
    },
  });
  const r = (o.result ?? { ok: false }) as MasteryUpgradeResult;
  return { ...r, saved: o.saved, txId, status: o.status, error: o.error };
}

// ---- last crate outcome ---------------------------------------------------

/** Crate result applied but not yet acknowledged on screen (also after kill/reload). */
export function getPendingCrateOutcome(): { outcome: LastCrateOutcome; status: TxStatus | null } | null {
  const c = m1Of(useGameStore.getState()).lastCrate;
  if (!c || c.consumed) return null;
  return { outcome: c, status: getTxStatus(c.txId) };
}

/** Marks the outcome shown. Durable: resolves `true` only after the exact version is on disk. */
export async function consumeCrateOutcome(txId: string): Promise<boolean> {
  const st = useGameStore.getState();
  if (isLoadLocked(st)) return false;
  const m1 = m1Of(st);
  if (!m1.lastCrate || m1.lastCrate.txId !== txId) return false;
  if (m1.lastCrate.consumed) return true;
  useGameStore.setState({ m1: { ...m1, lastCrate: { ...m1.lastCrate, consumed: true } } });
  const seq = guardedPersistStorage.getWriteSeq();
  return isDurable(await flushSave(), seq);
}

// ---- persisted offer queue ------------------------------------------------

export function enqueueOffer(offerId: string, activeSec: number): boolean {
  const st = useGameStore.getState();
  if (isLoadLocked(st)) return false;
  const m1 = m1Of(st);
  if (m1.offerQueue.some((e) => e.offerId === offerId) || m1.offerQueue.length >= OFFER_QUEUE_CAP) return false;
  useGameStore.setState({
    m1: {
      ...m1,
      offerQueue: [...m1.offerQueue, { offerId, seq: m1.offerQueueSeq, queuedAtSec: activeSec }],
      offerQueueSeq: m1.offerQueueSeq + 1,
    },
  });
  return true;
}
export function peekOffer(): M1PersistedState['offerQueue'][number] | null {
  return m1Of(useGameStore.getState()).offerQueue[0] ?? null;
}
export function dequeueOffer(offerId: string): boolean {
  const st = useGameStore.getState();
  if (isLoadLocked(st)) return false;
  const m1 = m1Of(st);
  if (!m1.offerQueue.some((e) => e.offerId === offerId)) return false;
  useGameStore.setState({ m1: { ...m1, offerQueue: m1.offerQueue.filter((e) => e.offerId !== offerId) } });
  return true;
}

export function drainPendingAnalytics(): PendingAnalyticsEvent[] {
  return useGameStore.getState().drainPendingAnalytics();
}

export function ackPendingAnalytics(ids: string[]): void {
  useGameStore.getState().ackPendingAnalytics(ids);
}

export function retryLoad(): Promise<void> {
  return useGameStore.getState().retryLoad();
}

export function onAppForeground(
  nowMs: number = Date.now(),
): OfflineSummary | null {
  return useGameStore.getState().calculateOffline(nowMs);
}

export async function onAppBackground(
  nowMs: number = Date.now(),
): Promise<FlushResult> {
  const state = useGameStore.getState();
  if (isLoadLocked(state)) {
    return { ok: false, error: state.loadError ?? 'save_load_error' };
  }
  if (Number.isFinite(nowMs) && nowMs > 0) {
    const wentBackwards =
      nowMs < state.lastWallClockAt - CLOCK_BACKWARD_TOLERANCE_MS;
    useGameStore.setState({
      lastActiveAt: Math.max(nowMs, state.lastActiveAt),
      lastWallClockAt: nowMs,
      clockAnomalyCount: wentBackwards
        ? state.clockAnomalyCount + 1
        : state.clockAnomalyCount,
    });
  }
  return flushSave();
}
