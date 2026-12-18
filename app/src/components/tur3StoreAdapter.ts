/**
 * Tur 3 store adapter: GameState/GameStore (Neon-1 v3 sözleşmesi, store/types.ts) -> Tur3Snapshot + Tur3Actions.
 *
 * - `snapshotFromGameState` saf bir fonksiyondur (jest ile test edilir).
 * - `createStoreAdapter` yalnız bir "store benzeri" nesne ister ({getState, subscribe}); bu dosya
 *   useGameStore'u İÇE AKTARMAZ. Bağlama `Tur3StoreProvider.tsx` içinde yapılır.
 * - Para, teslim, bahşiş, kasa, ustalık ve taşınma mutasyonları yalnız store aksiyonlarında olur;
 *   burada hiçbir sayı üretilmez (güvence: para yalnız motordan).
 * - Başarı bildirimi (taşınma, kasa, ustalık sıfırlama) `flushSave()` ok dönmeden verilmez.
 */
import { shallow } from 'zustand/vanilla/shallow';
import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import { getAdBoostRemainingSec } from '../engine/offline';
import { evaluatePaidCrateEligibility } from '../engine/collection';
import { getRevenueEstimate } from '../engine/economy';
import { getMasteryResetKey } from '../engine/mastery';
import type {
  CollectionItemId,
  CollectionSlot as StoreCollectionSlot,
  ContentWaveConfig,
  FlushResult,
  GameState,
  GameStore,
  MasteryNodeId as StoreMasteryNodeId,
  PaidCrateBlockReason,
  SlotIndex,
} from '../store/types';
import type {
  ActionResult,
  BottleneckKind,
  CollectionSlot,
  CrateOpenOutcome,
  CrateType,
  CratePaymentMethod,
  MasteryNodeId,
  TimeWarpId,
  TimeWarpOutcome,
  RecipeSlot,
  Tur3Actions,
  Tur3Adapter,
  Tur3RecipeState,
  Tur3RegionPolicy,
  Tur3Snapshot,
} from './tur3Contract';

// ---------------------------------------------------------------------------
// Kimlik eşlemeleri (arayüz sözleşmesi <-> store sözleşmesi)
// ---------------------------------------------------------------------------

export const MASTERY_TO_STORE: Record<MasteryNodeId, StoreMasteryNodeId> = {
  kitchen_speed: 'kitchen_speed',
  kitchen_perfect: 'kitchen_perfect',
  hall_waiter_speed: 'hall_waiter_speed',
  hall_table_turn: 'hall_turnover_speed',
  trade_sale_value: 'trade_sales',
  trade_offline: 'trade_offline',
};

export function masteryNodeFromStore(id: StoreMasteryNodeId): MasteryNodeId {
  switch (id) {
    case 'hall_turnover_speed':
      return 'hall_table_turn';
    case 'trade_sales':
      return 'trade_sale_value';
    default:
      return id;
  }
}

export function slotToStore(slot: CollectionSlot): StoreCollectionSlot {
  return slot === 'head' ? 'hat' : slot;
}

export function slotFromStore(slot: StoreCollectionSlot): CollectionSlot {
  return slot === 'hat' ? 'head' : slot;
}

export function itemIdToStore(id: string): CollectionItemId {
  return (id.startsWith('head_') ? `hat_${id.slice(5)}` : id) as CollectionItemId;
}

export function itemIdFromStore(id: string): string {
  return id.startsWith('hat_') ? `head_${id.slice(4)}` : id;
}

function regionReason(
  allowed: boolean,
  reason: PaidCrateBlockReason | undefined,
): NonNullable<Tur3RegionPolicy['reason']> {
  if (allowed) return 'allowed';
  switch (reason) {
    case 'region_restricted':
      return 'region_blocked';
    case 'region_unverified':
      return 'unknown_region';
    case 'source_not_remote':
      return 'offline';
    case 'decision_expired':
      return 'expired';
    case 'age_unverified':
      return 'age_restricted';
    default:
      return 'default_off';
  }
}

// ---------------------------------------------------------------------------
// Kasa sonucu eşlemesi (dayanıklı akış / store -> arayüz sözleşmesi)
// ---------------------------------------------------------------------------

/** `services/crateFlow.OpenCrateFlowOutcome` yapısal kopyası (bu dosya servisleri içe aktarmaz). */
export interface CrateFlowOutcomeLike {
  status: 'opened' | 'blocked' | 'busy' | 'rejected' | 'save_failed' | 'failed';
  ok: boolean;
  alreadyProcessed?: boolean;
  record: CrateRecordLike | null;
  reason: string | null;
}

export interface CrateRecordLike {
  itemId: string;
  rarity: CrateOpenOutcome['rarity'];
  duplicateOutcome: 'unlocked' | 'upgraded' | 'converted_diamond';
  diamondsAwarded: number;
  pityBefore: number;
  pityAfter: number;
  guaranteed: boolean;
}

export function crateSuccessFromRecord(
  rec: CrateRecordLike,
  requestId: string,
  alreadyProcessed = false,
): CrateOpenOutcome {
  return {
    ok: true,
    requestId,
    alreadyProcessed,
    itemId: itemIdFromStore(rec.itemId),
    rarity: rec.rarity,
    duplicateOutcome:
      rec.duplicateOutcome === 'unlocked'
        ? 'new'
        : rec.duplicateOutcome === 'upgraded'
          ? 'upgrade'
          : 'diamonds',
    diamondsRefunded: rec.diamondsAwarded,
    pityBefore: rec.pityBefore,
    pityAfter: rec.pityAfter,
    guaranteed: rec.guaranteed,
  };
}

/**
 * Akış sonucu -> arayüz sonucu. `save_failed` iken işlem store'a işlenmiş olabilir (`committed`):
 * bu durumda ödül BİLGİSİ taşınmaz (kalıcı başarıdan önce duyurulmaz), arayüz aynı requestId ile uzlaştırır.
 */
export function crateOutcomeFromFlow(out: CrateFlowOutcomeLike, requestId: string): CrateOpenOutcome {
  if (out.ok && out.record) return crateSuccessFromRecord(out.record, requestId, Boolean(out.alreadyProcessed));
  const reason = out.reason ?? '';
  switch (out.status) {
    case 'save_failed':
      return { ok: false, requestId, reason: 'save_failed', committed: out.record !== null };
    case 'busy':
      return { ok: false, requestId, reason: 'busy', committed: false };
    case 'blocked':
      return { ok: false, requestId, reason: 'region_blocked', committed: false };
    default:
      if (reason === 'insufficient_keys' || reason === 'insufficient_diamonds') {
        return { ok: false, requestId, reason, committed: false };
      }
      if (reason === 'save_load_error') {
        return { ok: false, requestId, reason: 'save_failed', committed: false };
      }
      if (
        reason === 'flag_disabled' ||
        reason === 'source_not_remote' ||
        reason === 'region_unverified' ||
        reason === 'region_restricted' ||
        reason === 'age_unverified' ||
        reason === 'decision_expired'
      ) {
        return { ok: false, requestId, reason: 'region_blocked', committed: false };
      }
      return { ok: false, requestId, reason: 'rejected', committed: false };
  }
}

// ---------------------------------------------------------------------------
// Saf: GameState -> Tur3Snapshot
// ---------------------------------------------------------------------------

/**
 * Teklifçi eşlemesi. Sonnet-1 `rewardKind?: 'cash' | 'income_boost_x2'` ve `boostSec?: number` alanlarını
 * `OfferManState`'e ekler; türsüz (eski kayıt / eski store) teklif NAKİT sayılır. ×2 teklifte nakit 0'dır
 * (arayüz sıfır nakit göstermez, süre gösterir).
 */
export function offererFromOffer(
  offer: GameState['service']['activeOffer'],
  offerRemainingSec: number,
): Tur3Snapshot['offerer'] {
  const isBoost = offer?.rewardKind === 'income_boost_x2';
  const boostSec =
    isBoost && typeof offer?.boostSec === 'number' && Number.isFinite(offer.boostSec)
      ? Math.max(0, Math.floor(offer.boostSec))
      : 0;
  return {
    visible: offer !== null && (offerRemainingSec > 0 || offer.watching),
    rewardCash: isBoost ? 0 : (offer?.rewardCash ?? 0),
    remainingSec: Math.ceil(offerRemainingSec),
    offerId: offer?.offerId ?? null,
    rewardKind: isBoost ? 'income_boost_x2' : 'cash',
    boostSec,
  };
}

export function snapshotFromGameState(
  state: GameState,
  nowMs: number,
  content: ContentWaveConfig = DEFAULT_CONTENT_CONFIG,
): Tur3Snapshot {
  const svc = state.service;
  const estimate = getRevenueEstimate(state, nowMs);

  const recipes = {} as Record<RecipeSlot, Tur3RecipeState>;
  for (let i = 0; i < 6; i++) {
    const r = state.recipes[i];
    recipes[(i + 1) as RecipeSlot] = {
      slot: (i + 1) as RecipeSlot,
      level: r?.level ?? 0,
      machines: r?.machines,
      floorValueV: r?.valueFloor ?? 0,
    };
  }

  const bottleneck: BottleneckKind = estimate.bottleneck === 'table' ? 'seat' : estimate.bottleneck;

  const queued = svc.orders.filter((o) => o.status === 'queued').length;

  const tableMap = new Map<number, { count: number; cash: number; minRemainingSec: number }>();
  for (const tip of svc.activeTips) {
    const remaining = Math.max(0, tip.expiresAtSec - svc.activeTimeSec);
    if (remaining <= 0) continue;
    const cur = tableMap.get(tip.tableIndex) ?? { count: 0, cash: 0, minRemainingSec: Infinity };
    cur.count += 1;
    cur.cash += tip.amount;
    cur.minRemainingSec = Math.min(cur.minRemainingSec, Math.ceil(remaining));
    tableMap.set(tip.tableIndex, cur);
  }
  const byTable = [...tableMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tableIndex, v]) => ({ tableIndex, ...v }));

  const offer = svc.activeOffer;
  const offerRemaining = offer ? Math.max(0, offer.expiresAtSec - svc.activeTimeSec) : 0;

  const masteryLevels = {} as Record<MasteryNodeId, number>;
  (Object.keys(MASTERY_TO_STORE) as MasteryNodeId[]).forEach((id) => {
    masteryLevels[id] = state.mastery.nodes[MASTERY_TO_STORE[id]] ?? 0;
  });

  const ownedItems: Record<string, number> = {};
  for (const [id, owned] of Object.entries(state.collection.ownedItems)) {
    if (owned && owned.copies > 0) ownedItems[itemIdFromStore(id)] = owned.copies;
  }
  const eq = state.collection.equipped;
  const equipped: Record<CollectionSlot, string | null> = {
    head: eq.hat ? itemIdFromStore(eq.hat) : null,
    apron: eq.apron ? itemIdFromStore(eq.apron) : null,
    shoes: eq.shoes ? itemIdFromStore(eq.shoes) : null,
    pet: eq.pet ? itemIdFromStore(eq.pet) : null,
  };

  const completedCitiesInTour: number[] = [];
  const prefix = `t${state.tour}_c`;
  for (const key of Object.keys(state.collection.ciniKeyAwardedKeys)) {
    if (key.startsWith(prefix)) {
      const n = Number(key.slice(prefix.length));
      if (Number.isInteger(n)) completedCitiesInTour.push(n);
    }
  }
  completedCitiesInTour.sort((a, b) => a - b);

  const eligibility = evaluatePaidCrateEligibility(state.regionDecision, nowMs);

  return {
    tour: state.tour,
    cityIndex: state.cityIndex,
    restaurantSize: state.restaurantSize,
    maxPlayableCityIndex: content.maxPlayableCityIndex,
    usingSharedRoomFallback: state.cityIndex > content.maxPlayableCityIndex,
    serviceStarted: svc.serviceStarted,
    cash: state.cash,
    diamonds: state.diamonds,
    buyMode: state.buyMode,
    permanentR: estimate.permanentR,
    liveR: estimate.effectiveR,
    legacyFameMultiplier: 1 + 0.15 * state.claimedFame,
    permanentX2: state.permanentX2,
    removeAds: state.removeAds,
    adBoostRemainingSec: Math.ceil(getAdBoostRemainingSec(state, nowMs)),
    offlineCapSec: state.offlineCapSec,
    diamondOfflineCapUpgrades: state.diamondOfflineCapUpgrades,
    firstMoveCapGranted: state.firstTravelCapGranted,
    totalMoves: state.totalTravels,
    recipes,
    tablesUnlocked: svc.tablesOwned,
    chefsHired: svc.chefsOwned,
    waitersHired: state.restaurantSize === 2 ? 0 : svc.waitersOwned,
    bottleneck,
    priority: {
      activeOrderId: svc.prioritizedOrderId,
      cooldownRemainingSec: Math.ceil(Math.max(0, svc.priorityCooldownEndsAtSec - svc.activeTimeSec)),
      eligibleWaitingCount: queued,
    },
    pendingTips: {
      count: byTable.reduce((n, t) => n + t.count, 0),
      totalCash: byTable.reduce((n, t) => n + t.cash, 0),
      byTable,
    },
    pendingOffline: state.pendingOffline,
    adOpen: Boolean(offer?.watching),
    offerer: offererFromOffer(offer, offerRemaining),
    masteryLevels,
    masteryPointsAvailable: state.mastery.availablePoints,
    masteryPointsTotalEarned: state.mastery.totalPointsEarned,
    masteryFreeResetAvailable: !state.mastery.resetUsedKeys[getMasteryResetKey(state.tour, state.cityIndex)],
    copperKeys: state.collection.copperKeys,
    ciniKeys: state.collection.ciniKeys,
    totalDeliveries: state.totalDeliveries,
    nextCopperKeyInDeliveries: Math.max(0, state.collection.nextCopperKeyAtDelivery - state.totalDeliveries),
    copperPityCount: state.collection.copperPityCount,
    completedCitiesInTour,
    ownedItems,
    equipped,
    regionPolicy: {
      paidCratesEnabled: eligibility.allowed,
      reason: regionReason(eligibility.allowed, eligibility.allowed ? undefined : eligibility.reason),
    },
    timeWarpUnlocked: state.timeWarpUnlocked,
  };
}

// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------

export interface StoreLike {
  getState(): GameStore;
  subscribe(listener: () => void): () => void;
}

/**
 * Dayanıklı akış geçersiz kılmaları (Neon-4 services/rewardFlow). Verilirse ilgili komut
 * bu akışa devredilir (tek uçuş kilidi, canlı bölge denetimi, flushSave, analitik);
 * verilmezse store aksiyonu + `flushSave` kullanılır.
 */
export interface Tur3Flows {
  openCrate?(
    crateType: CrateType,
    payment: CratePaymentMethod,
    requestId: string,
  ): Promise<CrateOpenOutcome>;
  /** Diskten sunulmamış son kasa sonucu (kimliksiz). Yoksa null. */
  recoverCrate?(): Promise<CrateOpenOutcome | null>;
  /** Kasa sonucu sunuldu ve tüketildi. */
  acknowledgeCrate?(requestId: string): Promise<boolean>;
  upgradeMastery?(nodeId: MasteryNodeId): Promise<ActionResult & { txId?: string; status?: string }>;
  travel?(opts: { startSecondTour: boolean }): Promise<ActionResult>;
  resetMastery?(): Promise<ActionResult>;
  spendTimeWarp?(warpId: TimeWarpId): Promise<TimeWarpOutcome>;
  acceptOfferer?(offerId: string): Promise<ActionResult>;
}

export interface StoreAdapterOptions {
  flows?: Tur3Flows;
  /** `flushSave` (store/useGameStore). Verilmezse kalıcılık doğrulaması yapılmaz (yalnız test). */
  flushSave?: () => Promise<FlushResult>;
  getNowMs?: () => number;
  content?: ContentWaveConfig;
}

function fail(reason: string): ActionResult {
  return { ok: false, reason };
}

export function createStoreAdapter(store: StoreLike, options: StoreAdapterOptions = {}): Tur3Adapter {
  const now = options.getNowMs ?? (() => Date.now());
  const content = options.content ?? DEFAULT_CONTENT_CONFIG;
  const flush = async (): Promise<boolean> => {
    if (!options.flushSave) return true;
    try {
      const res = await options.flushSave();
      return res.ok;
    } catch {
      return false;
    }
  };

  let cachedState: GameState | null = null;
  let cachedSec = -1;
  let cachedSnap: Tur3Snapshot | null = null;

  const getSnapshot = (): Tur3Snapshot => {
    const state = store.getState();
    const nowMs = now();
    const sec = Math.floor(nowMs / 1000);
    if (cachedSnap && cachedState === state && cachedSec === sec) return cachedSnap;
    cachedState = state;
    cachedSec = sec;
    const next = snapshotFromGameState(state, nowMs, content);
    const prev = cachedSnap;
    if (prev) {
      // UI records are small and immutable. Preserve identity across motor-only ticks.
      const reuse = <T,>(a: T, b: T) => shallow(a, b) ? a : b;
      next.masteryLevels = reuse(prev.masteryLevels, next.masteryLevels);
      next.ownedItems = reuse(prev.ownedItems, next.ownedItems);
      next.equipped = reuse(prev.equipped, next.equipped);
      next.completedCitiesInTour = reuse(prev.completedCitiesInTour, next.completedCitiesInTour);
      next.regionPolicy = reuse(prev.regionPolicy, next.regionPolicy);
      next.priority = reuse(prev.priority, next.priority);
      next.offerer = reuse(prev.offerer, next.offerer);
      if (Object.values(next.recipes).every(r => shallow(prev.recipes[r.slot], r))) {
        next.recipes = prev.recipes;
      }
      const tips = next.pendingTips.byTable;
      if (tips.length === prev.pendingTips.byTable.length &&
          tips.every((t, i) => shallow(t, prev.pendingTips.byTable[i]))) {
        next.pendingTips = prev.pendingTips;
      }
    }
    cachedSnap = prev && shallow(prev, next) ? prev : next;
    return cachedSnap;
  };

  const actions: Tur3Actions = {
    startService: () => (store.getState().startService() ? { ok: true } : fail('not_started')),
    setBuyMode: (mode) => store.getState().setBuyMode(mode),
    buyRecipe: (slot, mode) => {
      const r = store.getState().buyRecipe((slot - 1) as SlotIndex, mode);
      return r.bought > 0 ? { ok: true } : fail('insufficient_cash');
    },
    buyTable: () => {
      const r = store.getState().buyTable();
      return r.ok ? { ok: true } : fail(r.reason ?? 'rejected');
    },
    hireChef: () => {
      const r = store.getState().hireChef();
      return r.ok ? { ok: true } : fail(r.reason ?? 'rejected');
    },
    hireWaiter: () => {
      const r = store.getState().hireWaiter();
      return r.ok ? { ok: true } : fail(r.reason ?? 'rejected');
    },
    moveToNextCity: async () => {
      if (options.flows?.travel) return options.flows.travel({ startSecondTour: false });
      const r = store.getState().travelToNextCity(now(), content);
      if (!r.ok) return fail(r.reason ?? 'rejected');
      return (await flush()) ? { ok: true } : fail('save_failed');
    },
    startSecondTour: async () => {
      if (options.flows?.travel) return options.flows.travel({ startSecondTour: true });
      const r = store.getState().startSecondTour(now(), content);
      if (!r.ok) return fail(r.reason ?? 'rejected');
      return (await flush()) ? { ok: true } : fail('save_failed');
    },
    upgradeMastery: (nodeId) => {
      const r = store.getState().upgradeMastery(MASTERY_TO_STORE[nodeId]);
      return r.ok ? { ok: true } : fail(r.reason ?? 'rejected');
    },
    upgradeMasteryDurable: async (nodeId) => {
      if (options.flows?.upgradeMastery) return options.flows.upgradeMastery(nodeId);
      const r = store.getState().upgradeMastery(MASTERY_TO_STORE[nodeId]);
      if (!r.ok) return fail(r.reason ?? 'rejected');
      return (await flush()) ? { ok: true } : fail('save_failed');
    },
    resetMastery: async () => {
      if (options.flows?.resetMastery) return options.flows.resetMastery();
      const r = store.getState().resetMastery();
      if (!r.ok) return fail(r.reason ?? 'rejected');
      return (await flush()) ? { ok: true } : fail('save_failed');
    },
    openCrate: async (crateType, payment, requestId): Promise<CrateOpenOutcome> => {
      if (options.flows?.openCrate) return options.flows.openCrate(crateType, payment, requestId);
      const r = store.getState().openCrate(crateType, payment, {
        transactionId: requestId,
        nowMs: now(),
      });
      if (!r.ok || !r.record) {
        return crateOutcomeFromFlow(
          { status: 'rejected', ok: false, record: null, reason: r.reason ?? null },
          requestId,
        );
      }
      // Kayıt belleğe işlendi; başarı yalnız flushSave ok dönünce. Aksi halde aynı requestId ile uzlaştırılır.
      if (!(await flush())) return { ok: false, requestId, reason: 'save_failed', committed: true };
      return crateSuccessFromRecord(r.record, requestId, Boolean(r.alreadyProcessed));
    },
    recoverCrateResult: async () => (options.flows?.recoverCrate ? options.flows.recoverCrate() : null),
    acknowledgeCrate: async (requestId) =>
      options.flows?.acknowledgeCrate ? options.flows.acknowledgeCrate(requestId) : true,
    equipItem: (slot, itemId) => {
      const s = store.getState();
      const ok = itemId === null ? s.unequipSlot(slotToStore(slot)) : s.equipItem(itemIdToStore(itemId));
      return ok ? { ok: true } : fail('rejected');
    },
    buyTimeWarp: async (warpId) => {
      if (options.flows?.spendTimeWarp) return options.flows.spendTimeWarp(warpId);
      const r = store.getState().diamondSpend(warpId, now());
      if (!r.success) {
        return {
          ok: false,
          reason:
            r.reason === 'insufficient_diamonds'
              ? 'insufficient_diamonds'
              : r.reason === 'zero_payout'
                ? 'zero_reward'
                : r.reason === 'save_load_error'
                  ? 'save_failed'
                  : 'locked',
        };
      }
      if (!(await flush())) return { ok: false, reason: 'save_failed' };
      return { ok: true, cashAwarded: r.cashAwarded };
    },
    acceptOfferer: async (offerId) => {
      if (options.flows?.acceptOfferer) return options.flows.acceptOfferer(offerId);
      const r = store.getState().claimOffer(offerId);
      if (!r.ok) return fail(r.reason ?? 'rejected');
      return (await flush()) ? { ok: true } : fail('save_failed');
    },
    dismissOfferer: (offerId) => {
      store.getState().dismissOffer(offerId);
    },
  };

  return { getSnapshot, subscribe: (l) => store.subscribe(l), actions };
}
