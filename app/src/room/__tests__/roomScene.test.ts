import { diningLayout } from '../diningLayout';
import { createInitialGameState } from '../../engine/initialState';
import { selectRoomView } from '../../engine/selectors';
import {
  addChefToService,
  addTableToService,
  addWaiterToService,
  startServicePure,
  stepService,
} from '../../engine/service';
import { sanitizeGameState } from '../../engine/sanitize';
import { stepGameState } from '../../engine/tick';
import type { GameState, RoomView } from '../../store/types';
import {
  CLOTHING_DRAW_ORDER,
  FACING_DIRS_4,
  FACING_DIRS_8,
  MOCK_MANIFEST_V1_8DIR,
  PLACEHOLDER_MANIFEST_V1,
  clothingAtlasKey,
  customerWalkAtlasKey,
  hasEightDirAtlas,
  inferSheetCols,
  isValidManifestV1,
  resolveAtlasAnchorPx,
  resolveAtlasFrame,
  selectCustomerVariant,
  type AtlasManifestV1,
  type ClothingSetId,
  type PetId,
} from '../atlasContract';
import {
  CUSTOMER_DOOR_PT,
  SHELF_SLOTS_V3,
  WAITER_HOMES_V3,
} from '../roomLayout';
import { adaptRoomView, createAdapterMemo, parseRecipeSlot } from '../roomViewAdapter';
import {
  CUSTOMER_WALK_IN_SEC,
  CUSTOMER_WALK_OUT_SEC,
  aggregateTableTips,
  clampDisplayActiveSec,
  computePriorityMap,
  createRoomVisualState,
  evaluateRoomScene,
  getValidTipIdsForTable,
  MAX_INTERPOLATION_LEAD_SEC,
  type RoomDrawItem,
} from '../roomEngine';
import { compareDrawItems, verifySeatingOrder } from '../ysort';
import {
  createBusyHallScenario,
  createSixOfSixScenario,
  type RoomOrderView,
  type RoomViewSnapshot,
} from '../v3Contract';

const realManifest = require('../../../assets/tur3/manifest.json') as AtlasManifestV1;

function buildBusyState(): GameState {
  let s = createInitialGameState(1_700_000_000_000);
  s.restaurantSize = 6;
  s = startServicePure(s);
  for (let i = 0; i < 3; i++) s = addTableToService(s);
  for (let i = 0; i < 3; i++) s = addChefToService(s);
  for (let i = 0; i < 3; i++) s = addWaiterToService(s);
  return s;
}

function stepTo(s: GameState, seconds: number, dt = 0.25): GameState {
  let now = s.lastActiveAt;
  for (let t = 0; t < seconds; t += dt) {
    now += dt * 1000;
    s = stepGameState(s, dt * 1000, now);
  }
  return s;
}

describe('adapter + scene with the real engine', () => {
  it('preserves tip amounts and independent expiry across the engine adapter', () => {
    const view = selectRoomView(buildBusyState());
    view.tables[0].tipGroup = {
      tableIndex: 0, tipIds: ['a', 'b'], tipCount: 2, totalAmount: 15,
      earliestExpiresAtSec: 12, minRemainingSec: 12,
      tips: [{ id: 'a', amount: 4, expiresAtSec: 12 }, { id: 'b', amount: 11, expiresAtSec: 15 }],
    };
    const snap = adaptRoomView(view);
    expect(getValidTipIdsForTable(snap, 0, 13)).toEqual(['b']);
    expect(aggregateTableTips(snap, 13)[0].totalAmount).toBe(11);
  });

  it('restores an eaten perfect recipe without observing its delivery', () => {
    const view = selectRoomView(buildBusyState());
    Object.assign(view.tables[0].seats[0], {
      status: 'eating', orderId: null, orderStatus: null, recipeId: '0:4',
      isPerfect: true, eatingStartedAtSec: 0, eatingEndsAtSec: 6,
    });
    expect(adaptRoomView(view).orders.find(o => o.seatId === 0)).toMatchObject({
      phase: 'eating', recipeSlot: 4, recipeId: '0:4', isPerfect: true,
    });
  });

  it('parseRecipeSlot parses engine recipe ids', () => {
    expect(parseRecipeSlot('0:5')).toBe(5);
    expect(parseRecipeSlot(null)).toBeNull();
    expect(parseRecipeSlot('0:9')).toBeNull();
  });

  it('keeps invariants over a long busy run (no double seat, single plate, sorted, no NaN)', () => {
    const memo = createAdapterMemo();
    let s = buildBusyState();
    // A single station needs level 10 for two simultaneous portions.
    s = { ...s, recipes: s.recipes.map((r, i) => i === 0 ? { ...r, level: 10 } : r) as unknown as GameState['recipes'] };
    let sawCarry = false;
    let sawEating = false;
    let sawCookParallel = false;
    for (let step = 0; step < 240; step++) {
      s = stepTo(s, 1, 0.25);
      const view = selectRoomView(s);
      const snap = adaptRoomView(view, memo);
      expect(snap.activeTimeSec).toBe(view.activeTimeSec);

      const bySeat = new Set<number>();
      for (const o of snap.orders) {
        expect(bySeat.has(o.seatId)).toBe(false); // one order per seat
        bySeat.add(o.seatId);
        expect(Math.floor(o.seatId / 2)).toBe(o.tableIndex); // right table
        expect(o.tableIndex).toBeLessThan(snap.openTables);
      }
      // single plate per waiter, never two waiters on one order
      const carried = snap.waiters.filter((w) => w.state === 'delivering').map((w) => w.orderId);
      expect(new Set(carried).size).toBe(carried.length);
      if (carried.length > 0) sawCarry = true;
      if (snap.orders.some((o) => o.phase === 'eating')) sawEating = true;
      if (snap.chefs.filter((c) => c.busy).length >= 2) sawCookParallel = true;

      const scene = evaluateRoomScene(snap, view.activeTimeSec, realManifest);
      for (let i = 1; i < scene.drawList.length; i++) {
        expect(compareDrawItems(scene.drawList[i - 1], scene.drawList[i])).toBeLessThanOrEqual(0);
      }
      const ids = scene.drawList.map((d) => d.stableId);
      expect(new Set(ids).size).toBe(ids.length); // no duplicated drawables
      for (let t = 0; t < 4; t++) expect(verifySeatingOrder(ids, t).ok).toBe(true);
      for (const d of scene.drawList as RoomDrawItem[]) {
        expect(Number.isFinite(d.sortY)).toBe(true);
      }
    }
    expect(sawCarry).toBe(true);
    expect(sawEating).toBe(true);
    expect(sawCookParallel).toBe(true);
  });

  it('replaying the same snapshot at a far-later display time stays inside engine timestamps', () => {
    // frame skip: display clock is clamped to motor time + 0.25s
    expect(clampDisplayActiveSec(100, 5)).toBe(100 + MAX_INTERPOLATION_LEAD_SEC);
    expect(clampDisplayActiveSec(100, -3)).toBe(100);
    expect(clampDisplayActiveSec(NaN, 1)).toBe(0 + 1 > 0 ? MAX_INTERPOLATION_LEAD_SEC : 0);
  });

  it('is deterministic: same view + time -> identical scene', () => {
    const s = stepTo(buildBusyState(), 40);
    const view = selectRoomView(s);
    const a = evaluateRoomScene(adaptRoomView(view, createAdapterMemo()), view.activeTimeSec + 0.1, realManifest);
    const b = evaluateRoomScene(adaptRoomView(view, createAdapterMemo()), view.activeTimeSec + 0.1, realManifest);
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  it('trusts the engine eligible-id list for priority selection (head excluded)', () => {
    let found: RoomView | null = null;
    let s = buildBusyState();
    for (let i = 0; i < 400 && !found; i++) {
      s = stepTo(s, 1);
      const v = selectRoomView(s);
      if (v.priority.eligibleOrderIds.length > 0) found = v;
    }
    if (!found) return; // engine did not queue >=2 in this scenario; covered by the synthetic test below
    const snap = adaptRoomView(found);
    const { eligibleOrderIds } = computePriorityMap(snap, snap.activeTimeSec);
    expect([...eligibleOrderIds].sort()).toEqual([...found.priority.eligibleOrderIds].sort());
  });
});

function makeSnap(partial: Partial<RoomViewSnapshot>): RoomViewSnapshot {
  const base = adaptRoomView(selectRoomView(buildBusyState()));
  return { ...base, ...partial };
}

describe('priority, tips, offerer (synthetic snapshots)', () => {
  const queued = (id: string, seat: number, createdAtSec: number) => ({
    orderId: id,
    seatId: seat as 0,
    tableIndex: Math.floor(seat / 2) as 0,
    recipeSlot: 0 as const,
    recipeId: '0:0',
    phase: 'queued' as const,
    createdAtSec,
  });

  it('needs >= 2 queued orders; head never eligible; one priority at a time; cooldown', () => {
    const one = makeSnap({
      orders: [queued('ord_1', 0, 1)],
      priority: { activeOrderId: null, cooldownEndsAtSec: 0 },
    });
    expect(computePriorityMap(one, 10).eligibleOrderIds.size).toBe(0);

    const three = makeSnap({
      orders: [queued('ord_1', 0, 1), queued('ord_2', 1, 2), queued('ord_3', 2, 3)],
      priority: { activeOrderId: null, cooldownEndsAtSec: 0 },
    });
    const m = computePriorityMap(three, 10);
    expect([...m.eligibleOrderIds].sort()).toEqual(['ord_2', 'ord_3']);
    expect(m.eligibleOrderIds.has('ord_1')).toBe(false);

    const cooling = makeSnap({
      orders: three.orders,
      priority: { activeOrderId: null, cooldownEndsAtSec: 25 },
    });
    const c = computePriorityMap(cooling, 10);
    expect(c.eligibleOrderIds.size).toBe(0);
    expect(c.hud.cooldownRemainingSec).toBeCloseTo(15);

    const active = makeSnap({
      orders: three.orders,
      priority: { activeOrderId: 'ord_3', cooldownEndsAtSec: 25 },
    });
    expect(computePriorityMap(active, 10).hud.activePriorityOrderId).toBe('ord_3');
  });

  it('drops stale engine-eligible ids that are no longer queued', () => {
    const snap = makeSnap({
      orders: [queued('ord_1', 0, 1), queued('ord_2', 1, 2)],
      priority: { activeOrderId: null, cooldownEndsAtSec: 0, eligibleOrderIds: ['ord_2', 'ord_9'] },
    });
    expect([...computePriorityMap(snap, 5).eligibleOrderIds]).toEqual(['ord_2']);
  });

  it('merges 12s tips into one target per table and only emits unexpired ids', () => {
    const snap = makeSnap({
      tips: [
        { tipId: 'tip_1', tableIndex: 0, amount: 4, createdAtSec: 0, expiresAtSec: 12 },
        { tipId: 'tip_2', tableIndex: 0, amount: 6, createdAtSec: 3, expiresAtSec: 15 },
        { tipId: 'tip_3', tableIndex: 1, amount: 5, createdAtSec: 1, expiresAtSec: 13 },
      ],
    });
    const groups = aggregateTableTips(snap, 5);
    expect(groups).toHaveLength(2);
    const g0 = groups.find((g) => g.tableIndex === 0)!;
    expect(g0.tipIds).toEqual(['tip_1', 'tip_2']);
    expect(g0.totalAmount).toBe(10);
    expect(getValidTipIdsForTable(snap, 0, 13)).toEqual(['tip_2']);
    expect(getValidTipIdsForTable(snap, 0, 16)).toEqual([]);
    expect(getValidTipIdsForTable(snap, 2, 5)).toEqual([]);
  });

  it('offerer arrives, waits, leaves from engine timestamps; not tappable while leaving', () => {
    const base = makeSnap({});
    const mk = (nowSec: number, phase: 'arriving' | 'waiting' | 'leaving') =>
      evaluateRoomScene(
        {
          ...base,
          offerer: {
            active: true,
            offerId: 'offer_1',
            rewardCash: 100,
            appearedAtSec: 100,
            expiresAtSec: 125,
            phase,
          },
        },
        nowSec,
        realManifest,
      ).offererUi;
    expect(mk(100.5, 'arriving').phase).toBe('arriving');
    expect(mk(124, 'leaving').tappable).toBe(false);
    expect(mk(110, 'waiting').tappable).toBe(true);
    expect(mk(110, 'waiting').offerId).toBe('offer_1');
    const gone = evaluateRoomScene(
      { ...base, offerer: { active: true, offerId: 'offer_1', rewardCash: 1, appearedAtSec: 100, expiresAtSec: 125 } },
      130,
      realManifest,
    ).offererUi;
    expect(gone.visible).toBe(false);
    expect(gone.tappable).toBe(false);
  });

  it('adaptRoomView -> evaluateRoomScene preserves cash and income_boost_x2 offerer payloads and defaults legacy to cash', () => {
    const cashView = selectRoomView(buildBusyState());
    cashView.activeTimeSec = 105;
    cashView.offerMan = {
      offerId: 'offer_cash',
      rewardKind: 'cash',
      rewardCash: 1250,
      spawnedAtSec: 100,
      expiresAtSec: 125,
      remainingSec: 20,
      watching: false,
      phase: 'waving',
      phaseProgress: 0.14,
      freeWithRemoveAds: false,
      tappable: true,
    };
    const cashScene = evaluateRoomScene(adaptRoomView(cashView), 105, MOCK_MANIFEST_V1_8DIR);
    expect(cashScene.offererUi).toMatchObject({
      visible: true,
      offerId: 'offer_cash',
      rewardKind: 'cash',
      rewardCash: 1250,
      phase: 'waiting',
      tappable: true,
    });

    const boostView = selectRoomView(buildBusyState());
    boostView.activeTimeSec = 108;
    boostView.offerMan = {
      offerId: 'offer_boost',
      rewardKind: 'income_boost_x2',
      boostSec: 600,
      rewardCash: 0,
      spawnedAtSec: 100,
      expiresAtSec: 125,
      remainingSec: 17,
      watching: false,
      phase: 'waving',
      phaseProgress: 0.28,
      freeWithRemoveAds: false,
      tappable: true,
    };
    const boostScene = evaluateRoomScene(adaptRoomView(boostView), 108, MOCK_MANIFEST_V1_8DIR);
    expect(boostScene.offererUi).toMatchObject({
      visible: true,
      offerId: 'offer_boost',
      rewardKind: 'income_boost_x2',
      boostSec: 600,
      rewardCash: 0,
      phase: 'waiting',
      tappable: true,
    });

    // Legacy untyped offerer (rewardKind omitted) defaults to 'cash'
    const legacyView = selectRoomView(buildBusyState());
    legacyView.activeTimeSec = 104;
    legacyView.offerMan = {
      offerId: 'offer_legacy',
      rewardCash: 400,
      spawnedAtSec: 100,
      expiresAtSec: 125,
      remainingSec: 21,
      watching: false,
      phase: 'waving',
      phaseProgress: 0.1,
      freeWithRemoveAds: false,
      tappable: true,
    };
    const legacyScene = evaluateRoomScene(adaptRoomView(legacyView), 104, MOCK_MANIFEST_V1_8DIR);
    expect(legacyScene.offererUi.rewardKind).toBe('cash');
    expect(legacyScene.offererUi.boostSec).toBeUndefined();
  });

  it('offerer tappable for first 23s (arriving + waiting), non-tappable at 23s leaving, and watchingAd blocks tap in all phases', () => {
    const base = makeSnap({});

    // Omitted explicit phase/tappable derives from timestamps: 0..23s tappable, >=23s leaving & non-tappable
    const arriving = evaluateRoomScene(
      {
        ...base,
        offerer: { active: true, offerId: 'off_w', rewardCash: 50, appearedAtSec: 100, expiresAtSec: 125 },
      },
      101,
      MOCK_MANIFEST_V1_8DIR,
    ).offererUi;
    expect(arriving.phase).toBe('arriving');
    expect(arriving.tappable).toBe(true);

    const waiting = evaluateRoomScene(
      {
        ...base,
        offerer: { active: true, offerId: 'off_w', rewardCash: 50, appearedAtSec: 100, expiresAtSec: 125 },
      },
      122.9,
      MOCK_MANIFEST_V1_8DIR,
    ).offererUi;
    expect(waiting.phase).toBe('waiting');
    expect(waiting.tappable).toBe(true);

    const at23s = evaluateRoomScene(
      {
        ...base,
        offerer: { active: true, offerId: 'off_w', rewardCash: 50, appearedAtSec: 100, expiresAtSec: 125 },
      },
      123,
      MOCK_MANIFEST_V1_8DIR,
    ).offererUi;
    expect(at23s.phase).toBe('leaving');
    expect(at23s.remainingSec).toBe(2);
    expect(at23s.tappable).toBe(false);

    // watchingAd: true sets tappable === false in arriving, waiting, and past 25s (while staying visible)
    for (const [sec, phase] of [
      [101, 'arriving'],
      [110, 'waiting'],
      [130, 'waiting'],
    ] as const) {
      const watching = evaluateRoomScene(
        {
          ...base,
          offerer: {
            active: true,
            offerId: 'off_ad',
            rewardKind: 'income_boost_x2',
            boostSec: 600,
            rewardCash: 0,
            appearedAtSec: 100,
            expiresAtSec: 125,
            phase,
            watchingAd: true,
          },
        },
        sec,
        MOCK_MANIFEST_V1_8DIR,
      ).offererUi;
      expect(watching.visible).toBe(true);
      expect(watching.tappable).toBe(false);
    }
  });

  it('visual clock lead (+0.25s) never alters offerId, rewardKind, rewardCash, boostSec, or engine phase/tappable', () => {
    const scenarios: readonly {
      activeTimeSec: number;
      phase: 'arriving' | 'waving' | 'leaving';
      tappable: boolean;
      rewardKind: 'cash' | 'income_boost_x2';
      rewardCash: number;
      boostSec?: number;
    }[] = [
      { activeTimeSec: 101.9, phase: 'arriving', tappable: true, rewardKind: 'cash', rewardCash: 900 },
      {
        activeTimeSec: 122.85,
        phase: 'waving',
        tappable: true,
        rewardKind: 'income_boost_x2',
        rewardCash: 0,
        boostSec: 600,
      },
      { activeTimeSec: 124.85, phase: 'leaving', tappable: false, rewardKind: 'cash', rewardCash: 900 },
    ];

    for (const sc of scenarios) {
      const view = selectRoomView(buildBusyState());
      view.activeTimeSec = sc.activeTimeSec;
      view.offerMan = {
        offerId: `offer_${sc.phase}`,
        rewardKind: sc.rewardKind,
        boostSec: sc.boostSec,
        rewardCash: sc.rewardCash,
        spawnedAtSec: 100,
        expiresAtSec: 125,
        remainingSec: Math.max(0, 125 - sc.activeTimeSec),
        watching: false,
        phase: sc.phase,
        phaseProgress: 0.5,
        freeWithRemoveAds: false,
        tappable: sc.tappable,
      };
      const snap = adaptRoomView(view);
      const exactUi = evaluateRoomScene(snap, snap.activeTimeSec, MOCK_MANIFEST_V1_8DIR).offererUi;
      const leadSec = clampDisplayActiveSec(snap.activeTimeSec, MAX_INTERPOLATION_LEAD_SEC);
      const leadUi = evaluateRoomScene(snap, leadSec, MOCK_MANIFEST_V1_8DIR).offererUi;

      expect(leadUi.visible).toBe(true);
      expect(leadUi.offerId).toBe(exactUi.offerId);
      expect(leadUi.rewardKind).toBe(exactUi.rewardKind);
      expect(leadUi.rewardCash).toBe(exactUi.rewardCash);
      expect(leadUi.boostSec).toBe(exactUi.boostSec);
      expect(leadUi.phase).toBe(exactUi.phase);
      expect(leadUi.tappable).toBe(exactUi.tappable);
    }
  });
});

const CLOTHING_SETS: readonly ClothingSetId[] = ['susam', 'lale', 'bogaz'];
const PET_IDS: readonly PetId[] = ['serce', 'tekir', 'marti'];

describe('atlas contract v1 on legacy placeholder, real manifest, and 8-dir busy-hall invariants', () => {
  it('verifies legacy 4-dir PLACEHOLDER_MANIFEST_V1 waiter carry row=8 and 12x6 anchors', () => {
    const waiter = PLACEHOLDER_MANIFEST_V1.atlases.waiter;
    const f = resolveAtlasFrame(waiter, 'carry', 'NE', 0.35);
    expect(f.row).toBe(8 + 1);
    expect(f.col).toBe(Math.floor(0.35 * 10) % 6);
    expect(waiter.anchors?.tray?.length).toBe(12 * 6);
    expect(PLACEHOLDER_MANIFEST_V1.version).toBe(1);
  });

  it('validates realManifest dynamically against the v1 contract (cell/foot/density, anchors, and 9 clothing layers)', () => {
    expect(isValidManifestV1(realManifest)).toBe(true);

    const charKeys: string[] = [
      'waiter',
      'chef',
      'customer',
      'offerer',
      ...PET_IDS.map((p) => `pet.${p}`),
      ...CLOTHING_SETS.flatMap((s) => CLOTHING_DRAW_ORDER.map((slot) => clothingAtlasKey('waiter', slot, s))),
      ...CLOTHING_SETS.flatMap((s) => CLOTHING_DRAW_ORDER.map((slot) => clothingAtlasKey('chef', slot, s))),
    ];
    for (const key of charKeys) {
      const entry = realManifest.atlases[key];
      expect(entry).toBeDefined();
      expect(entry.cell).toEqual([128, 128]);
      expect(entry.foot).toEqual([64, 108]);
      expect(entry.density).toBe(2);
    }

    const waiter = realManifest.atlases.waiter;
    const waiterCarry = waiter.clips.carry;
    const waiterCols = inferSheetCols(waiter);
    const waiterColStart = waiterCarry.colStart ?? 0;
    for (let dirIdx = 0; dirIdx < waiter.dirs.length; dirIdx++) {
      const dir = waiter.dirs[dirIdx];
      for (let localFrame = 0; localFrame < waiterCarry.frames; localFrame++) {
        const t = (localFrame + 0.1) / waiterCarry.fps;
        const frame = resolveAtlasFrame(waiter, 'carry', dir, t);
        const expectedCol = waiterColStart + localFrame;
        expect(frame.row).toBe(waiterCarry.row + dirIdx);
        expect(frame.col).toBe(expectedCol);
        expect(frame.srcX).toBe(expectedCol * 128);
        expect(frame.anchorIndex).toBe(frame.row * waiterCols + expectedCol);
        expect(resolveAtlasAnchorPx(waiter, 'tray', frame)).not.toBeNull();

        for (const setId of CLOTHING_SETS) {
          for (const slot of CLOTHING_DRAW_ORDER) {
            const clothEntry = realManifest.atlases[clothingAtlasKey('waiter', slot, setId)];
            const clothFrame = resolveAtlasFrame(clothEntry, 'carry', dir, t);
            expect(clothFrame).toEqual(frame);
          }
        }
      }
    }

    const chef = realManifest.atlases.chef;
    const chefCook = chef.clips.cook;
    for (let dirIdx = 0; dirIdx < chef.dirs.length; dirIdx++) {
      const dir = chef.dirs[dirIdx];
      for (let localFrame = 0; localFrame < chefCook.frames; localFrame++) {
        const t = (localFrame + 0.1) / chefCook.fps;
        const frame = resolveAtlasFrame(chef, 'cook', dir, t);
        expect(resolveAtlasAnchorPx(chef, 'hand', frame)).not.toBeNull();

        for (const setId of CLOTHING_SETS) {
          for (const slot of CLOTHING_DRAW_ORDER) {
            const clothEntry = realManifest.atlases[clothingAtlasKey('chef', slot, setId)];
            const clothFrame = resolveAtlasFrame(clothEntry, 'cook', dir, t);
            expect(clothFrame).toEqual(frame);
          }
        }
      }
    }

    if (hasEightDirAtlas(waiter)) {
      expect(waiter.cols).toBe(14);
      expect(waiter.dirs).toEqual(FACING_DIRS_8);
      expect(waiter.clips.idle.row).toBe(0);
      expect(waiter.clips.walk.row).toBe(0);
      expect(waiter.clips.carry.row).toBe(0);
      expect(waiter.clips.idle.colStart ?? 0).toBe(0);
      expect(waiter.clips.walk.colStart).toBe(2);
      expect(waiter.clips.carry.colStart).toBe(8);
      expect(waiter.anchors?.tray?.length).toBe(8 * 14);

      expect(chef.dirs).toEqual(FACING_DIRS_4);
      expect(chef.cols).toBe(8);
      expect(chef.anchors?.hand?.length).toBe(4 * 8);

      const customer = realManifest.atlases.customer;
      expect(customer.dirs).toEqual(FACING_DIRS_4);
      expect(customer.cols).toBe(2);
      expect(customer.clips.sit).toBeDefined();

      for (const k of ['offerer', ...PET_IDS.map((p) => `pet.${p}`)]) {
        const e = realManifest.atlases[k];
        expect(e.dirs).toEqual(FACING_DIRS_8);
        expect(e.cols).toBe(4);
      }
    }
  });

  it('keeps Y-sort, seating order, finite coords, and non-null anchors over a busy run with MOCK_MANIFEST_V1_8DIR', () => {
    const memo = createAdapterMemo();
    let s = buildBusyState();
    let sawWaiterCarry = false;
    let sawCookingDish = false;

    for (let step = 0; step < 120; step++) {
      s = stepTo(s, 1, 0.25);
      const view = selectRoomView(s);
      const snap = adaptRoomView(view, memo);
      const scene = evaluateRoomScene(snap, view.activeTimeSec, MOCK_MANIFEST_V1_8DIR);

      for (let i = 1; i < scene.drawList.length; i++) {
        expect(compareDrawItems(scene.drawList[i - 1], scene.drawList[i])).toBeLessThanOrEqual(0);
      }
      const ids = scene.drawList.map((d) => d.stableId);
      expect(new Set(ids).size).toBe(ids.length);
      for (let t = 0; t < 4; t++) expect(verifySeatingOrder(ids, t).ok).toBe(true);

      for (const d of scene.drawList as RoomDrawItem[]) {
        expect(Number.isFinite(d.sortY)).toBe(true);
        if ('x' in d) expect(Number.isFinite(d.x)).toBe(true);
        if ('y' in d) expect(Number.isFinite(d.y)).toBe(true);
        if (d.kind === 'waiter' && d.clip === 'carry' && d.frame) {
          sawWaiterCarry = true;
          expect(resolveAtlasAnchorPx(MOCK_MANIFEST_V1_8DIR.atlases.waiter, 'tray', d.frame)).not.toBeNull();
          expect(d.trayPt).not.toBeNull();
        }
        if (d.kind === 'chef' && d.clip === 'cook' && d.frame) {
          sawCookingDish = true;
          expect(resolveAtlasAnchorPx(MOCK_MANIFEST_V1_8DIR.atlases.chef, 'hand', d.frame)).not.toBeNull();
        }
      }
    }
    expect(sawWaiterCarry).toBe(true);
    expect(sawCookingDish).toBe(true);
  });
});

describe('8-seat occupancy, eating cutoff removal, customer walk lifecycle & dish consistency', () => {
  it('maintains seating Y-sort across all 4 tables with 8 seats occupied and multiple concurrent deliveries & eaters', () => {
    const t = 200;
    const base = createSixOfSixScenario(t);
    const snap: RoomViewSnapshot = {
      ...base,
      openTables: 4,
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
          state: 'delivering',
          orderId: 'ord_sim_0',
          recipeSlot: 0,
          seatId: 0,
          tableIndex: 0,
          shelfSlot: 0,
          startAtSec: t - 0.5,
          endAtSec: t + 1.0,
        },
        {
          waiterIndex: 1,
          hireOrder: 1,
          state: 'delivering',
          orderId: 'ord_sim_1',
          recipeSlot: 1,
          seatId: 4,
          tableIndex: 2,
          shelfSlot: 1,
          startAtSec: t - 0.6,
          endAtSec: t + 0.9,
        },
        {
          waiterIndex: 2,
          hireOrder: 2,
          state: 'delivering',
          orderId: 'ord_sim_2',
          recipeSlot: 2,
          seatId: 6,
          tableIndex: 3,
          shelfSlot: 2,
          startAtSec: t - 0.4,
          endAtSec: t + 1.1,
        },
        {
          waiterIndex: 3,
          hireOrder: 3,
          state: 'returning',
          orderId: null,
          recipeSlot: null,
          seatId: 3,
          tableIndex: 1,
          shelfSlot: null,
          startAtSec: t - 0.3,
          endAtSec: t + 1.2,
        },
      ],
      orders: [
        {
          orderId: 'ord_sim_0',
          seatId: 0,
          tableIndex: 0,
          recipeSlot: 0,
          recipeId: 'tr_0',
          phase: 'delivering',
          createdAtSec: t - 6,
          deliverStartAtSec: t - 0.5,
          deliverEndAtSec: t + 1.0,
          waiterIndex: 0,
          customerSeed: 1,
        },
        {
          orderId: 'ord_sim_eat_1',
          seatId: 1,
          tableIndex: 0,
          recipeSlot: 1,
          recipeId: 'tr_1',
          phase: 'eating',
          createdAtSec: t - 9,
          eatStartAtSec: t - 2,
          eatEndAtSec: t + 4,
          customerSeed: 2,
        },
        {
          orderId: 'ord_sim_eat_2',
          seatId: 2,
          tableIndex: 1,
          recipeSlot: 2,
          recipeId: 'tr_2',
          phase: 'eating',
          createdAtSec: t - 9,
          eatStartAtSec: t - 1,
          eatEndAtSec: t + 5,
          customerSeed: 3,
        },
        {
          orderId: 'ord_sim_eat_3',
          seatId: 3,
          tableIndex: 1,
          recipeSlot: 3,
          recipeId: 'tr_3',
          phase: 'eating',
          createdAtSec: t - 8,
          eatStartAtSec: t - 3,
          eatEndAtSec: t + 3,
          customerSeed: 4,
        },
        {
          orderId: 'ord_sim_1',
          seatId: 4,
          tableIndex: 2,
          recipeSlot: 1,
          recipeId: 'tr_1',
          phase: 'delivering',
          createdAtSec: t - 7,
          deliverStartAtSec: t - 0.6,
          deliverEndAtSec: t + 0.9,
          waiterIndex: 1,
          customerSeed: 5,
        },
        {
          orderId: 'ord_sim_eat_5',
          seatId: 5,
          tableIndex: 2,
          recipeSlot: 4,
          recipeId: 'tr_4',
          phase: 'eating',
          createdAtSec: t - 10,
          eatStartAtSec: t - 2.5,
          eatEndAtSec: t + 3.5,
          customerSeed: 6,
        },
        {
          orderId: 'ord_sim_2',
          seatId: 6,
          tableIndex: 3,
          recipeSlot: 2,
          recipeId: 'tr_2',
          phase: 'delivering',
          createdAtSec: t - 5,
          deliverStartAtSec: t - 0.4,
          deliverEndAtSec: t + 1.1,
          waiterIndex: 2,
          customerSeed: 7,
        },
        {
          orderId: 'ord_sim_eat_7',
          seatId: 7,
          tableIndex: 3,
          recipeSlot: 5,
          recipeId: 'tr_5',
          phase: 'eating',
          createdAtSec: t - 11,
          eatStartAtSec: t - 4,
          eatEndAtSec: t + 2,
          customerSeed: 8,
        },
      ],
    };

    const scene = evaluateRoomScene(snap, t, realManifest);
    const ids = scene.drawList.map((d) => d.stableId);
    expect(scene.drawList.filter((d) => d.kind === 'seatedGuest')).toHaveLength(8);
    expect(scene.drawList.filter((d) => d.kind === 'tablePlate')).toHaveLength(5);
    expect(scene.drawList.filter((d) => d.kind === 'waiter' && d.clip === 'carry')).toHaveLength(3);

    for (let tableIdx = 0; tableIdx < 4; tableIdx++) {
      expect(verifySeatingOrder(ids, tableIdx).ok).toBe(true);
    }

    // Explicit full seating chain on Table 1 (both back and front eating)
    const t1Order = [
      ids.indexOf('chair_back_1'),
      ids.indexOf('guest_back_1'),
      ids.indexOf('table_1'),
      ids.indexOf('plate_back_1'),
      ids.indexOf('guest_front_1'),
      ids.indexOf('chair_front_1'),
    ];
    for (let i = 1; i < t1Order.length; i++) {
      expect(t1Order[i - 1]).toBeLessThan(t1Order[i]);
    }
    expect(ids.indexOf('table_1')).toBeLessThan(ids.indexOf('plate_front_1'));
    expect(ids.indexOf('plate_front_1')).toBeLessThan(ids.indexOf('guest_front_1'));
  });

  it('keeps seatedGuest and tablePlate visible through eatProgress 0.05..0.99 (no 82%/88% cutoff)', () => {
    const base = makeSnap({});
    const eatStart = 100;
    const eatEnd = 110;
    const snap: RoomViewSnapshot = {
      ...base,
      orders: [
        {
          orderId: 'ord_eat_full',
          seatId: 2,
          tableIndex: 1,
          recipeSlot: 1,
          recipeId: 'tr_1',
          phase: 'eating',
          createdAtSec: 90,
          eatStartAtSec: eatStart,
          eatEndAtSec: eatEnd,
          isPerfect: true,
          customerSeed: 3,
        },
      ],
    };

    for (const p of [0.05, 0.5, 0.85, 0.9, 0.99]) {
      const nowSec = eatStart + (eatEnd - eatStart) * p;
      const scene = evaluateRoomScene(snap, nowSec, MOCK_MANIFEST_V1_8DIR);
      const guest = scene.drawList.find((d) => d.kind === 'seatedGuest' && d.seatId === 2);
      const plate = scene.drawList.find((d) => d.kind === 'tablePlate' && d.seatId === 2);
      expect(guest?.kind).toBe('seatedGuest');
      expect(plate?.kind).toBe('tablePlate');
      if (guest?.kind === 'seatedGuest') {
        expect(guest.eatProgress).toBeCloseTo(p, 5);
      }
    }
  });

  it('walks queued guests in through the entrance using both customer atlases, seats on completion, and reverses walk-out', () => {
    const visualState = createRoomVisualState();
    const base = makeSnap({ orders: [], chefs: [], waiters: [] });

    // Initial sync with seat 0 & seat 2 empty
    evaluateRoomScene(base, 10, MOCK_MANIFEST_V1_8DIR, { visualState });

    // Two new queued orders arrive -> one customer (seed 2) and one customer_2 (seed 3)
    const arrivingSnap: RoomViewSnapshot = {
      ...base,
      activeTimeSec: 10.1,
      orders: [
        {
          orderId: 'ord_in_0',
          seatId: 0,
          tableIndex: 0,
          recipeSlot: 0,
          recipeId: 'tr_0',
          phase: 'queued',
          createdAtSec: 10.1,
          customerSeed: 2,
        },
        {
          orderId: 'ord_in_2',
          seatId: 2,
          tableIndex: 1,
          recipeSlot: 1,
          recipeId: 'tr_1',
          phase: 'queued',
          createdAtSec: 10.1,
          customerSeed: 3,
        },
      ],
    };

    const sStart = evaluateRoomScene(arrivingSnap, 10.1, MOCK_MANIFEST_V1_8DIR, { visualState });
    const walkersStart = sStart.drawList.filter((d) => d.kind === 'walking_guest');
    expect(walkersStart).toHaveLength(2);
    expect(sStart.drawList.filter((d) => d.kind === 'seatedGuest')).toHaveLength(0);

    const w0 = walkersStart.find((w) => w.kind === 'walking_guest' && w.seatId === 0);
    const w2 = walkersStart.find((w) => w.kind === 'walking_guest' && w.seatId === 2);
    expect(w0?.kind === 'walking_guest' && w0).toMatchObject({
      walkPhase: 'in',
      variant: 'customer',
      atlasKey: customerWalkAtlasKey('customer'),
      clipName: 'walk',
      usedWalkFallback: false,
    });
    expect(w2?.kind === 'walking_guest' && w2).toMatchObject({
      walkPhase: 'in',
      variant: 'customer_2',
      atlasKey: customerWalkAtlasKey('customer_2'),
      clipName: 'walk',
      usedWalkFallback: false,
    });

    // Mid-walk (~0.3s in)
    const sMid = evaluateRoomScene(arrivingSnap, 10.4, MOCK_MANIFEST_V1_8DIR, { visualState });
    const mid0 = sMid.drawList.find((d) => d.kind === 'walking_guest' && d.seatId === 0);
    expect(mid0?.kind === 'walking_guest' && mid0.progress).toBeCloseTo(0.3 / CUSTOMER_WALK_IN_SEC, 4);
    expect(mid0?.kind === 'walking_guest' && mid0.y).toBeGreaterThan(CUSTOMER_DOOR_PT.y);

    // Walk-in completes and guests sit down with matching variants
    const sDone = evaluateRoomScene(arrivingSnap, 10.1 + CUSTOMER_WALK_IN_SEC, MOCK_MANIFEST_V1_8DIR, {
      visualState,
    });
    expect(sDone.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(0);
    const seated0 = sDone.drawList.find((d) => d.kind === 'seatedGuest' && d.seatId === 0);
    const seated2 = sDone.drawList.find((d) => d.kind === 'seatedGuest' && d.seatId === 2);
    expect(seated0?.kind === 'seatedGuest' && seated0.variant).toBe('customer');
    expect(seated2?.kind === 'seatedGuest' && seated2.variant).toBe('customer_2');

    // Guest at seat 2 departs -> walkPhase: 'out' starts with same variant ('customer_2')
    const departingSnap: RoomViewSnapshot = {
      ...arrivingSnap,
      activeTimeSec: 11.0,
      orders: [arrivingSnap.orders[0]],
    };
    const sOutStart = evaluateRoomScene(departingSnap, 11.0, MOCK_MANIFEST_V1_8DIR, { visualState });
    const outWalker = sOutStart.drawList.find((d) => d.kind === 'walking_guest' && d.seatId === 2);
    expect(outWalker?.kind === 'walking_guest' && outWalker).toMatchObject({
      walkPhase: 'out',
      variant: 'customer_2',
      atlasKey: 'customer_2.walk',
      clipName: 'walk',
    });
    if (outWalker?.kind === 'walking_guest') {
      expect(outWalker.x).toBeCloseTo(diningLayout(base.cityIndex, base.recipes.length).seats[2].guestPt.x, 5);
      expect(outWalker.y).toBeCloseTo(diningLayout(base.cityIndex, base.recipes.length).seats[2].guestPt.y, 5);
    }

    // Halfway walking out -> moves toward CUSTOMER_DOOR_PT; completes after CUSTOMER_WALK_OUT_SEC
    const sOutMid = evaluateRoomScene(departingSnap, 11 + 0.8 * CUSTOMER_WALK_OUT_SEC, MOCK_MANIFEST_V1_8DIR, { visualState });
    const outMid = sOutMid.drawList.find((d) => d.kind === 'walking_guest' && d.seatId === 2);
    expect(outMid?.kind === 'walking_guest' && outMid.y).toBeLessThan(diningLayout(base.cityIndex, base.recipes.length).seats[2].guestPt.y);

    const sOutDone = evaluateRoomScene(
      departingSnap,
      11.0 + CUSTOMER_WALK_OUT_SEC,
      MOCK_MANIFEST_V1_8DIR,
      { visualState },
    );
    expect(sOutDone.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(0);
  });

  it('continues walk-in when an order enters cooking mid-walk', () => {
    const visualState = createRoomVisualState();
    const base = makeSnap({ orders: [], chefs: [], waiters: [] });
    evaluateRoomScene(base, 20, MOCK_MANIFEST_V1_8DIR, { visualState });

    const queuedOrder: RoomOrderView = {
      orderId: 'ord_interrupt',
      seatId: 5,
      tableIndex: 2,
      recipeSlot: 2,
      recipeId: 'tr_2',
      phase: 'queued',
      createdAtSec: 20.1,
      customerSeed: 9, // odd -> customer_2
    };
    const sWalk = evaluateRoomScene({ ...base, orders: [queuedOrder] }, 20.1, MOCK_MANIFEST_V1_8DIR, {
      visualState,
    });
    expect(sWalk.drawList.some((d) => d.kind === 'walking_guest' && d.orderId === 'ord_interrupt')).toBe(
      true,
    );

    // Order moves to cooking at 20.3s before walk-in finishes
    const cookingOrder: RoomOrderView = {
      ...queuedOrder,
      phase: 'cooking',
      cookStartAtSec: 20.3,
      cookEndAtSec: 23.3,
      chefIndex: 0,
    };
    const sCook = evaluateRoomScene(
      { ...base, orders: [cookingOrder] },
      20.3,
      MOCK_MANIFEST_V1_8DIR,
      { visualState },
    );
    expect(sCook.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(1);
    const arrived = evaluateRoomScene({ ...base, orders: [cookingOrder] }, 21.0, MOCK_MANIFEST_V1_8DIR, { visualState });
    const seated = arrived.drawList.find((d) => d.kind === 'seatedGuest' && d.seatId === 5);
    expect(seated?.kind === 'seatedGuest' && seated).toMatchObject({
      seatId: 5,
      orderId: 'ord_interrupt',
      orderPhase: 'cooking',
      variant: selectCustomerVariant(9, 'ord_interrupt', 5),
      cookProgress: expect.closeTo(0.7 / 3),
    });
  });

  it('skips walking_guest under reducedMotion, initial mount, resetVisualState, and >1.5s hide/return', () => {
    const base = makeSnap({ orders: [], chefs: [], waiters: [] });
    const queuedSnap: RoomViewSnapshot = {
      ...base,
      orders: [
        {
          orderId: 'ord_skip',
          seatId: 1,
          tableIndex: 0,
          recipeSlot: 0,
          recipeId: 'tr_0',
          phase: 'queued',
          createdAtSec: 30,
          customerSeed: 4,
        },
      ],
    };

    // 1. Initial mount (!visualState.initialized)
    const vsMount = createRoomVisualState();
    const onMount = evaluateRoomScene(queuedSnap, 30, MOCK_MANIFEST_V1_8DIR, { visualState: vsMount });
    expect(onMount.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(0);
    expect(onMount.drawList.some((d) => d.kind === 'seatedGuest' && d.seatId === 1)).toBe(true);

    // 2. reducedMotion: true
    const vsReduced = createRoomVisualState();
    evaluateRoomScene(base, 30, MOCK_MANIFEST_V1_8DIR, { visualState: vsReduced, reducedMotion: true });
    const onReduced = evaluateRoomScene(queuedSnap, 30.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReduced,
      reducedMotion: true,
    });
    expect(onReduced.reducedMotion).toBe(true);
    expect(onReduced.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(0);
    expect(onReduced.drawList.some((d) => d.kind === 'seatedGuest' && d.seatId === 1)).toBe(true);

    // 3. resetVisualState: true (e.g. old save load)
    const vsReset = createRoomVisualState();
    evaluateRoomScene(base, 30, MOCK_MANIFEST_V1_8DIR, { visualState: vsReset });
    const onReset = evaluateRoomScene(queuedSnap, 30.1, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsReset,
      resetVisualState: true,
    });
    expect(onReset.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(0);
    expect(onReset.drawList.some((d) => d.kind === 'seatedGuest' && d.seatId === 1)).toBe(true);

    // 4. Returning from hidden room (> 1.5s time jump)
    const vsHide = createRoomVisualState();
    evaluateRoomScene(base, 30, MOCK_MANIFEST_V1_8DIR, { visualState: vsHide });
    const onReturn = evaluateRoomScene(queuedSnap, 32.0, MOCK_MANIFEST_V1_8DIR, {
      visualState: vsHide,
    });
    expect(onReturn.drawList.filter((d) => d.kind === 'walking_guest')).toHaveLength(0);
    expect(onReturn.drawList.some((d) => d.kind === 'seatedGuest' && d.seatId === 1)).toBe(true);
  });

  it('preserves chef/waiter/pet positions and recipeSlot/cityIndex/isPerfect consistency across counter, shelf, tray, and table', () => {
    const t = 400;
    const base = createBusyHallScenario(t);
    const snap: RoomViewSnapshot = {
      ...base,
      cityIndex: 2,
      chefs: [
        {
          chefIndex: 0,
          hireOrder: 0,
          busy: true,
          orderId: 'ord_c_perf',
          recipeSlot: 2,
          cookStartAtSec: t - 1.25,
          cookEndAtSec: t + 1.75,
        },
        {
          chefIndex: 1,
          hireOrder: 1,
          busy: false,
          orderId: null,
          recipeSlot: null,
          cookStartAtSec: null,
          cookEndAtSec: null,
        },
      ],
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
          state: 'delivering',
          orderId: 'ord_w_perf',
          recipeSlot: 1,
          seatId: 4,
          tableIndex: 2,
          shelfSlot: 0,
          startAtSec: t - 0.5,
          endAtSec: t + 1.0,
          isPerfect: true,
        },
        {
          waiterIndex: 1,
          hireOrder: 1,
          state: 'idle',
          orderId: null,
          recipeSlot: null,
          seatId: null,
          tableIndex: null,
          shelfSlot: null,
          startAtSec: null,
          endAtSec: null,
        },
      ],
      orders: [
        {
          orderId: 'ord_c_perf',
          seatId: 0,
          tableIndex: 0,
          recipeSlot: 2,
          recipeId: '2:2',
          phase: 'cooking',
          createdAtSec: t - 3,
          cookStartAtSec: t - 1.25,
          cookEndAtSec: t + 1.75,
          chefIndex: 0,
          isPerfect: true,
        },
        {
          orderId: 'ord_r_perf',
          seatId: 2,
          tableIndex: 1,
          recipeSlot: 4,
          recipeId: '2:4',
          phase: 'ready',
          createdAtSec: t - 5,
          readyAtSec: t - 1,
          shelfSlot: 3,
          isPerfect: true,
        },
        {
          orderId: 'ord_w_perf',
          seatId: 4,
          tableIndex: 2,
          recipeSlot: 1,
          recipeId: '2:1',
          phase: 'delivering',
          createdAtSec: t - 7,
          deliverStartAtSec: t - 0.5,
          deliverEndAtSec: t + 1.0,
          waiterIndex: 0,
          isPerfect: true,
        },
        {
          orderId: 'ord_e_perf',
          seatId: 5,
          tableIndex: 2,
          recipeSlot: 5,
          recipeId: '2:5',
          phase: 'eating',
          createdAtSec: t - 9,
          eatStartAtSec: t - 2,
          eatEndAtSec: t + 4,
          isPerfect: true,
        },
      ],
      equipped: { hat: 'lale', apron: 'susam', shoes: 'bogaz', pet: 'marti' },
    };

    const scene = evaluateRoomScene(snap, t, MOCK_MANIFEST_V1_8DIR);
    expect(scene.cityIndex).toBe(2);

    const chef0 = scene.drawList.find((d) => d.kind === 'chef' && d.chefIndex === 0);
    expect(chef0?.kind === 'chef' && { x: chef0.x, y: chef0.y }).toEqual({ x: 74, y: 586 });

    const cookDish = scene.drawList.find((d) => d.kind === 'cookingDish' && d.chefIndex === 0);
    expect(cookDish?.kind === 'cookingDish' && cookDish).toMatchObject({
      recipeSlot: 2,
      isPerfect: true,
    });

    const shelfPlate = scene.drawList.find((d) => d.kind === 'shelfPlate' && d.orderId === 'ord_r_perf');
    expect(shelfPlate?.kind === 'shelfPlate' && shelfPlate).toMatchObject({
      shelfSlot: 3,
      recipeSlot: 4,
      isPerfect: true,
      x: SHELF_SLOTS_V3[3].x,
      y: SHELF_SLOTS_V3[3].y,
    });

    const waiter0 = scene.drawList.find((d) => d.kind === 'waiter' && d.waiterIndex === 0);
    const waiter1 = scene.drawList.find((d) => d.kind === 'waiter' && d.waiterIndex === 1);
    expect(waiter0?.kind === 'waiter' && waiter0).toMatchObject({
      carryingRecipeSlot: 1,
      carryingIsPerfect: true,
    });
    expect(waiter0?.kind === 'waiter' && waiter0.trayPt).not.toBeNull();
    expect(waiter1?.kind === 'waiter' && { x: waiter1.x, y: waiter1.y }).toEqual(WAITER_HOMES_V3[1]);

    const pet = scene.drawList.find((d) => d.kind === 'pet');
    expect(pet?.kind === 'pet' && pet).toMatchObject({ petId: 'marti', clip: 'follow' });
    expect(pet?.kind === 'pet' && Number.isFinite(pet.x) && Number.isFinite(pet.y)).toBe(true);

    const tablePlate = scene.drawList.find((d) => d.kind === 'tablePlate' && d.seatId === 5);
    expect(tablePlate?.kind === 'tablePlate' && tablePlate).toMatchObject({
      recipeSlot: 5,
      isPerfect: true,
      x: diningLayout(snap.cityIndex, snap.recipes.length).seats[5].platePt.x,
      y: diningLayout(snap.cityIndex, snap.recipes.length).seats[5].platePt.y,
    });
  });
});

describe('street cart and table service', () => {
  const now = 1_700_000_000_000;
  it('shows one returning guest with one plate and credits once across a reload', () => {
    const start = startServicePure(createInitialGameState(now));
    const mid = stepService(start, 3.85, now, now + 3850);
    expect(mid.totalDeliveries).toBe(0);
    const snap = adaptRoomView(selectRoomView(mid));
    expect(snap.waiters).toHaveLength(0);
    const scene = evaluateRoomScene(snap, 3.85, realManifest);
    const walkers = scene.drawList.filter(d => d.kind === 'walking_guest' && d.walkPhase === 'pickup');
    expect(walkers).toHaveLength(1);
    expect(scene.drawList.filter(d => d.kind === 'seatedGuest')).toHaveLength(1);
    expect(scene.drawList.filter(d => d.kind === 'shelfPlate')).toHaveLength(1);
    const restored = sanitizeGameState(JSON.parse(JSON.stringify(mid)), now + 3850);
    const served = stepService(restored, 0.65, now + 3850, now + 4500);
    expect(served.totalDeliveries).toBe(1);
    expect(served.cash).toBeGreaterThan(start.cash);
    expect(stepService(served, 0.5, now + 4500, now + 5000).totalDeliveries).toBe(1);
  });

  it('starts waiter delivery at the three-station restaurant', () => {
    const start = startServicePure({ ...createInitialGameState(now), restaurantSize: 3 });
    const mid = stepService(start, 3.85, now, now + 3850);
    expect(selectRoomView(mid).waiters[0].status).toBe('carrying');
  });
});
