/**
 * Adapter: engine `RoomView` (store/types.ts, produced by `selectRoomView`) -> room-local
 * `RoomViewSnapshot` consumed by the pure scene evaluator (`evaluateRoomScene`).
 */

import { CHEF_WORK_POINTS, chefDropPoint } from './roomLayout';
import { assignChefSpots, assignShelfSlots, stationSpot, waiterPickupLeadSec } from './serviceFlow';
import { TIP_DURATION_SEC, UNLOCK_PREREQUISITE_LEVEL } from '../config/world';
import type { DeliveryRecord } from '../engine/service';
import type { RoomView } from '../store/types';
import type { ClothingSetId, PetId } from './atlasContract';
import {
  MAX_RECIPE_LEVEL,
  type ChefIndex,
  type RecipeSlotIndex,
  type RoomChefView,
  type RoomDeliveryEvent,
  type RoomEquippedView,
  type RoomOrderView,
  type RoomRecipeSlotView,
  type RoomTipView,
  type RoomViewSnapshot,
  type RoomWaiterView,
  type SeatIndex,
  type TableIndex,
  type WaiterIndex,
} from './v3Contract';

export interface AdapterMemo {
  previous?: RoomViewSnapshot;
  /** orderId -> shelf slot the plate stood on while ready. */
  shelfByOrder: Map<string, number>;
}

export type RoomViewWithDeliveries = RoomView & {
  deliveryLog?: readonly DeliveryRecord[];
  recentDeliveries?: readonly (DeliveryRecord | RoomDeliveryEvent)[];
  nextDeliverySeq?: number;
  totalDeliveries?: number;
};

export interface AdaptRoomViewOptions {
  readonly deliveryLog?: readonly DeliveryRecord[];
  readonly recentDeliveries?: readonly (DeliveryRecord | RoomDeliveryEvent)[];
  readonly nextDeliverySeq?: number;
  readonly totalDeliveries?: number;
}

export function createAdapterMemo(): AdapterMemo {
  return { shelfByOrder: new Map() };
}

const CLOTHING_SETS: readonly string[] = ['susam', 'lale', 'bogaz'];

/** `'0:3'` -> 3 (RecipeId = "<cityIndex>:<slotIndex>"). Returns null if malformed. */
export function parseRecipeSlot(recipeId: string | null | undefined): RecipeSlotIndex | null {
  if (!recipeId) return null;
  const n = Number(recipeId.split(':')[1]);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? (n as RecipeSlotIndex) : null;
}

/** `'ord_17'` -> 17; used only as a monotonic queue-order proxy (engine `seq`). */
export function parseSeq(id: string): number {
  const n = Number(id.split('_')[1]);
  return Number.isFinite(n) ? n : 0;
}

function wearablePart(key: string | null | undefined): ClothingSetId | null {
  if (!key) return null;
  const part = key.split('.')[2];
  return part && CLOTHING_SETS.includes(part) ? (part as ClothingSetId) : null;
}

export function toSeatId(tableIndex: number, seatIndex: number): SeatIndex {
  return (tableIndex * 2 + seatIndex) as SeatIndex;
}

function equippedOf(view: RoomView): RoomEquippedView {
  const w = view.waiters[0]?.wearables ?? view.chefs[0]?.wearables ?? null;
  return {
    hat: wearablePart(w?.hat),
    apron: wearablePart(w?.apron),
    shoes: wearablePart(w?.shoes),
    pet: (view.pet?.atlasKey ?? null) as PetId | null,
  };
}

function toValidRecipeSlot(slot: number | null | undefined): RecipeSlotIndex {
  return typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot <= 5
    ? (slot as RecipeSlotIndex)
    : 0;
}

function adaptDeliveryRecord(rec: DeliveryRecord | RoomDeliveryEvent): RoomDeliveryEvent {
  const tableIndex = Math.min(3, Math.max(0, Math.trunc(rec.tableIndex))) as TableIndex;
  const seatIndex: 0 | 1 = rec.seatIndex === 1 ? 1 : 0;
  const rawSlot = 'recipeSlot' in rec ? rec.recipeSlot : rec.slotIndex;
  const recipeSlot = parseRecipeSlot(rec.recipeId) ?? toValidRecipeSlot(rawSlot);
  return {
    seq: rec.seq,
    deliveryId: rec.deliveryId,
    orderId: rec.orderId,
    seatId: toSeatId(tableIndex, seatIndex),
    tableIndex,
    seatIndex,
    recipeSlot,
    recipeId: rec.recipeId,
    amount: rec.amount,
    creditedCash: rec.creditedCash,
    isPerfect: Boolean(rec.isPerfect),
    tempBoostActive: Boolean(rec.tempBoostActive),
    atSec: rec.atSec,
    cityIndex: rec.cityIndex,
  };
}

export function adaptRoomView(
  view: RoomView,
  memo: AdapterMemo = createAdapterMemo(),
  options?: AdaptRoomViewOptions,
): RoomViewSnapshot {
  const prev = memo.previous;
  const previous = prev && prev.cityIndex === view.cityIndex && prev.tour === view.tour && prev.recipes.length === (view.restaurantSize ?? 6) &&
    prev.activeTimeSec <= view.activeTimeSec && view.serviceStarted ? prev : undefined;
  if (!previous) memo.shelfByOrder.clear();

  // ---- recipes ----
  let nextLockedFound = false;
  const recipes: RoomRecipeSlotView[] = view.recipes.slice(0, view.restaurantSize ?? 6).map((r) => {
    const isNextLocked = !r.unlocked && !nextLockedFound;
    if (isNextLocked) nextLockedFound = true;
    return {
      slotIndex: r.slotIndex,
      recipeId: r.recipeId,
      name: r.name,
      level: r.level,
      machines: r.machines,
      unlocked: r.unlocked,
      canUpgrade: r.canUpgrade,
      unlockTile: isNextLocked && (r.slotIndex === 0 ||
        view.recipes[r.slotIndex - 1].level >= UNLOCK_PREREQUISITE_LEVEL)
        ? (r.canUnlockNow ? 'ready' : 'saving') : undefined,
      maxed: r.maxed || r.level >= MAX_RECIPE_LEVEL,
      unlockCost: r.unlockCost,
      isNextLocked,
    };
  });

  // ---- chefs ----
  const chefByOrder = new Map<string, RoomChefView>();
  const chefs: RoomChefView[] = view.chefs.map((c) => {
    const out: RoomChefView = {
      chefIndex: Math.min(3, Math.max(0, c.index)) as ChefIndex,
      hireOrder: c.hireOrder,
      busy: c.status === 'cooking',
      orderId: c.orderId,
      recipeSlot: c.slotIndex,
      cookStartAtSec: c.status === 'cooking' ? c.stageStartedAtSec : null,
      cookEndAtSec: c.status === 'cooking' ? c.stageEndsAtSec : null,
    };
    if (c.orderId && c.status === 'cooking') chefByOrder.set(c.orderId, out);
    return out;
  });

  // Keep the origin fixed across ticks, including when one of two parallel jobs finishes.
  for (const chef of chefs) {
    const old = previous?.chefs.find(c => c.chefIndex === chef.chefIndex);
    if (!old) continue;
    if (old.motion && old.recipeSlot !== null) {
      const shelf = previous?.orders.find(o => o.orderId === old.orderId)?.shelfSlot;
      chef.rest = shelf == null ? stationSpot(old.recipeSlot, old.motion.spotIndex) : chefDropPoint(shelf);
      if (chef.busy && chef.orderId === old.orderId && chef.cookStartAtSec === old.cookStartAtSec) {
        chef.motion = old.motion;
      }
    } else if (old.rest) chef.rest = old.rest;
  }
  const spots = assignChefSpots(
    chefs.flatMap(c => c.busy && c.recipeSlot !== null
      ? [{ chefIndex: c.chefIndex, slotIndex: c.recipeSlot, prior: c.motion }] : []),
  );
  for (const chef of chefs) {
    const place = spots.get(chef.chefIndex);
    if (!place || chef.motion) continue;
    const resumed = !previous && (chef.cookStartAtSec ?? 0) < view.activeTimeSec;
    const from = resumed ? place.spot : chef.rest ?? CHEF_WORK_POINTS[chef.chefIndex];
    chef.motion = { fromX: from.x, fromY: from.y, spotIndex: place.spotIndex, ringIndex: place.ringIndex };
  }

  // ---- waiters ----
  const waiterByOrder = new Map<string, RoomWaiterView>();
  const waiters: RoomWaiterView[] = view.waiters.map((w) => {
    const seatId =
      w.tableIndex !== null && w.seatIndex !== null ? toSeatId(w.tableIndex, w.seatIndex) : null;
    const state: RoomWaiterView['state'] =
      w.status === 'carrying' ? 'delivering' : w.status === 'returning' ? 'returning' : 'idle';
    const out: RoomWaiterView = {
      waiterIndex: Math.min(3, Math.max(0, w.index)) as WaiterIndex,
      hireOrder: w.hireOrder,
      state,
      orderId: w.orderId,
      recipeSlot: w.slotIndex,
      seatId: state === 'idle' ? null : seatId,
      tableIndex: state === 'idle' ? null : (w.tableIndex as TableIndex | null),
      shelfSlot: w.orderId ? (memo.shelfByOrder.get(w.orderId) ?? null) : null,
      startAtSec: state === 'idle' ? null : w.stageStartedAtSec,
      endAtSec: state === 'idle' ? null : w.stageEndsAtSec,
      isPerfect: Boolean(w.isPerfect),
    };
    if (w.orderId && state === 'delivering') waiterByOrder.set(w.orderId, out);
    return out;
  });

  // ---- orders (one per occupied seat) ----
  const shelfByOrder = new Map(view.readyShelf.map((p) => [p.orderId, p]));
  const orders: RoomOrderView[] = [];
  for (const table of view.tables) {
    if (!table.unlocked) continue;
    for (const seat of table.seats) {
      const seatId = toSeatId(seat.tableIndex, seat.seatIndex);
      const base = {
        seatId,
        tableIndex: seat.tableIndex as TableIndex,
        customerSeed: seat.customerSeed,
        isPerfect: seat.isPerfect,
      };
      if (seat.orderId && seat.orderStatus) {
        const slot = parseRecipeSlot(seat.recipeId) ?? 0;
        const seq = parseSeq(seat.orderId);
        if (seat.orderStatus === 'queued') {
          orders.push({ ...base, orderId: seat.orderId, recipeSlot: slot, recipeId: seat.recipeId ?? '', phase: 'queued', createdAtSec: seq });
        } else if (seat.orderStatus === 'cooking') {
          const chef = chefByOrder.get(seat.orderId);
          orders.push({
            ...base,
            orderId: seat.orderId,
            recipeSlot: slot,
            recipeId: seat.recipeId ?? '',
            phase: 'cooking',
            createdAtSec: seq,
            cookStartAtSec: chef?.cookStartAtSec ?? undefined,
            cookEndAtSec: chef?.cookEndAtSec ?? undefined,
            chefIndex: chef?.chefIndex,
          });
        } else if (seat.orderStatus === 'ready') {
          const plate = shelfByOrder.get(seat.orderId);
          orders.push({
            ...base,
            orderId: seat.orderId,
            recipeSlot: slot,
            recipeId: seat.recipeId ?? '',
            phase: 'ready',
            createdAtSec: seq,
            readyAtSec: plate?.readyAtSec,

          });
        } else {
          const w = waiterByOrder.get(seat.orderId);
          orders.push({
            ...base,
            orderId: seat.orderId,
            recipeSlot: slot,
            recipeId: seat.recipeId ?? '',
            phase: 'delivering',
            readyAtSec: view.waiters.find(v => v.orderId === seat.orderId)?.readyAtSec ?? undefined,
            createdAtSec: seq,
            deliverStartAtSec: w?.startAtSec ?? undefined,
            deliverEndAtSec: w?.endAtSec ?? undefined,
            waiterIndex: w?.waiterIndex,
          });
        }
      } else if (seat.status === 'eating' && seat.eatingStartedAtSec !== null && seat.eatingEndsAtSec !== null) {
        orders.push({
          ...base,
          orderId: `eat_${seat.seatId}_${seat.eatingStartedAtSec}`,
          recipeSlot: parseRecipeSlot(seat.recipeId) ?? 0,
          recipeId: seat.recipeId ?? '',
          phase: 'eating',
          createdAtSec: seat.eatingStartedAtSec,
          eatStartAtSec: seat.eatingStartedAtSec,
          eatEndAtSec: seat.eatingEndsAtSec,
        });
      }
    }
  }

  // ---- tips: preserve each amount and expiration within the table group ----
  const tips: RoomTipView[] = [];
  for (const table of view.tables) {
    const g = table.tipGroup;
    if (!g) continue;
    for (const tip of g.tips) {
      tips.push({
        tipId: tip.id,
        tableIndex: g.tableIndex as TableIndex,
        amount: tip.amount,
        createdAtSec: tip.expiresAtSec - TIP_DURATION_SEC,
        expiresAtSec: tip.expiresAtSec,
      });
    }
  }

  // ---- offerer ----
  const o = view.offerMan;
  const offerer: RoomViewSnapshot['offerer'] = o
    ? {
        active: true,
        offerId: o.offerId,
        rewardKind: o.rewardKind === 'income_boost_x2' ? 'income_boost_x2' : 'cash',
        boostSec:
          typeof o.boostSec === 'number' && Number.isFinite(o.boostSec) && o.boostSec > 0
            ? o.boostSec
            : undefined,
        rewardCash: o.rewardCash,
        appearedAtSec: o.spawnedAtSec,
        expiresAtSec: o.expiresAtSec,
        phase: o.phase === 'waving' ? 'waiting' : o.phase,
        watchingAd: o.watching,
        tappable: o.tappable,
      }
    : { active: false, offerId: null, rewardCash: 0, appearedAtSec: 0, expiresAtSec: 0 };

  const openTables = Math.max(1, view.tables.filter((t) => t.unlocked).length) as 1 | 2 | 3 | 4;
  const nextLocked = view.tables.find((t) => !t.unlocked);

  const viewExt = view as RoomViewWithDeliveries;
  const rawDeliveries =
    options?.recentDeliveries ??
    options?.deliveryLog ??
    viewExt.recentDeliveries ??
    viewExt.deliveryLog;
  const recentDeliveries =
    rawDeliveries !== undefined ? rawDeliveries.map(adaptDeliveryRecord) : undefined;
  const nextDeliverySeq = options?.nextDeliverySeq ?? viewExt.nextDeliverySeq;
  const totalDeliveries = options?.totalDeliveries ?? viewExt.totalDeliveries;

  const plates = orders.filter(o => o.phase === 'cooking' || o.phase === 'ready' || o.phase === 'delivering');
  memo.shelfByOrder = assignShelfSlots(plates.map(o => {
    const start = o.deliverStartAtSec;
    const pickup = start === undefined ? Infinity : start + waiterPickupLeadSec((o.deliverEndAtSec ?? start + 1.5) - start);
    return {
      orderId: o.orderId, recipeSlot: o.recipeSlot, sortKey: o.createdAtSec,
      given: memo.shelfByOrder.get(o.orderId), holds: view.activeTimeSec < pickup,
    };
  }));
  for (const order of plates) {
    order.shelfSlot = memo.shelfByOrder.get(order.orderId);
    order.portionIndex = chefByOrder.get(order.orderId)?.motion?.ringIndex ??
      previous?.orders.find(o => o.orderId === order.orderId)?.portionIndex;
    const waiter = waiterByOrder.get(order.orderId);
    if (waiter) waiter.shelfSlot = order.shelfSlot ?? null;
  }

  const snapshot: RoomViewSnapshot = {
    activeTimeSec: view.activeTimeSec,
    cityIndex: view.cityIndex,
    tour: view.tour,
    serviceStarted: view.serviceStarted,
    openTables,
    nextLockedTable: nextLocked
      ? { tableIndex: nextLocked.tableIndex as TableIndex, cost: nextLocked.unlockCost }
      : null,
    recipes,
    chefs,
    waiters,
    orders,
    tips,
    offerer,
    priority: {
      activeOrderId: view.priority.activeOrderId,
      cooldownEndsAtSec: view.priority.cooldownEndsAtSec,
      eligibleOrderIds: view.priority.eligibleOrderIds,
    },
    equipped: equippedOf(view),
  };

  if (recentDeliveries !== undefined) {
    snapshot.recentDeliveries = recentDeliveries;
  }
  if (typeof nextDeliverySeq === 'number' && Number.isFinite(nextDeliverySeq)) {
    snapshot.nextDeliverySeq = nextDeliverySeq;
  }
  if (typeof totalDeliveries === 'number' && Number.isFinite(totalDeliveries)) {
    snapshot.totalDeliveries = totalDeliveries;
  }

  memo.previous = snapshot;
  return snapshot;
}
