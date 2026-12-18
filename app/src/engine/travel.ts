import { restaurantStage } from '../config/restaurants';
import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import { MAX_RECIPE_LEVEL, WORLD_CITIES } from '../config/world';
import type {
  CityIndex,
  ContentWaveConfig,
  GameState,
  PendingAnalyticsEvent,
  RecipeSlotState,
  SecondTourSummaryView,
  SlotIndex,
  TravelResult,
  TravelSummaryView,
} from '../store/types';
import { getEffectiveOfflineCapSec } from './offline';
import {
  bootstrapServiceAssignments,
  createInitialServiceState,
  toCalendarDate,
  withOutboxEvent,
} from './service';

/** Creates fresh 6 recipe slots for a new city (slot 0 at level 1 free, slots 1..5 locked). */
export function createInitialCityRecipes(): readonly [
  RecipeSlotState,
  RecipeSlotState,
  RecipeSlotState,
  RecipeSlotState,
  RecipeSlotState,
  RecipeSlotState,
] {
  return [
    { slotIndex: 0, level: 1, valueFloor: 0 },
    { slotIndex: 1, level: 0, valueFloor: 0 },
    { slotIndex: 2, level: 0, valueFloor: 0 },
    { slotIndex: 3, level: 0, valueFloor: 0 },
    { slotIndex: 4, level: 0, valueFloor: 0 },
    { slotIndex: 5, level: 0, valueFloor: 0 },
  ];
}

/** Counts how many recipes in the current city have reached level 25 (0..6). */
export function getCompletedRecipeCount(
  recipes: readonly RecipeSlotState[],
): number {
  let count = 0;
  for (const r of recipes) {
    if (r.level >= MAX_RECIPE_LEVEL) count += 1;
  }
  return count;
}

/** Computes summary of losses, preservations, and eligibility for traveling to the next city. */
export function getTravelLossSummary(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): TravelSummaryView {
  const completed = getCompletedRecipeCount(state.recipes);
  const stage = restaurantStage(state.cityIndex, state.restaurantSize);
  const nextIndex = stage.next !== null ? state.cityIndex :
    state.cityIndex < 5 ? ((state.cityIndex + 1) as CityIndex) : null;
  const nextCity = nextIndex !== null ? WORLD_CITIES[nextIndex] : null;
  const isNextCityComingSoon =
    stage.next === null && nextIndex !== null && nextIndex > contentConfig.maxPlayableCityIndex;

  const activeTips = state.service.activeTips.filter(
    (tip) => tip.expiresAtSec > state.service.activeTimeSec,
  );
  const willLoseTipCash = Math.floor(
    activeTips.reduce((acc, tip) => acc + tip.amount, 0),
  );

  let reason: TravelSummaryView['reason'];
  if (nextIndex === null) {
    reason = 'final_city_reached';
  } else if (isNextCityComingSoon) {
    reason = 'wave_locked_coming_soon';
  } else if (completed < stage.count) {
    reason = 'recipes_incomplete';
  } else if (state.pendingOffline !== null) {
    reason = 'pending_offline_unclaimed';
  } else if (state.service.activeOffer?.watching) {
    reason = 'offer_ad_in_progress';
  }

  return {
    canTravel: reason === undefined,
    reason,
    nextCityIndex: nextIndex,
    nextCityDisplayName: stage.nextName ?? nextCity?.displayName ?? null,
    isNextCityComingSoon,
    willResetCash: state.cash,
    willLoseTipCount: activeTips.length,
    willLoseTipCash,
    willResetTables: state.service.tablesOwned,
    willResetChefs: state.service.chefsOwned,
    willResetWaiters: state.service.waitersOwned,
    willGrantFirstTravelCapBonus: stage.next === null && !state.firstTravelCapGranted,
    hasPendingOffline: state.pendingOffline !== null,
    pendingOfflineBaseCash: state.pendingOffline?.baseEarned ?? 0,
  };
}

/** Convenience boolean check for traveling to the next city. */
export function canTravelNextCity(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): boolean {
  return getTravelLossSummary(state, contentConfig).canTravel;
}

/** Computes confirmation summary & eligibility for starting Tour 2 from São Paulo 6/6. */
export function getSecondTourSummary(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): SecondTourSummaryView {
  const completed = getCompletedRecipeCount(state.recipes);
  const isComingSoon = contentConfig.maxPlayableTour < 2;
  const activeTips = state.service.activeTips.filter(
    (tip) => tip.expiresAtSec > state.service.activeTimeSec,
  );
  const willLoseTipCash = Math.floor(
    activeTips.reduce((acc, tip) => acc + tip.amount, 0),
  );

  let reason: SecondTourSummaryView['reason'];
  if (state.tour >= 2) {
    reason = 'already_tour_2';
  } else if (state.cityIndex !== 5) {
    reason = 'not_final_city';
  } else if (isComingSoon) {
    reason = 'wave_locked_coming_soon';
  } else if (completed < 6) {
    reason = 'recipes_incomplete';
  } else if (state.pendingOffline !== null) {
    reason = 'pending_offline_unclaimed';
  } else if (state.service.activeOffer?.watching) {
    reason = 'offer_ad_in_progress';
  }

  return {
    canStart: reason === undefined,
    reason,
    isComingSoon,
    priceMultiplierText: 'Yerel fiyatlar ×2',
    durationMultiplierText: 'Pişirme ve taşıma süreleri ×1,15',
    willLoseTipCount: activeTips.length,
    willLoseTipCash,
  };
}

/** Convenience boolean check for starting Tour 2. */
export function canStartSecondTour(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): boolean {
  return getSecondTourSummary(state, contentConfig).canStart;
}

/**
 * Purely executes travel to the next city (`cityIndex + 1`).
 * - Blocks when Wave 1 gates the next city (`wave_locked_coming_soon`).
 * - Blocks if `pendingOffline !== null` or an Offer Man ad is currently playing.
 * - Resets local cash, recipes, tables/chefs/waiters, orders, tips, active offer; auto-starts service.
 * - Grants free `+2h` offline cap on the very first travel (never repeated).
 */
export function travelToNextCityPure(
  state: GameState,
  nowMs: number,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): { nextState: GameState; result: TravelResult } {
  const summary = getTravelLossSummary(state, contentConfig);
  if (!summary.canTravel || summary.nextCityIndex === null) {
    return {
      nextState: state,
      result: { ok: false, reason: summary.reason },
    };
  }

  const newCityIndex = summary.nextCityIndex;
  const safeNow = Math.max(nowMs, state.lastActiveAt);
  const stage = restaurantStage(state.cityIndex, state.restaurantSize);
  const changingCity = stage.next === null;
  const grantingFirstCap = changingCity && !state.firstTravelCapGranted;

  const freshService = createInitialServiceState({
    tablesOwned: 1,
    chefsOwned: 1,
    waitersOwned: 1,
    serviceStarted: true,
    activeTimeSec: state.service.activeTimeSec,
    dailyDate: toCalendarDate(safeNow),
    offerPacing: { ...state.service.offerPacing },
    nextOfferSeq: state.service.nextOfferSeq,
  });

  const event: PendingAnalyticsEvent = {
    id: `ev_travel_t${state.tour}_c${newCityIndex}_${state.totalTravels + 1}`,
    name: 'city_traveled',
    props: {
      tour: state.tour,
      fromCityIndex: state.cityIndex,
      toCityIndex: newCityIndex,
      totalTravels: state.totalTravels + 1,
      firstTravelCapGranted: grantingFirstCap,
    },
  };

  const tentative: GameState = {
    ...state,
    cityIndex: newCityIndex,
    restaurantSize: stage.next ?? 2,
    totalTravels: state.totalTravels + Number(changingCity),
    cash: 0,
    cashLedgerRemainder: 0,
    runLifetimeCash: 0,
    cityDeliveries: changingCity ? 0 : state.cityDeliveries,
    recipes: createInitialCityRecipes(),
    service: {
      ...freshService,
      deliveryLog: state.service.deliveryLog ?? [],
      nextDeliverySeq: state.service.nextDeliverySeq ?? 1,
    },
    timeWarpUnlocked: changingCity || state.timeWarpUnlocked,
    firstTravelCapGranted: changingCity || state.firstTravelCapGranted,
    stalledSec: 0,
    lastInteractionAtSec: state.totalPlayTimeSec,
    lastActiveAt: safeNow,
    lastWallClockAt: nowMs,
    ...(changingCity ? withOutboxEvent(state, event) : {}),
  };

  const withCap: GameState = {
    ...tentative,
    offlineCapSec: getEffectiveOfflineCapSec(tentative),
  };

  const bootstrapped = bootstrapServiceAssignments(withCap);
  return {
    nextState: bootstrapped,
    result: {
      ok: true,
      newCityIndex,
      newTour: state.tour,
      firstTravelCapGranted: grantingFirstCap,
    },
  };
}

/**
 * Purely starts Tour 2 from São Paulo 6/6 back to İstanbul (`tour: 2, cityIndex: 0`).
 * Preserves mastery, collection, keys, pity, entitlements, diamonds, and lifetime stats.
 */
export function startSecondTourPure(
  state: GameState,
  nowMs: number,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): { nextState: GameState; result: TravelResult } {
  const summary = getSecondTourSummary(state, contentConfig);
  if (!summary.canStart) {
    return {
      nextState: state,
      result: { ok: false, reason: summary.reason },
    };
  }

  const safeNow = Math.max(nowMs, state.lastActiveAt);
  const freshService = createInitialServiceState({
    tablesOwned: 1,
    chefsOwned: 1,
    waitersOwned: 1,
    serviceStarted: true,
    activeTimeSec: state.service.activeTimeSec,
    dailyDate: toCalendarDate(safeNow),
    offerPacing: { ...state.service.offerPacing },
    nextOfferSeq: state.service.nextOfferSeq,
  });

  const event: PendingAnalyticsEvent = {
    id: `ev_second_tour_${state.totalTravels + 1}`,
    name: 'second_tour_started',
    props: {
      totalTravels: state.totalTravels + 1,
    },
  };

  const tentative: GameState = {
    ...state,
    tour: 2,
    cityIndex: 0,
    restaurantSize: 2,
    totalTravels: state.totalTravels + 1,
    cash: 0,
    cashLedgerRemainder: 0,
    runLifetimeCash: 0,
    cityDeliveries: 0,
    recipes: createInitialCityRecipes(),
    service: {
      ...freshService,
      deliveryLog: state.service.deliveryLog ?? [],
      nextDeliverySeq: state.service.nextDeliverySeq ?? 1,
    },
    timeWarpUnlocked: true,
    stalledSec: 0,
    lastInteractionAtSec: state.totalPlayTimeSec,
    lastActiveAt: safeNow,
    lastWallClockAt: nowMs,
    ...withOutboxEvent(state, event),
  };

  return {
    nextState: bootstrapServiceAssignments(tentative),
    result: {
      ok: true,
      newCityIndex: 0,
      newTour: 2,
      firstTravelCapGranted: false,
    },
  };
}

/** Convenience helper for validating a slot index at runtime. */
export function isValidSlotIndex(value: number): value is SlotIndex {
  return Number.isInteger(value) && value >= 0 && value <= 5;
}
