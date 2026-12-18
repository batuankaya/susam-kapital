import {
  COLLECTION_ITEM_MAP,
  COLLECTION_ITEMS,
  MAX_ITEM_COPIES,
} from '../config/collection';
import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import { MASTERY_NODES } from '../config/mastery';
import { AD_BOOST_ADD_SEC, DIAMOND_SHOP_ITEMS, IAP_PRODUCTS } from '../config/shop';
import {
  MAX_CHEFS,
  MAX_RECIPE_LEVEL,
  MAX_TABLES,
  MAX_WAITERS,
  OFFER_ARRIVE_SEC,
  OFFER_TAPPABLE_SEC,
  OFFER_LEAVE_SEC,
  OFFER_WAIT_DURATION_SEC,
  SEATS_PER_TABLE,
  SLOT_INDICES,
  WORLD_CITIES,
  getRecipeConfig,
  getWorldCity,
} from '../config/world';
import type {
  AtlasPetPart,
  CollectionItemId,
  CollectionSlot,
  ContentWaveConfig,
  CrateOddsPreview,
  GameState,
  HudView,
  MasteryNodeId,
  MasteryResetPreview,
  RecipeBuyPreview,
  RegionComplianceDecision,
  RoomChefView,
  RoomOfferManView,
  RoomPetView,
  RoomReadyPlateView,
  RoomRecipeSlotView,
  RoomSeatView,
  RoomTableTipGroup,
  RoomTableView,
  RoomThemeId,
  RoomView,
  RoomWaiterView,
  SecondTourSummaryView,
  SlotIndex,
  TravelSummaryView,
} from '../store/types';
import {
  getCrateOddsPreview,
  getItemEffectiveBonus,
} from './collection';
import {
  canDiamondSpend,
  getAggregateBonuses,
  getChefCost,
  getEffectiveDurations,
  getExpansionDeltaR,
  getRecipeBuyPreview,
  getRecipeEffectiveValue,
  getRecipeUnlockCost,
  getRevenueEstimate,
  getTableCost,
  getTimeWarpRewardCash,
  getWaiterCost,
  isRecipeUnlockPrerequisiteMet,
  isTimeWarpUnlocked,
} from './economy';
import {
  canResetMastery,
  canUpgradeMasteryNode,
  getMasteryResetKey,
  getMasterySpentPoints,
  getNextMasteryTierCost,
} from './mastery';
import {
  getAdBoostRemainingSec,
  getSafeNowMs,
  getBoostAddableSec,
  getEffectiveOfflineCapSec,
  getStarterPackRemainingSec,
  isStarterPackActive,
} from './offline';
import { getQuestProgress } from './quests';
import { getEligiblePriorityOrderIds, type DeliveryRecord } from './service';
import {
  getCompletedRecipeCount,
  getSecondTourSummary,
  getTravelLossSummary,
} from './travel';

const EPS = 1e-9;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function stageProgress(
  activeTimeSec: number,
  startedAtSec: number | null,
  endsAtSec: number | null,
): number {
  if (startedAtSec === null || endsAtSec === null) return 0;
  const dur = endsAtSec - startedAtSec;
  if (dur <= EPS) return 1;
  return clamp01((activeTimeSec - startedAtSec) / dur);
}

/** Resolves the room visual theme, falling back to `'shared_fallback'` if city art isn't in this wave. */
export function resolveRoomTheme(
  cityIndex: GameState['cityIndex'],
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): { roomTheme: RoomThemeId; usesFallbackRoom: boolean } {
  const dedicated = getWorldCity(cityIndex).roomTheme;
  if (contentConfig.availableRoomThemes.includes(dedicated)) {
    return { roomTheme: dedicated, usesFallbackRoom: false };
  }
  return { roomTheme: 'shared_fallback', usesFallbackRoom: true };
}

function buildWearableKeys(
  role: 'chef' | 'waiter',
  state: GameState,
): { hat: string | null; apron: string | null; shoes: string | null } {
  const eq = state.collection.equipped;
  const hatPart = eq.hat ? COLLECTION_ITEM_MAP[eq.hat].atlasPart : null;
  const apronPart = eq.apron ? COLLECTION_ITEM_MAP[eq.apron].atlasPart : null;
  const shoesPart = eq.shoes ? COLLECTION_ITEM_MAP[eq.shoes].atlasPart : null;
  return {
    hat: hatPart ? `${role}.hat.${hatPart}` : null,
    apron: apronPart ? `${role}.apron.${apronPart}` : null,
    shoes: shoesPart ? `${role}.shoes.${shoesPart}` : null,
  };
}

/**
 * Canonical pure selector producing the read-only `RoomView` for Neon-2 (`app/src/room`).
 * All animation progress values are derived solely from engine active timestamps (`activeTimeSec`).
 */
export function selectRoomView(
  state: GameState,
  _nowMs: number = state.lastActiveAt,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): RoomView {
  const svc = state.service;
  const t = svc.activeTimeSec;
  const { roomTheme, usesFallbackRoom } = resolveRoomTheme(
    state.cityIndex,
    contentConfig,
  );

  const eligiblePriorityIds = getEligiblePriorityOrderIds(state);
  const eligiblePrioritySet = new Set(eligiblePriorityIds);
  const orderById = new Map(svc.orders.map((o) => [o.id, o]));

  // 1. Six recipe slots
  const recipes = SLOT_INDICES.map((slotIndex): RoomRecipeSlotView => {
    const slotState = state.recipes[slotIndex];
    const cfg = getRecipeConfig(state.cityIndex, slotIndex);
    const unlocked = slotState.level > 0;
    const unlockCost = unlocked
      ? 0
      : getRecipeUnlockCost(slotIndex, state.cityIndex, state.tour);
    const canUnlockNow =
      !unlocked && slotIndex < (state.restaurantSize ?? 6) &&
      isRecipeUnlockPrerequisiteMet(state.recipes, slotIndex) &&
      state.cash >= unlockCost;
    return {
      slotIndex,
      recipeId: cfg.id,
      iconKey: cfg.iconKey,
      name: cfg.name,
      level: slotState.level,
      machines: slotState.machines,
      unlocked,
      maxed: slotState.level >= MAX_RECIPE_LEVEL,
      unlockCost,
      canUnlockNow,
      canUpgrade: unlocked && slotIndex < (state.restaurantSize ?? 6) &&
        getRecipeBuyPreview(state, slotIndex, 'x1').canAfford,
    };
  }) as unknown as RoomView['recipes'];

  // 2. Group active unexpired tips per table (Neon-2 renders one touch target per table)
  const tipsByTable = new Map<number, typeof svc.activeTips>();
  for (const tip of svc.activeTips) {
    if (tip.expiresAtSec <= t + EPS) continue;
    const list = tipsByTable.get(tip.tableIndex) ?? [];
    list.push(tip);
    tipsByTable.set(tip.tableIndex, list);
  }

  // 3. Four 2-seat tables
  const tables: RoomTableView[] = [];
  for (let tableIndex = 0; tableIndex < MAX_TABLES; tableIndex++) {
    const unlocked = tableIndex < svc.tablesOwned;
    const isNextUnlockable = tableIndex === svc.tablesOwned;
    const unlockCost = unlocked
      ? 0
      : getTableCost(tableIndex, state.cityIndex, state.tour);
    const canAffordUnlock = isNextUnlockable && state.cash >= unlockCost;

    const seatViews: RoomSeatView[] = [];
    for (let seatIndex = 0; seatIndex < SEATS_PER_TABLE; seatIndex++) {
      const seat = svc.seats.find(
        (s) => s.tableIndex === tableIndex && s.seatIndex === seatIndex,
      );
      const order = seat?.orderId ? orderById.get(seat.orderId) ?? null : null;
      const recipeCfg =
        order !== null
          ? getRecipeConfig(state.cityIndex, order.slotIndex)
          : null;

      const eatenRecipeId =
        seat?.status === 'eating' ? seat.eatenRecipeId ?? null : null;
      const eatenIsPerfect =
        seat?.status === 'eating' ? Boolean(seat.eatenIsPerfect) : false;
      const eatenSlot =
        eatenRecipeId !== null ? Number(eatenRecipeId.split(':')[1]) : -1;
      const eatenIconKey =
        eatenSlot >= 0 && eatenSlot <= 5
          ? getRecipeConfig(state.cityIndex, eatenSlot as SlotIndex)?.iconKey ??
            null
          : null;

      seatViews.push({
        seatId: seat?.seatId ?? `t${tableIndex}_s${seatIndex}`,
        tableIndex,
        seatIndex,
        unlocked,
        status: seat?.status ?? 'locked',
        customerSeed: seat?.customerSeed ?? tableIndex * 2 + seatIndex + 1,
        orderId: order?.id ?? null,
        orderStatus: order?.status ?? null,
        recipeId: order?.recipeId ?? eatenRecipeId,
        recipeIconKey: recipeCfg?.iconKey ?? eatenIconKey,
        isPerfect: order?.isPerfect ?? eatenIsPerfect,
        isPrioritized: order?.isPrioritized ?? false,
        canPrioritize: order !== null && eligiblePrioritySet.has(order.id),
        eatingStartedAtSec: seat?.eatingStartedAtSec ?? null,
        eatingEndsAtSec: seat?.eatingEndsAtSec ?? null,
        eatingProgress:
          seat?.status === 'eating'
            ? stageProgress(t, seat.eatingStartedAtSec, seat.eatingEndsAtSec)
            : 0,
      });
    }

    const tableTips = tipsByTable.get(tableIndex);
    let tipGroup: RoomTableTipGroup | null = null;
    if (tableTips && tableTips.length > 0) {
      let totalAmount = 0;
      let earliestExpiresAtSec = Number.POSITIVE_INFINITY;
      for (const tip of tableTips) {
        totalAmount += tip.amount;
        if (tip.expiresAtSec < earliestExpiresAtSec) {
          earliestExpiresAtSec = tip.expiresAtSec;
        }
      }
      tipGroup = {
        tableIndex,
        tipIds: tableTips.map((tip) => tip.id),
        tipCount: tableTips.length,
        totalAmount,
        minRemainingSec: Math.max(0, earliestExpiresAtSec - t),
        earliestExpiresAtSec,
        tips: tableTips.map((tip) => ({
          id: tip.id,
          amount: tip.amount,
          expiresAtSec: tip.expiresAtSec,
        })),
      };
    }

    tables.push({
      tableIndex,
      unlocked,
      unlockCost,
      canAffordUnlock,
      seats: [seatViews[0], seatViews[1]] as const,
      tipGroup,
    });
  }

  // 4. Shared chefs
  const chefWearables = buildWearableKeys('chef', state);
  const chefs: RoomChefView[] = svc.chefs.map((chef) => {
    const recipeCfg =
      chef.slotIndex !== null
        ? getRecipeConfig(state.cityIndex, chef.slotIndex)
        : null;
    return {
      id: chef.id,
      index: chef.index,
      hireOrder: chef.hireOrder,
      status: chef.status,
      orderId: chef.orderId,
      slotIndex: chef.slotIndex,
      recipeId: recipeCfg?.id ?? null,
      recipeIconKey: recipeCfg?.iconKey ?? null,
      stageStartedAtSec: chef.stageStartedAtSec,
      stageEndsAtSec: chef.stageEndsAtSec,
      progress:
        chef.status === 'cooking'
          ? stageProgress(t, chef.stageStartedAtSec, chef.stageEndsAtSec)
          : 0,
      wearables: chefWearables,
    };
  });

  // 5. Waiters
  const waiterWearables = buildWearableKeys('waiter', state);
  const waiters: RoomWaiterView[] = svc.waiters.map((waiter) => {
    const order = waiter.orderId ? orderById.get(waiter.orderId) ?? null : null;
    const recipeCfg =
      waiter.slotIndex !== null
        ? getRecipeConfig(state.cityIndex, waiter.slotIndex)
        : null;
    return {
      id: waiter.id,
      index: waiter.index,
      hireOrder: waiter.hireOrder,
      status: waiter.status,
      orderId: waiter.orderId,
      tableIndex: waiter.tableIndex,
      seatIndex: waiter.seatIndex,
      slotIndex: waiter.slotIndex,
      recipeId: recipeCfg?.id ?? null,
      recipeIconKey: recipeCfg?.iconKey ?? null,
      isPerfect: order?.isPerfect ?? false,
      readyAtSec: order ? (order.readyAtSec ?? null) : null,
      stageStartedAtSec: waiter.stageStartedAtSec,
      stageEndsAtSec: waiter.stageEndsAtSec,
      progress:
        waiter.status === 'carrying' || waiter.status === 'returning'
          ? stageProgress(t, waiter.stageStartedAtSec, waiter.stageEndsAtSec)
          : 0,
      wearables: waiterWearables,
    };
  });

  // 6. Equipped pet (follows waiter_0)
  const equippedPetId = state.collection.equipped.pet;
  const pet: RoomPetView | null = equippedPetId
    ? {
        itemId: equippedPetId,
        atlasKey: COLLECTION_ITEM_MAP[equippedPetId].atlasPart as AtlasPetPart,
        followsWaiterId: 'waiter_0',
      }
    : null;

  // 7. Ready shelf plates
  const readyShelf: RoomReadyPlateView[] = svc.orders
    .filter((o) => o.status === 'ready')
    .sort((a, b) => {
      const ra = a.readyAtSec ?? a.createdAtSec;
      const rb = b.readyAtSec ?? b.createdAtSec;
      if (Math.abs(ra - rb) > EPS) return ra - rb;
      return a.seq - b.seq;
    })
    .map((o, shelfIndex) => {
      const cfg = getRecipeConfig(state.cityIndex, o.slotIndex);
      return {
        orderId: o.id,
        seq: o.seq,
        slotIndex: o.slotIndex,
        recipeId: o.recipeId,
        iconKey: cfg.iconKey,
        isPerfect: o.isPerfect,
        readyAtSec: o.readyAtSec ?? o.createdAtSec,
        shelfIndex,
      };
    });

  // 8. Offer Man animation phase derived strictly from activeTimeSec
  let offerMan: RoomOfferManView | null = null;
  if (svc.activeOffer) {
    const o = svc.activeOffer;
    const elapsed = Math.max(0, t - o.spawnedAtSec);
    const remainingSec = Math.max(0, o.expiresAtSec - t);
    let phase: RoomOfferManView['phase'];
    let phaseProgress: number;
    if (elapsed < OFFER_ARRIVE_SEC) {
      phase = 'arriving';
      phaseProgress = clamp01(elapsed / OFFER_ARRIVE_SEC);
    } else if (remainingSec > OFFER_LEAVE_SEC || o.watching) {
      phase = 'waving';
      const waveDur = Math.max(
        1,
        OFFER_WAIT_DURATION_SEC - OFFER_ARRIVE_SEC - OFFER_LEAVE_SEC,
      );
      phaseProgress = clamp01((elapsed - OFFER_ARRIVE_SEC) / waveDur);
    } else {
      phase = 'leaving';
      phaseProgress = clamp01(1 - remainingSec / OFFER_LEAVE_SEC);
    }
    offerMan = {
      offerId: o.offerId,
      rewardKind: o.rewardKind ?? 'cash',
      ...(o.rewardKind === 'income_boost_x2'
        ? { boostSec: o.boostSec ?? AD_BOOST_ADD_SEC }
        : {}),
      rewardCash: o.rewardKind === 'income_boost_x2' ? 0 : o.rewardCash,
      spawnedAtSec: o.spawnedAtSec,
      expiresAtSec: o.expiresAtSec,
      remainingSec,
      watching: o.watching,
      phase,
      phaseProgress,
      freeWithRemoveAds: state.removeAds,
      tappable: !o.watching && elapsed < OFFER_TAPPABLE_SEC - 1e-9,
    };
  }

  return {
    activeTimeSec: t,
    tour: state.tour,
    cityIndex: state.cityIndex,
    restaurantSize: state.restaurantSize,
    roomTheme,
    usesFallbackRoom,
    localTrimTheme: roomTheme,
    serviceStarted: svc.serviceStarted,
    needsStartCta: !svc.serviceStarted,
    recipes,
    tables: tables as unknown as RoomView['tables'],
    chefs,
    waiters: state.restaurantSize === 2 ? waiters.filter(w => w.status !== 'idle') : waiters,
    pet,
    readyShelf,
    priority: {
      activeOrderId: svc.prioritizedOrderId,
      cooldownRemainingSec: Math.max(0, svc.priorityCooldownEndsAtSec - t),
      cooldownEndsAtSec: svc.priorityCooldownEndsAtSec,
      canPrioritizeAny: eligiblePriorityIds.length > 0,
      eligibleOrderIds: eligiblePriorityIds,
    },
    offerMan,
  };
}

/** Shared HUD selector for Neon-3. */
export function selectHudView(
  state: GameState,
  rawNowMs: number = state.lastActiveAt,
): HudView {
  const nowMs = getSafeNowMs(state, rawNowMs);
  const rev = getRevenueEstimate(state, nowMs);
  const city = getWorldCity(state.cityIndex);
  const quest = getQuestProgress(state);
  return {
    cash: state.cash,
    diamonds: state.diamonds,
    permanentR: rev.permanentR,
    effectiveR: rev.effectiveR,
    tour: state.tour,
    cityIndex: state.cityIndex,
    cityDisplayName: city.displayName,
    cityShortName: `${city.city}, ${city.district}`,
    completedRecipesCount: getCompletedRecipeCount(state.recipes),
    totalRecipesCount: state.restaurantSize ?? 6,
    bottleneck: rev.bottleneck,
    bottleneckLabel: rev.bottleneckLabel,
    adBoostRemainingSec: getAdBoostRemainingSec(state, nowMs),
    hasPendingOffline: state.pendingOffline !== null,
    hasCompletedQuest: quest.isComplete,
    copperKeys: state.collection.copperKeys,
    ciniKeys: state.collection.ciniKeys,
    availableMasteryPoints: state.mastery.availablePoints,
  };
}

/** Standlar (Recipes) panel view model for Neon-3. */
export interface StandsSlotItemView {
  slotIndex: SlotIndex;
  recipeId: string;
  name: string;
  iconKey: string;
  level: number;
  maxLevel: 25;
  unlocked: boolean;
  maxed: boolean;
  valueFloor: number;
  currentV: number;
  preview: RecipeBuyPreview;
}

export interface StandsView {
  cityDisplayName: string;
  buyMode: GameState['buyMode'];
  completedCount: number;
  slots: readonly StandsSlotItemView[];
}

export function selectStandsView(state: GameState): StandsView {
  const city = getWorldCity(state.cityIndex);
  const slots = SLOT_INDICES.slice(0, state.restaurantSize ?? 6).map((slotIndex): StandsSlotItemView => {
    const slotState = state.recipes[slotIndex];
    const cfg = getRecipeConfig(state.cityIndex, slotIndex);
    return {
      slotIndex,
      recipeId: cfg.id,
      name: cfg.name,
      iconKey: cfg.iconKey,
      level: slotState.level,
      maxLevel: 25,
      unlocked: slotState.level > 0,
      maxed: slotState.level >= MAX_RECIPE_LEVEL,
      valueFloor: slotState.valueFloor,
      currentV: getRecipeEffectiveValue(slotState),
      preview: getRecipeBuyPreview(state, slotIndex, state.buyMode),
    };
  });
  return {
    cityDisplayName: city.displayName,
    buyMode: state.buyMode,
    completedCount: getCompletedRecipeCount(state.recipes),
    slots,
  };
}

/** Salon (Tables) panel view model for Neon-3. */
export interface HallView {
  tablesOwned: number;
  maxTables: 4;
  seatsTotal: number;
  turnoverSec: number;
  nextTableCost: number | null;
  canAffordNextTable: boolean;
  nextTableDeltaR: number;
  bottleneck: ReturnType<typeof getRevenueEstimate>['bottleneck'];
  bottleneckLabel: string;
  priorityCooldownRemainingSec: number;
  activeTipsCount: number;
}

export function selectHallView(state: GameState): HallView {
  const bonuses = getAggregateBonuses(state);
  const durations = getEffectiveDurations(state.tour, bonuses);
  const rev = getRevenueEstimate(state);
  const isMax = state.service.tablesOwned >= MAX_TABLES;
  const nextTableCost = isMax
    ? null
    : getTableCost(state.service.tablesOwned, state.cityIndex, state.tour);
  const activeTipsCount = state.service.activeTips.filter(
    (tip) => tip.expiresAtSec > state.service.activeTimeSec + EPS,
  ).length;

  return {
    tablesOwned: state.service.tablesOwned,
    maxTables: 4,
    seatsTotal: state.service.tablesOwned * SEATS_PER_TABLE,
    turnoverSec: durations.turnoverSec,
    nextTableCost,
    canAffordNextTable: nextTableCost !== null && state.cash >= nextTableCost,
    nextTableDeltaR: isMax ? 0 : getExpansionDeltaR(state, 'table'),
    bottleneck: rev.bottleneck,
    bottleneckLabel: rev.bottleneckLabel,
    priorityCooldownRemainingSec: Math.max(
      0,
      state.service.priorityCooldownEndsAtSec - state.service.activeTimeSec,
    ),
    activeTipsCount,
  };
}

/** Ekip (Chefs & Waiters) panel view model for Neon-3. */
export interface TeamView {
  chefsOwned: number;
  maxChefs: 4;
  cookSec: number;
  nextChefCost: number | null;
  canAffordNextChef: boolean;
  nextChefDeltaR: number;
  waitersOwned: number;
  maxWaiters: 4;
  carrySec: number;
  returnSec: number;
  nextWaiterCost: number | null;
  canAffordNextWaiter: boolean;
  nextWaiterDeltaR: number;
  bottleneck: ReturnType<typeof getRevenueEstimate>['bottleneck'];
  bottleneckLabel: string;
}

export function selectTeamView(state: GameState): TeamView {
  const bonuses = getAggregateBonuses(state);
  const durations = getEffectiveDurations(state.tour, bonuses);
  const rev = getRevenueEstimate(state);

  const chefMax = state.service.chefsOwned >= MAX_CHEFS;
  const nextChefCost = chefMax
    ? null
    : getChefCost(state.service.chefsOwned, state.cityIndex, state.tour);

  const waiterMax = state.restaurantSize === 2 || state.service.waitersOwned >= MAX_WAITERS;
  const nextWaiterCost = waiterMax
    ? null
    : getWaiterCost(state.service.waitersOwned, state.cityIndex, state.tour);

  return {
    chefsOwned: state.service.chefsOwned,
    maxChefs: 4,
    cookSec: durations.cookSec,
    nextChefCost,
    canAffordNextChef: nextChefCost !== null && state.cash >= nextChefCost,
    nextChefDeltaR: chefMax ? 0 : getExpansionDeltaR(state, 'chef'),
    waitersOwned: state.restaurantSize === 2 ? 0 : state.service.waitersOwned,
    maxWaiters: 4,
    carrySec: durations.carrySec,
    returnSec: durations.returnSec,
    nextWaiterCost,
    canAffordNextWaiter:
      nextWaiterCost !== null && state.cash >= nextWaiterCost,
    nextWaiterDeltaR: waiterMax ? 0 : getExpansionDeltaR(state, 'waiter'),
    bottleneck: rev.bottleneck,
    bottleneckLabel: rev.bottleneckLabel,
  };
}

/** Dünya (World route, travel, second tour & mastery tree) view model for Neon-3. */
export interface WorldStopView {
  cityIndex: GameState['cityIndex'];
  country: string;
  city: string;
  district: string;
  displayName: string;
  roomDescription: string;
  isCurrent: boolean;
  isVisited: boolean;
  isComingSoon: boolean;
  recipeNames: readonly string[];
}

export interface MasteryNodeView {
  id: MasteryNodeId;
  branch: 'kitchen' | 'hall' | 'trade';
  title: string;
  description: string;
  tier: number;
  maxTier: 3;
  nextCost: number | null;
  canUpgrade: boolean;
  lockedReason?: string;
  currentBonus: number;
  nextBonus: number;
}

export interface WorldView {
  tour: GameState['tour'];
  cityIndex: GameState['cityIndex'];
  completedRecipesCount: number;
  totalRecipesCount: number;
  stops: readonly WorldStopView[];
  travelSummary: TravelSummaryView;
  secondTourSummary: SecondTourSummaryView;
  mastery: {
    availablePoints: number;
    spentPoints: number;
    totalEarned: number;
    maxPoints: 36;
    nodes: readonly MasteryNodeView[];
    resetPreview: MasteryResetPreview;
  };
}

export function selectWorldView(
  state: GameState,
  contentConfig: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): WorldView {
  const stops: WorldStopView[] = WORLD_CITIES.map((c) => ({
    cityIndex: c.index,
    country: c.country,
    city: c.city,
    district: c.district,
    displayName: c.displayName,
    roomDescription: c.roomDescription,
    isCurrent: c.index === state.cityIndex,
    isVisited: state.tour >= 2 || c.index < state.cityIndex,
    isComingSoon: c.index > contentConfig.maxPlayableCityIndex,
    recipeNames: c.recipes.map((r) => r.name),
  }));

  const currentBonuses = getAggregateBonuses(state);
  const currentPermanentR = getRevenueEstimate(state).permanentR;
  const zeroMasteryState: GameState = {
    ...state,
    mastery: {
      ...state.mastery,
      nodes: {
        kitchen_speed: 0,
        kitchen_perfect: 0,
        hall_waiter_speed: 0,
        hall_turnover_speed: 0,
        trade_sales: 0,
        trade_offline: 0,
      },
    },
  };
  const afterResetBonuses = getAggregateBonuses(zeroMasteryState);
  const afterResetPermanentR = getRevenueEstimate(zeroMasteryState).permanentR;
  const resetCheck = canResetMastery(state);
  const resetKey = getMasteryResetKey(state.tour, state.cityIndex);

  const nodes: MasteryNodeView[] = MASTERY_NODES.map((cfg) => {
    const tier = state.mastery.nodes[cfg.id] ?? 0;
    const check = canUpgradeMasteryNode(state.mastery, cfg.id);
    return {
      id: cfg.id,
      branch: cfg.branch,
      title: cfg.title,
      description: cfg.description,
      tier,
      maxTier: cfg.maxTier,
      nextCost: getNextMasteryTierCost(state.mastery, cfg.id),
      canUpgrade: check.ok,
      lockedReason: check.reason,
      currentBonus: tier * cfg.bonusPerTier,
      nextBonus: Math.min(cfg.maxTier, tier + 1) * cfg.bonusPerTier,
    };
  });

  return {
    tour: state.tour,
    cityIndex: state.cityIndex,
    completedRecipesCount: getCompletedRecipeCount(state.recipes),
    totalRecipesCount: state.restaurantSize ?? 6,
    stops,
    travelSummary: getTravelLossSummary(state, contentConfig),
    secondTourSummary: getSecondTourSummary(state, contentConfig),
    mastery: {
      availablePoints: state.mastery.availablePoints,
      spentPoints: getMasterySpentPoints(state.mastery),
      totalEarned: state.mastery.totalPointsEarned,
      maxPoints: 36,
      nodes,
      resetPreview: {
        canReset: resetCheck.ok,
        reason: resetCheck.reason,
        resetUsedForCurrentStop: Boolean(state.mastery.resetUsedKeys[resetKey]),
        spentPoints: resetCheck.spentPoints,
        currentBonuses,
        afterResetBonuses,
        currentPermanentR,
        afterResetPermanentR,
      },
    },
  };
}

/** Koleksiyon (Kasalar, Gardırop, Pet) view model for Neon-3. */
export interface CollectionItemView {
  id: CollectionItemId;
  name: string;
  slot: CollectionSlot;
  rarity: 'common' | 'rare' | 'epic';
  iconKey: string;
  atlasPart: string;
  owned: boolean;
  copies: number;
  maxCopies: 3;
  equipped: boolean;
  currentBonus: number;
  baseEffect: number;
}

export interface CollectionView {
  copperKeys: number;
  ciniKeys: number;
  nextCopperKeyInDeliveries: number;
  copperCrate: CrateOddsPreview;
  ciniCrate: CrateOddsPreview;
  equipped: GameState['collection']['equipped'];
  items: readonly CollectionItemView[];
}

export function selectCollectionView(
  state: GameState,
  regionDecision: RegionComplianceDecision = state.regionDecision,
  rawNowMs: number = state.lastActiveAt,
): CollectionView {
  const nowMs = getSafeNowMs(state, rawNowMs);
  const items: CollectionItemView[] = COLLECTION_ITEMS.map((cfg) => {
    const copies = state.collection.ownedItems[cfg.id]?.copies ?? 0;
    return {
      id: cfg.id,
      name: cfg.name,
      slot: cfg.slot,
      rarity: cfg.rarity,
      iconKey: cfg.iconKey,
      atlasPart: cfg.atlasPart,
      owned: copies > 0,
      copies,
      maxCopies: MAX_ITEM_COPIES as 3,
      equipped: state.collection.equipped[cfg.slot] === cfg.id,
      currentBonus: getItemEffectiveBonus(cfg.id, copies),
      baseEffect: cfg.baseEffect,
    };
  });

  return {
    copperKeys: state.collection.copperKeys,
    ciniKeys: state.collection.ciniKeys,
    nextCopperKeyInDeliveries: Math.max(
      0,
      state.collection.nextCopperKeyAtDelivery - state.totalDeliveries,
    ),
    copperCrate: getCrateOddsPreview(state, 'copper', regionDecision, nowMs),
    ciniCrate: getCrateOddsPreview(state, 'cini', regionDecision, nowMs),
    equipped: state.collection.equipped,
    items,
  };
}

/** Dükkân (Time warps, permanent upgrades, ad boost, IAPs) view model for Neon-3. */
export interface DiamondShopRowView {
  id: GameState['buyMode'] extends never ? never : (typeof DIAMOND_SHOP_ITEMS)[number]['id'];
  title: string;
  description: string;
  costDiamonds: number;
  canBuy: boolean;
  reason?: string;
  warpPayoutCash?: number;
  remainingDiamondsAfter: number;
}

export interface ShopView {
  diamonds: number;
  permanentR: number;
  timeWarpUnlocked: boolean;
  offlineCapSec: number;
  adBoostRemainingSec: number;
  adBoostAddableSec: number;
  starterPackActive: boolean;
  starterPackRemainingSec: number;
  diamondItems: readonly DiamondShopRowView[];
  iapProducts: typeof IAP_PRODUCTS;
  removeAds: boolean;
  permanentX2: boolean;
}

export function selectShopView(
  state: GameState,
  rawNowMs: number = state.lastActiveAt,
): ShopView {
  const nowMs = getSafeNowMs(state, rawNowMs);
  const permanentR = getRevenueEstimate(state, nowMs).permanentR;
  const diamondItems: DiamondShopRowView[] = DIAMOND_SHOP_ITEMS.map((item) => {
    const check = canDiamondSpend(state, item.id);
    const warpPayoutCash = item.warpDurationSec
      ? getTimeWarpRewardCash(state, item.warpDurationSec)
      : undefined;
    return {
      id: item.id,
      title: item.title,
      description: item.description,
      costDiamonds: item.costDiamonds,
      canBuy: check.ok,
      reason: check.reason,
      warpPayoutCash,
      remainingDiamondsAfter: Math.max(0, state.diamonds - item.costDiamonds),
    };
  });

  return {
    diamonds: state.diamonds,
    permanentR,
    timeWarpUnlocked: isTimeWarpUnlocked(state),
    offlineCapSec: getEffectiveOfflineCapSec(state),
    adBoostRemainingSec: getAdBoostRemainingSec(state, nowMs),
    adBoostAddableSec: getBoostAddableSec(state, nowMs),
    starterPackActive: isStarterPackActive(state, nowMs),
    starterPackRemainingSec: getStarterPackRemainingSec(state, nowMs),
    diamondItems,
    iapProducts: IAP_PRODUCTS,
    removeAds: state.removeAds,
    permanentX2: state.permanentX2,
  };
}

/** Deliveries recorded after `afterSeq` (consumer-owned cursor). Visual only; never pays. */
export function selectRecentDeliveries(
  state: GameState,
  afterSeq: number,
): DeliveryRecord[] {
  const log = state.service.deliveryLog;
  if (!log) return [];
  return log.filter((d) => d.seq > afterSeq);
}
