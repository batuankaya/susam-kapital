import { diningLayout } from '../diningLayout';
import { computeRoomTouchTargets, createTouchViewport } from '../touchGeometry';
import { getRecipeLevelCost } from '../../engine/economy';
import { sanitizeGameState } from '../../engine/sanitize';
import { createInitialGameState } from '../../engine/initialState';
import { selectRoomView } from '../../engine/selectors';
import { startServicePure } from '../../engine/service';
import { stepGameState } from '../../engine/tick';
import { MOCK_MANIFEST_V1_8DIR, type AtlasManifestV1 } from '../atlasContract';
import { DEFAULT_CASH_TARGET_WORLD_PT } from '../roomLayout';
import { adaptRoomView, createAdapterMemo, toSeatId } from '../roomViewAdapter';
import {
  DELIVERY_FIRST_FLIGHT_SEC,
  DELIVERY_POPUP_DURATION_SEC,
  MAX_DELIVERY_POPUPS,
  MAX_STAND_MILESTONES,
  createRoomVisualState,
  evaluateRoomScene,
} from '../roomEngine';
import {
  createBusyHallScenario,
  createSixOfSixScenario,
  type RecipeSlotIndex,
  type RoomDeliveryEvent,
  type RoomViewSnapshot,
  type SeatIndex,
  type TableIndex,
} from '../v3Contract';
import { compareDrawItems } from '../ysort';

const realManifest = require('../../../assets/tur3/manifest.json') as AtlasManifestV1;

function makeDeliveryEvent(
  seq: number,
  atSec: number,
  overrides?: Partial<RoomDeliveryEvent>,
): RoomDeliveryEvent {
  const seatId = (overrides?.seatId ?? 0) as SeatIndex;
  const tableIndex = (overrides?.tableIndex ?? Math.floor(seatId / 2)) as TableIndex;
  const seatIndex = (overrides?.seatIndex ?? (seatId % 2 === 1 ? 1 : 0)) as 0 | 1;
  return {
    seq,
    deliveryId: `dlv_${seq}`,
    orderId: `ord_${seq}`,
    seatId,
    tableIndex,
    seatIndex,
    recipeSlot: 0,
    recipeId: '0:0',
    amount: 25,
    creditedCash: 25,
    isPerfect: false,
    tempBoostActive: false,
    atSec,
    cityIndex: 0,
    ...overrides,
  };
}

function setRecipeLevels(
  snap: RoomViewSnapshot,
  levels: Partial<Record<RecipeSlotIndex, number>>,
): RoomViewSnapshot {
  return {
    ...snap,
    recipes: snap.recipes.map((r) => {
      const nextLv = levels[r.slotIndex];
      if (nextLv === undefined) return r;
      return {
        ...r,
        level: nextLv,
        unlocked: nextLv > 0,
        maxed: nextLv >= 25,
      };
    }),
  };
}

describe('Sonnet-4 DeliveryRecord end-to-end integration with real engine', () => {
  it('displays exact delivery amount once at the table without mutating engine cash or totalDeliveries', () => {
    let state = startServicePure(createInitialGameState(1_700_000_000_000));
    const memo = createAdapterMemo();
    const visualState = createRoomVisualState();

    // Initial mount sync before any delivery
    const initView = selectRoomView(state);
    const initSnap = adaptRoomView(initView, memo, {
      deliveryLog: state.service.deliveryLog,
      nextDeliverySeq: state.service.nextDeliverySeq,
      totalDeliveries: state.totalDeliveries,
    });
    evaluateRoomScene(initSnap, initSnap.activeTimeSec, MOCK_MANIFEST_V1_8DIR, { visualState });

    let nowMs = state.lastActiveAt;
    const seenPopupIds = new Set<string>();
    const activeAfterExpiryChecks: { deliveryId: string; expireAt: number }[] = [];
    let firstDeliveryChecked = false;

    for (let step = 0; step < 60; step++) {
      nowMs += 250;
      state = stepGameState(state, 250, nowMs);

      const cashBefore = state.cash;
      const totalDeliveriesBefore = state.totalDeliveries;

      const view = selectRoomView(state);
      const snap = adaptRoomView(view, memo, {
        deliveryLog: state.service.deliveryLog,
        nextDeliverySeq: state.service.nextDeliverySeq,
        totalDeliveries: state.totalDeliveries,
      });
      const scene = evaluateRoomScene(snap, snap.activeTimeSec, MOCK_MANIFEST_V1_8DIR, {
        visualState,
      });

      // Scene evaluation never mutates authoritative engine state
      expect(state.cash).toBe(cashBefore);
      expect(state.totalDeliveries).toBe(totalDeliveriesBefore);

      // No duplicate deliveryId within the same frame
      const frameIds = scene.deliveryPopups.map((p) => p.deliveryId);
      expect(new Set(frameIds).size).toBe(frameIds.length);

      for (const popup of scene.deliveryPopups) {
        if (!seenPopupIds.has(popup.deliveryId)) {
          seenPopupIds.add(popup.deliveryId);
          const rec = state.service.deliveryLog?.find((d) => d.deliveryId === popup.deliveryId);
          expect(rec).toBeDefined();
          if (rec) {
            expect(popup.amount).toBe(rec.amount);
            expect(popup.creditedCash).toBe(rec.creditedCash);
            expect(popup.tableIndex).toBe(rec.tableIndex);
            expect(popup.seatId).toBe(toSeatId(rec.tableIndex, rec.seatIndex));
            const seatPt = diningLayout(snap.cityIndex, snap.recipes.length).seats[popup.seatId].platePt;
            expect(popup.startPt.x).toBeCloseTo(seatPt.x, 5);
            expect(popup.startPt.y).toBeCloseTo(seatPt.y - 14, 5);
            activeAfterExpiryChecks.push({
              deliveryId: rec.deliveryId,
              expireAt:
                rec.atSec +
                (rec.seq === 1 ? DELIVERY_FIRST_FLIGHT_SEC : DELIVERY_POPUP_DURATION_SEC),
            });
          }
          if (popup.seq === 1) {
            firstDeliveryChecked = true;
            expect(popup.fliesToCash).toBe(true);
          }
        }
      }

      // Expired popups never reappear on later frames
      for (const check of activeAfterExpiryChecks) {
        if (snap.activeTimeSec >= check.expireAt + 0.05) {
          expect(frameIds).not.toContain(check.deliveryId);
        }
      }
    }

    expect(state.totalDeliveries).toBeGreaterThanOrEqual(1);
    expect(firstDeliveryChecked).toBe(true);
    expect(seenPopupIds.has('dlv_1')).toBe(true);
  });
});

describe('delivery popup flight, reducedMotion, deduplication, hide/return & stacking', () => {
  it('flies first delivery (seq === 1) toward cash target and stays stationary under reducedMotion', () => {
    const base = createBusyHallScenario(10);
    const ev = makeDeliveryEvent(1, 10.1, { seatId: 0, tableIndex: 0, seatIndex: 0, amount: 120 });

    // Normal motion with default cash target
    const vsFlight = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 1, totalDeliveries: 0 }, 10, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsFlight,
    });

    const snapWithFirst: RoomViewSnapshot = {
      ...base,
      recentDeliveries: [ev],
      nextDeliverySeq: 2,
      totalDeliveries: 1,
    };

    const pStart = evaluateRoomScene(snapWithFirst, 10.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsFlight,
    }).deliveryPopups[0];
    const pMid = evaluateRoomScene(snapWithFirst, 10.55, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsFlight,
    }).deliveryPopups[0];
    const pEnd = evaluateRoomScene(snapWithFirst, 11.15, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsFlight,
    }).deliveryPopups[0];

    expect(pStart.fliesToCash).toBe(true);
    expect(pStart.targetPt).toEqual(DEFAULT_CASH_TARGET_WORLD_PT);
    const dist = (x: number, y: number, pt: { x: number; y: number }) =>
      Math.hypot(pt.x - x, pt.y - y);
    expect(dist(pMid.x, pMid.y, DEFAULT_CASH_TARGET_WORLD_PT)).toBeLessThan(
      dist(pStart.x, pStart.y, DEFAULT_CASH_TARGET_WORLD_PT),
    );
    expect(dist(pEnd.x, pEnd.y, DEFAULT_CASH_TARGET_WORLD_PT)).toBeLessThan(
      dist(pMid.x, pMid.y, DEFAULT_CASH_TARGET_WORLD_PT),
    );

    // Custom cash target
    const customTarget = { x: 310, y: 18 };
    const vsCustom = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 1, totalDeliveries: 0 }, 10, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsCustom,
    });
    const pCustom = evaluateRoomScene(snapWithFirst, 10.6, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsCustom,
      cashTargetWorldPt: customTarget,
    }).deliveryPopups[0];
    expect(pCustom.targetPt).toEqual(customTarget);

    // reducedMotion: true -> fliesToCash === false & fixed coordinates
    const vsReduced = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 1, totalDeliveries: 0 }, 10, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReduced,
      reducedMotion: true,
    });
    const r0 = evaluateRoomScene(snapWithFirst, 10.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReduced,
      reducedMotion: true,
    }).deliveryPopups[0];
    const r1 = evaluateRoomScene(snapWithFirst, 10.55, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReduced,
      reducedMotion: true,
    }).deliveryPopups[0];
    const r2 = evaluateRoomScene(snapWithFirst, 10.95, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReduced,
      reducedMotion: true,
    }).deliveryPopups[0];

    expect(r0.fliesToCash).toBe(false);
    expect(r0.reducedMotion).toBe(true);
    expect(r1.x).toBe(r0.startPt.x);
    expect(r1.y).toBe(r0.startPt.y);
    expect(r2.x).toBe(r0.startPt.x);
    expect(r2.y).toBe(r0.startPt.y);
  });

  it('never replays same deliveryId/seq or historical recentDeliveries on mount, resetVisualState, or hide/return', () => {
    const base = createBusyHallScenario(10);
    const oldEvent = makeDeliveryEvent(5, 9.9, { amount: 75 });
    const historicalSnap: RoomViewSnapshot = {
      ...base,
      recentDeliveries: [oldEvent],
      nextDeliverySeq: 6,
      totalDeliveries: 5,
    };

    // 1. Initial mount skips historical deliveries (nextDeliverySeq - 1 rule)
    const vsMount = createRoomVisualState();
    const mountScene = evaluateRoomScene(historicalSnap, 10.0, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsMount,
    });
    expect(mountScene.deliveryPopups).toHaveLength(0);
    expect(vsMount.lastSeenDeliverySeq).toBe(5);

    // 2. Subsequent frame with same deliveryId/seq never emits it; only seq > 5 emits once
    const newEvent = makeDeliveryEvent(6, 10.1, { amount: 90 });
    const liveSnap: RoomViewSnapshot = {
      ...base,
      recentDeliveries: [oldEvent, newEvent],
      nextDeliverySeq: 7,
      totalDeliveries: 6,
    };
    const s1 = evaluateRoomScene(liveSnap, 10.1, MOCK_MANIFEST_V1_8DIR, { visualState: vsMount });
    expect(s1.deliveryPopups).toHaveLength(1);
    expect(s1.deliveryPopups[0].deliveryId).toBe('dlv_6');

    // Still only 1 while active, even if snapshot repeats the array
    const s2 = evaluateRoomScene(liveSnap, 10.5, MOCK_MANIFEST_V1_8DIR, { visualState: vsMount });
    expect(s2.deliveryPopups).toHaveLength(1);

    // After expiration, repeating the same deliveryId/seq produces 0 popups
    const sExpired = evaluateRoomScene(liveSnap, 10.1 + DELIVERY_POPUP_DURATION_SEC + 0.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsMount,
    });
    expect(sExpired.deliveryPopups).toHaveLength(0);

    // 3. resetVisualState: true suppresses recentDeliveries replay
    const vsReset = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 5 }, 10, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReset,
    });
    const resetSnap: RoomViewSnapshot = {
      ...base,
      recentDeliveries: [makeDeliveryEvent(7, 10.05)],
      nextDeliverySeq: 8,
      totalDeliveries: 7,
    };
    const sReset = evaluateRoomScene(resetSnap, 10.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReset,
      resetVisualState: true,
    });
    expect(sReset.deliveryPopups).toHaveLength(0);
    expect(vsReset.lastSeenDeliverySeq).toBe(7);

    // 4. Hide/return (> 1.5s jump) suppresses historical recentDeliveries
    const vsHide = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 5 }, 10, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsHide,
    });
    const returnSnap: RoomViewSnapshot = {
      ...base,
      recentDeliveries: [makeDeliveryEvent(8, 11.9)],
      nextDeliverySeq: 9,
      totalDeliveries: 8,
    };
    const sReturn = evaluateRoomScene(returnSnap, 12.0, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsHide,
    });
    expect(sReturn.deliveryPopups).toHaveLength(0);
    expect(vsHide.lastSeenDeliverySeq).toBe(8);
  });

  it('assigns distinct stackSlot and y coordinates at the same table and caps at MAX_DELIVERY_POPUPS = 4', () => {
    const base = createBusyHallScenario(20);
    const vs = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 2, totalDeliveries: 1 }, 20, MOCK_MANIFEST_V1_8DIR, {
      visualState: vs,
    });

    // Two simultaneous deliveries at table 0 (seat 0 and seat 1)
    const twoSameTable: RoomViewSnapshot = {
      ...base,
      recentDeliveries: [
        makeDeliveryEvent(2, 20.1, { seatId: 0, tableIndex: 0, seatIndex: 0, amount: 40 }),
        makeDeliveryEvent(3, 20.1, { seatId: 1, tableIndex: 0, seatIndex: 1, amount: 55 }),
      ],
      nextDeliverySeq: 4,
      totalDeliveries: 3,
    };
    const sTwo = evaluateRoomScene(twoSameTable, 20.1, MOCK_MANIFEST_V1_8DIR, { visualState: vs });
    expect(sTwo.deliveryPopups).toHaveLength(2);
    expect(sTwo.deliveryPopups[0].stackSlot).toBe(0);
    expect(sTwo.deliveryPopups[1].stackSlot).toBe(1);
    expect(sTwo.deliveryPopups[1].y).not.toBe(sTwo.deliveryPopups[0].y);

    // Six simultaneous deliveries -> capped at MAX_DELIVERY_POPUPS = 4 (latest 4 kept)
    const vsCap = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 10, totalDeliveries: 9 }, 30, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsCap,
    });
    const sixEvents: RoomDeliveryEvent[] = [10, 11, 12, 13, 14, 15].map((seq, i) =>
      makeDeliveryEvent(seq, 30.1, {
        seatId: (i % 8) as SeatIndex,
        tableIndex: Math.floor((i % 8) / 2) as TableIndex,
      }),
    );
    const sSix = evaluateRoomScene(
      { ...base, recentDeliveries: sixEvents, nextDeliverySeq: 16, totalDeliveries: 15 },
      30.1,
      MOCK_MANIFEST_V1_8DIR,
      { visualState: vsCap },
    );
    expect(MAX_DELIVERY_POPUPS).toBe(4);
    expect(sSix.deliveryPopups).toHaveLength(4);
    expect(sSix.deliveryPopups.map((p) => p.seq)).toEqual([12, 13, 14, 15]);
  });
});

describe('isPerfect propagation across every stage & 10/25 stand milestone thresholds', () => {
  it('preserves isPerfect: true across cookingDish, shelfPlate, waiter tray, tablePlate, and deliveryPopups', () => {
    const t = 50;
    const base = createBusyHallScenario(t);
    const vs = createRoomVisualState();
    evaluateRoomScene({ ...base, recentDeliveries: [], nextDeliverySeq: 2, totalDeliveries: 1 }, t, MOCK_MANIFEST_V1_8DIR, {
      visualState: vs,
    });

    const perfEvent = makeDeliveryEvent(2, t + 0.1, {
      seatId: 5,
      tableIndex: 2,
      seatIndex: 1,
      isPerfect: true,
      amount: 180,
    });

    const snap: RoomViewSnapshot = {
      ...base,
      chefs: [
        {
          chefIndex: 0,
          hireOrder: 0,
          busy: true,
          orderId: 'ord_p_cook',
          recipeSlot: 1,
          cookStartAtSec: t - 1,
          cookEndAtSec: t + 2,
        },
      ],
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
          state: 'delivering',
          orderId: 'ord_p_deliv',
          recipeSlot: 2,
          seatId: 4,
          tableIndex: 2,
          shelfSlot: 0,
          startAtSec: t - 0.5,
          endAtSec: t + 1.0,
          isPerfect: true,
        },
      ],
      orders: [
        {
          orderId: 'ord_p_cook',
          seatId: 0,
          tableIndex: 0,
          recipeSlot: 1,
          recipeId: '0:1',
          phase: 'cooking',
          createdAtSec: t - 3,
          cookStartAtSec: t - 1,
          cookEndAtSec: t + 2,
          chefIndex: 0,
          isPerfect: true,
        },
        {
          orderId: 'ord_p_ready',
          seatId: 1,
          tableIndex: 0,
          recipeSlot: 0,
          recipeId: '0:0',
          phase: 'ready',
          createdAtSec: t - 4,
          readyAtSec: t - 0.5,
          shelfSlot: 1,
          isPerfect: true,
        },
        {
          orderId: 'ord_p_deliv',
          seatId: 4,
          tableIndex: 2,
          recipeSlot: 2,
          recipeId: '0:2',
          phase: 'delivering',
          createdAtSec: t - 5,
          deliverStartAtSec: t - 0.5,
          deliverEndAtSec: t + 1.0,
          waiterIndex: 0,
          isPerfect: true,
        },
        {
          orderId: 'ord_p_eat',
          seatId: 5,
          tableIndex: 2,
          recipeSlot: 3,
          recipeId: '0:3',
          phase: 'eating',
          createdAtSec: t - 7,
          eatStartAtSec: t - 0.5,
          eatEndAtSec: t + 5.5,
          isPerfect: true,
        },
      ],
      recentDeliveries: [perfEvent],
      nextDeliverySeq: 3,
      totalDeliveries: 2,
    };

    const scene = evaluateRoomScene(snap, t + 0.1, MOCK_MANIFEST_V1_8DIR, { visualState: vs });
    const cookingDish = scene.drawList.find((d) => d.kind === 'cookingDish');
    const shelfPlate = scene.drawList.find((d) => d.kind === 'shelfPlate');
    const waiter = scene.drawList.find((d) => d.kind === 'waiter');
    const tablePlate = scene.drawList.find((d) => d.kind === 'tablePlate');

    expect(cookingDish?.kind === 'cookingDish' && cookingDish.isPerfect).toBe(true);
    expect(shelfPlate?.kind === 'shelfPlate' && shelfPlate.isPerfect).toBe(true);
    expect(waiter?.kind === 'waiter' && waiter.carryingIsPerfect).toBe(true);
    expect(tablePlate?.kind === 'tablePlate' && tablePlate.isPerfect).toBe(true);
    expect(scene.deliveryPopups[0]?.isPerfect).toBe(true);
  });

  it('computes recipe slot tiers (1..9 -> 0, 10..24 -> 1, 25 -> 2) and emits non-overlapping standMilestones on live 10/25 crossings', () => {
    const base = setRecipeLevels(createBusyHallScenario(100), {
      0: 1,
      1: 9,
      2: 10,
      3: 24,
      4: 25,
      5: 0,
    });

    // Initial mount never produces false milestones even when stands are already >= 10 or 25
    const vs = createRoomVisualState();
    const initScene = evaluateRoomScene(base, 100, MOCK_MANIFEST_V1_8DIR, { visualState: vs });
    expect(initScene.standMilestones).toHaveLength(0);

    const tiers = initScene.drawList
      .filter((d) => d.kind === 'recipeSlot')
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((d) => (d.kind === 'recipeSlot' ? { slot: d.slotIndex, tier: d.tier } : null));
    expect(tiers).toEqual([
      { slot: 0, tier: 0 },
      { slot: 1, tier: 0 },
      { slot: 2, tier: 1 },
      { slot: 3, tier: 1 },
      { slot: 4, tier: 2 },
    ]);

    // Live crossing: slot 1 (9 -> 10) and slot 2 (10 -> 25), adjacent slots get separate stackSlots
    const crossed = setRecipeLevels(base, { 1: 10, 2: 25 });
    const sCross = evaluateRoomScene(crossed, 100.1, MOCK_MANIFEST_V1_8DIR, { visualState: vs });
    expect(sCross.standMilestones).toHaveLength(2);
    expect(sCross.standMilestones[0]).toMatchObject({
      slotIndex: 1,
      threshold: 10,
      level: 10,
      stackSlot: 0,
    });
    expect(sCross.standMilestones[1]).toMatchObject({
      slotIndex: 2,
      threshold: 25,
      level: 25,
      stackSlot: 1,
    });
    expect(sCross.standMilestones[1].y - sCross.standMilestones[0].y).toBe(103 - 14);

    // Non-adjacent simultaneous crossing does not need to stack (or caps cleanly at MAX_STAND_MILESTONES = 3)
    const vsCap = createRoomVisualState();
    const beforeCap = setRecipeLevels(base, { 0: 9, 1: 9, 2: 9, 3: 9 });
    evaluateRoomScene(beforeCap, 100, MOCK_MANIFEST_V1_8DIR, { visualState: vsCap });
    const fourCross = setRecipeLevels(beforeCap, { 0: 10, 1: 10, 2: 10, 3: 10 });
    const sCap = evaluateRoomScene(fourCross, 100.1, MOCK_MANIFEST_V1_8DIR, { visualState: vsCap });
    expect(MAX_STAND_MILESTONES).toBe(3);
    expect(sCap.standMilestones).toHaveLength(3);

    // reducedMotion: true keeps milestone y stationary over time
    const vsRM = createRoomVisualState();
    const beforeRM = setRecipeLevels(base, { 0: 9 });
    evaluateRoomScene(beforeRM, 100, MOCK_MANIFEST_V1_8DIR, { visualState: vsRM, reducedMotion: true });
    const afterRM = setRecipeLevels(beforeRM, { 0: 10 });
    const rm0 = evaluateRoomScene(afterRM, 100.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsRM,
      reducedMotion: true,
    }).standMilestones[0];
    const rmMid = evaluateRoomScene(afterRM, 100.8, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsRM,
      reducedMotion: true,
    }).standMilestones[0];
    expect(rm0.reducedMotion).toBe(true);
    expect(rmMid.y).toBe(rm0.y);

    // resetVisualState: true suppresses milestone popup
    const vsReset = createRoomVisualState();
    evaluateRoomScene(setRecipeLevels(base, { 0: 9 }), 100, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReset,
    });
    const sReset = evaluateRoomScene(setRecipeLevels(base, { 0: 10 }), 100.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReset,
      resetVisualState: true,
    });
    expect(sReset.standMilestones).toHaveLength(0);

    // cityIndex change suppresses milestone popup
    const vsCity = createRoomVisualState();
    evaluateRoomScene(setRecipeLevels(base, { 0: 9 }), 100, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsCity,
    });
    const cityChanged: RoomViewSnapshot = {
      ...setRecipeLevels(base, { 0: 10 }),
      cityIndex: 1,
    };
    const sCity = evaluateRoomScene(cityChanged, 100.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsCity,
    });
    expect(sCity.standMilestones).toHaveLength(0);
  });
});

describe('Node scene preparation timing (200 frames, 8-seat dense hall)', () => {
  it('evaluates 200 dense 8-seat frames with valid sorted scenes and P95 < 15 ms', () => {
    const visualState = createRoomVisualState();
    const base = createSixOfSixScenario(120);
    const denseSnap: RoomViewSnapshot = {
      ...base,
      openTables: 4,
      recentDeliveries: [
        makeDeliveryEvent(2, 120.05, { seatId: 0, tableIndex: 0, seatIndex: 0 }),
        makeDeliveryEvent(3, 120.1, { seatId: 3, tableIndex: 1, seatIndex: 1 }),
      ],
      nextDeliverySeq: 4,
      totalDeliveries: 3,
    };

    evaluateRoomScene(denseSnap, 120, realManifest, { visualState });

    const timingsMs: number[] = [];
    for (let frame = 1; frame <= 200; frame++) {
      const tSec = 120 + frame * 0.05;
      const start = performance.now();
      const scene = evaluateRoomScene(denseSnap, tSec, realManifest, { visualState });
      const elapsed = performance.now() - start;
      timingsMs.push(elapsed);

      expect(scene.drawList.length).toBeGreaterThan(0);
      for (let i = 1; i < scene.drawList.length; i++) {
        expect(compareDrawItems(scene.drawList[i - 1], scene.drawList[i])).toBeLessThanOrEqual(0);
      }
    }

    const sorted = timingsMs.slice().sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
    // Log P50/P95 so test output reports exact measured values
    console.info(
      `[serviceVisuals perf] 200 frames (8 seats): P50=${p50.toFixed(3)}ms, P95=${p95.toFixed(3)}ms`,
    );

    expect(Number.isFinite(p50)).toBe(true);
    expect(Number.isFinite(p95)).toBe(true);
    expect(p95).toBeLessThan(15);
  });
});

it('carries a single dish to the reserved shelf without a second flight', () => {
  const snap: RoomViewSnapshot = {
    ...createBusyHallScenario(50),
    waiters: [],
    chefs: [{ chefIndex: 0, hireOrder: 0, busy: true, orderId: 'meal', recipeSlot: 0,
      cookStartAtSec: 47, cookEndAtSec: 50 }],
    orders: [{ orderId: 'meal', seatId: 0, tableIndex: 0, recipeSlot: 0, recipeId: '0:0',
      phase: 'cooking', createdAtSec: 46, cookStartAtSec: 47, cookEndAtSec: 50,
      chefIndex: 0, shelfSlot: 3 }],
  };
  const frame = (t: number) => evaluateRoomScene(snap, t, MOCK_MANIFEST_V1_8DIR).drawList;
  const moving = frame(49.6);
  const chef = moving.find(d => d.kind === 'chef');
  const dish = moving.find(d => d.kind === 'cookingDish');
  expect(chef?.clip).toBe('walk');
  expect(Math.abs(dish!.x - chef!.x)).toBeLessThan(16);
  expect(moving.some(d => d.kind === 'shelfPlate')).toBe(false);
  const arrived = frame(50);
  expect(arrived.filter(d => d.kind === 'shelfPlate')).toMatchObject([{ shelfSlot: 3 }]);
  expect(arrived.some(d => d.kind === 'plateFlight' || d.kind === 'cookingDish')).toBe(false);
});

it('keeps all old stations and limits both drawing and touches for new restaurants', () => {
  const initial = createInitialGameState();
  const old = sanitizeGameState({ ...initial, restaurantSize: undefined, cityIndex: 2,
    recipes: initial.recipes.map(r => ({ ...r, level: 12, machines: 1 })) });
  expect(old.restaurantSize).toBe(6);
  expect(old.cityIndex).toBe(2);
  expect(old.recipes[5]).toMatchObject({ level: 12, machines: 1 });
  for (const restaurantSize of [2, 3, 4, 5, 6]) {
    for (const state of [initial, old]) {
      const snap = adaptRoomView(selectRoomView({ ...state, restaurantSize }));
      const scene = evaluateRoomScene(snap, 0, MOCK_MANIFEST_V1_8DIR);
      const targets = computeRoomTouchTargets(createTouchViewport(375, 700), snap, scene);
      const count = state === initial ? 1 : restaurantSize;
      expect(scene.drawList.filter(d => d.kind === 'recipeSlot')).toHaveLength(count);
      expect(targets.filter(t => t.kind === 'stand')).toHaveLength(count);
    }
  }
});

it('marks only affordable single-level upgrades even in bulk mode', () => {
  const initial = startServicePure(createInitialGameState());
  const cost = getRecipeLevelCost(0, 1, initial.cityIndex, initial.tour);
  const badges = (cash: number, level = 1) => {
    const state = { ...initial, cash, buyMode: 'x10' as const };
    state.recipes = [{ ...initial.recipes[0], level }, initial.recipes[1], initial.recipes[2], initial.recipes[3], initial.recipes[4], initial.recipes[5]];
    return adaptRoomView(selectRoomView(state)).recipes.filter(r => r.canUpgrade).map(r => r.slotIndex);
  };
  expect(badges(cost - 1)).toEqual([]);
  expect(badges(cost)).toEqual([0]);
  expect(badges(0)).toEqual([]);
  expect(badges(1_000_000, 10)).toEqual([0]);
  expect(badges(1_000_000, 25)).toEqual([]);
});

it('reveals only the next station square at level 10 and swaps it for equipment after purchase', () => {
  const start = startServicePure(createInitialGameState());
  const state = { ...start, restaurantSize: 4 };
  const check = (cash: number, first: number, second = 0) => {
    state.recipes = [{ ...start.recipes[0], level: first }, { ...start.recipes[1], level: second },
      start.recipes[2], start.recipes[3], start.recipes[4], start.recipes[5]];
    const snap = adaptRoomView(selectRoomView({ ...state, cash }));
    const scene = evaluateRoomScene(snap, 0, MOCK_MANIFEST_V1_8DIR);
    const targets = computeRoomTouchTargets(createTouchViewport(375, 700), snap, scene);
    return [snap.recipes.map(r => r.unlockTile).filter(Boolean),
      targets.filter(t => t.kind === 'stand').map(t => t.rect.width),
      scene.drawList.filter(d => d.kind === 'recipeSlot').length];
  };
  const cost = selectRoomView(state).recipes[1].unlockCost;
  expect(check(cost, 9)).toEqual([[], [154], 1]);
  expect(check(cost - 1, 10)).toEqual([['saving'], [154, 56], 1]);
  expect(check(cost, 10)).toEqual([['ready'], [154, 56], 1]);
  expect(check(0, 10, 1)).toEqual([[], [154, 154], 2]);
  expect(check(0, 10, 10)).toEqual([['saving'], [154, 154, 56], 2]);
});
