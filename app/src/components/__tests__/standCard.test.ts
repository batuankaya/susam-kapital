/* eslint-disable import/first */
/**
 * Neon-2 kabul testleri: StandCard (yerinde yükseltme kartı, 101 R2).
 * - İlk ₺30 Simit Lv1->2 vs ₺40 2. masa (formatRate ile +₺0,14/sn vs +₺0,71/sn)
 * - 9->10 (×2 + sonraki tarif açılır) ve 24->25 (×3 + 25/25 tamamlanır + sıradaki stand hedefi)
 * - Kilitli stand (gerekçe + önceki tarif hedefi) ve yetersiz para (eksik tutar + açık masa önerisi)
 * - Doğrulanmış alım sonrası güncel fiyat/seviye, çift harcama kilidi, save_failed dürüst hatası
 * - Kaydırma koruması (>8 pt alım yapmaz) ve ekran sınırı/büyük yazı/en kenardaki kart kelepçeleme
 */
jest.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: jest.fn() },
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Image: 'Image',
  Linking: { openURL: jest.fn(() => Promise.resolve(true)), canOpenURL: jest.fn(() => Promise.resolve(true)) },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  Text: 'Text',
  View: 'View',
  useWindowDimensions: () => ({ width: 375, height: 667, fontScale: 1 }),
}));
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: 'Canvas',
  FilterMode: { Linear: 1, Nearest: 0 },
  MipmapMode: { None: 0, Nearest: 1, Linear: 2 },
  Path: 'Path',
  Skia: { Path: { Polygon: jest.fn() } },
}));
jest.mock('../../room', () => ({
  RoomV3: 'RoomV3',
}));
jest.mock('../ui', () => ({
  haptic: jest.fn(),
  ProgressBar: 'ProgressBar',
  useReducedMotion: () => false,
}));
jest.mock('../tur3Icons', () => ({
  getTur3IconSource: () => null,
}));
jest.mock('../Icons', () => ({
  ArrowUpIcon: 'ArrowUpIcon',
  CheckIcon: 'CheckIcon',
  ClockIcon: 'ClockIcon',
  CloseIcon: 'CloseIcon',
  CoinIcon: 'CoinIcon',
  LockIcon: 'LockIcon',
}));

import { createInitialGameState } from '../../engine/initialState';
import { getStandIncomePreview, compareFirstRecipeAndSecondTable } from '../../engine/progressionView';
import { formatRate } from '../../engine/format';
import {
  buildStandCardViewModel,
  computeSingleStepDeltaR,
  computeStandCardLayout,
  createStandPurchaseGuard,
  formatStandPurchaseError,
  isDragGesture,
} from '../StandCard';
import { selectHallRowSlice } from '../CourtyardPanel';
import {
  adjustStandAnchorForScroll,
  computeFallbackStandAnchor,
} from '../../screens/BusinessesScreen';
import { snapshotFromGameState } from '../tur3StoreAdapter';
import type { RecipeSlot, Tur3Snapshot } from '../tur3Contract';
import type { RecipeSlotIndex } from '../../room/v3Contract';

const NOW = 1_700_000_000_000;

function makeSnapshot(overrides: Partial<Tur3Snapshot> = {}): Tur3Snapshot {
  const base = snapshotFromGameState(createInitialGameState(NOW), NOW);
  return {
    ...base,
    ...overrides,
    recipes: {
      ...base.recipes,
      ...(overrides.recipes ?? {}),
    },
  };
}

describe('StandCard view model & Neon-1 formatRate contract', () => {
  it('matches Neon-1 progressionView for the first ₺30 recipe vs ₺40 2nd table decision', () => {
    const engineState = createInitialGameState(NOW);
    engineState.cash = 40;
    const snap = snapshotFromGameState(engineState, NOW);

    const cardVm = buildStandCardViewModel(snap, 1);
    const hallRow2 = selectHallRowSlice(snap, 2);
    const engineCmp = compareFirstRecipeAndSecondTable(engineState, NOW);
    const engineStand = getStandIncomePreview(engineState, 0, 'x1', NOW);

    expect(cardVm.buyCost).toBe(30);
    expect(cardVm.formattedPrice).toBe('₺30');
    expect(cardVm.canAfford).toBe(true);
    expect(cardVm.formattedCurrentV).toBe('₺5');
    expect(cardVm.formattedNextV).toBe('₺5,8');
    expect(cardVm.deltaR).toBeCloseTo(engineStand.deltaR, 6);
    expect(cardVm.formattedCurrentR).toBe(formatRate(engineStand.currentR));
    expect(cardVm.formattedProjectedR).toBe(formatRate(engineStand.projectedR));
    expect(cardVm.formattedDeltaR).toBe(engineStand.formattedDeltaR);
    expect(cardVm.formattedDeltaR).toBe('+₺0,14/sn');

    expect(hallRow2.formattedCost).toBe('₺40');
    expect(hallRow2.formattedDeltaR).toBe(engineCmp.secondTable.formattedDeltaR);
    expect(hallRow2.formattedDeltaR).toBe('+₺0,71/sn');
  });

  it('handles 9->10 milestone (×2 & next recipe unlock) and 24->25 milestone (×3 & completion)', () => {
    const lv9Snap = makeSnapshot({
      cash: 500_000,
      recipes: {
        1: { slot: 1, level: 9, floorValueV: 0 },
        2: { slot: 2, level: 0, floorValueV: 0 },
        3: { slot: 3, level: 0, floorValueV: 0 },
        4: { slot: 4, level: 0, floorValueV: 0 },
        5: { slot: 5, level: 0, floorValueV: 0 },
        6: { slot: 6, level: 0, floorValueV: 0 },
      },
    });
    const vm9 = buildStandCardViewModel(lv9Snap, 1);
    expect(vm9.isNextMilestone10).toBe(true);
    expect(vm9.isNextMilestone25).toBe(false);
    expect(vm9.nextThresholdLevel).toBe(10);
    expect(vm9.nextV).toBeGreaterThan(vm9.currentV * 2);
    expect(vm9.deltaR).toBeGreaterThan(0);

    const lv24Snap = makeSnapshot({
      cash: 5_000_000,
      recipes: {
        1: { slot: 1, level: 24, floorValueV: 0 },
        2: { slot: 2, level: 1, floorValueV: 0 },
        3: { slot: 3, level: 0, floorValueV: 0 },
        4: { slot: 4, level: 0, floorValueV: 0 },
        5: { slot: 5, level: 0, floorValueV: 0 },
        6: { slot: 6, level: 0, floorValueV: 0 },
      },
    });
    const vm24 = buildStandCardViewModel(lv24Snap, 1);
    expect(vm24.isNextMilestone10).toBe(false);
    expect(vm24.isNextMilestone25).toBe(true);
    expect(vm24.nextThresholdLevel).toBe(25);
    expect(vm24.nextV).toBeGreaterThan(vm24.currentV);

    const lv25Snap = makeSnapshot({
      cash: 5_000_000,
      recipes: {
        ...lv24Snap.recipes,
        1: { slot: 1, level: 25, floorValueV: 0 },
      },
    });
    const vm25 = buildStandCardViewModel(lv25Snap, 1);
    expect(vm25.isComplete).toBe(true);
    expect(vm25.blockedReason).toContain('25/25');
    expect(vm25.targetKind).toBe('focus_slot');
    expect(vm25.targetSlot).toBe(2);
    expect(vm25.deltaR).toBe(0);
    expect(vm25.formattedDeltaR).toBe('₺0/sn');
  });

  it('shows prerequisite reason and previous stand target for locked stands', () => {
    const snap = makeSnapshot({ cash: 10_000 });
    const vmLocked = buildStandCardViewModel(snap, 2);
    expect(vmLocked.isLocked).toBe(true);
    expect(vmLocked.canUnlockByPrev).toBe(false);
    expect(vmLocked.canAfford).toBe(false);
    expect(vmLocked.blockedReason).toContain('Simit Sv.10');
    expect(vmLocked.targetKind).toBe('focus_slot');
    expect(vmLocked.targetSlot).toBe(1);
    expect(vmLocked.targetLabel).toContain('Simit');
  });

  it('shows missing cash and suggests open_hall when next table is affordable', () => {
    const snap = makeSnapshot({
      cash: 45,
      tablesUnlocked: 1,
      recipes: {
        1: { slot: 1, level: 10, floorValueV: 0 },
        2: { slot: 2, level: 0, floorValueV: 0 },
        3: { slot: 3, level: 0, floorValueV: 0 },
        4: { slot: 4, level: 0, floorValueV: 0 },
        5: { slot: 5, level: 0, floorValueV: 0 },
        6: { slot: 6, level: 0, floorValueV: 0 },
      },
    });
    const vm = buildStandCardViewModel(snap, 2);
    expect(vm.isLocked).toBe(true);
    expect(vm.canUnlockByPrev).toBe(true);
    expect(vm.canAfford).toBe(false);
    expect(vm.missingCash).toBe(255);
    expect(vm.blockedReason).toContain('eksik');
    expect(vm.targetKind).toBe('open_hall');
    expect(vm.targetTableIndex).toBe(1);
    expect(vm.targetLabel).toContain('Masa 2');
  });

  it('computes single-step deltaR accurately for unlock and refreshes next price on consecutive upgrades', () => {
    const snap1 = makeSnapshot({
      cash: 100,
      recipes: {
        1: { slot: 1, level: 1, floorValueV: 0 },
        2: { slot: 2, level: 0, floorValueV: 0 },
        3: { slot: 3, level: 0, floorValueV: 0 },
        4: { slot: 4, level: 0, floorValueV: 0 },
        5: { slot: 5, level: 0, floorValueV: 0 },
        6: { slot: 6, level: 0, floorValueV: 0 },
      },
    });
    const vm1 = buildStandCardViewModel(snap1, 1);
    expect(vm1.buyCost).toBe(30);

    // After confirmed upgrade Lv1 -> Lv2 (cash 100 -> 70), card refreshes in place with new price
    const snap2 = makeSnapshot({
      cash: 70,
      recipes: {
        ...snap1.recipes,
        1: { slot: 1, level: 2, floorValueV: 0 },
      },
    });
    const vm2 = buildStandCardViewModel(snap2, 1);
    expect(vm2.level).toBe(2);
    expect(vm2.buyCost).toBeGreaterThan(vm1.buyCost);
    expect(vm2.canAfford).toBe(true);
    expect(computeSingleStepDeltaR(snap2, 1).deltaR).toBeGreaterThan(0);
  });
});

describe('StandCard purchase guard, drag guard & error copy', () => {
  it('blocks double spend while a purchase is pending and unlocks afterwards', async () => {
    const guard = createStandPurchaseGuard();
    let resolveFirst!: (val: { ok: boolean }) => void;
    const firstPromise = guard.tryExecute(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveFirst = resolve;
        }),
    );

    expect(guard.isPending()).toBe(true);
    const secondOutcome = await guard.tryExecute(() => ({ ok: true }));
    expect(secondOutcome.status).toBe('ignored_pending');

    resolveFirst({ ok: true });
    const firstOutcome = await firstPromise;
    expect(firstOutcome).toEqual({ status: 'done', result: { ok: true } });
    expect(guard.isPending()).toBe(false);

    const thirdOutcome = await guard.tryExecute(() => ({ ok: true }));
    expect(thirdOutcome).toEqual({ status: 'done', result: { ok: true } });
  });

  it('rejects drag gestures above 8 pt slop and formats save_failed honestly', () => {
    expect(isDragGesture(0, 0)).toBe(false);
    expect(isDragGesture(5, 5)).toBe(false);
    expect(isDragGesture(9, 0)).toBe(true);
    expect(isDragGesture(6, 6)).toBe(true);

    expect(formatStandPurchaseError('save_failed')).toBe('Kaydı doğrulayamadık. Tekrar dene.');
    expect(formatStandPurchaseError('insufficient_cash')).toBe('Yetersiz nakit.');
    expect(formatStandPurchaseError('prerequisite_not_met')).toContain('Sv.10');
  });
});

describe('StandCard viewport clamping, large font & scrolled room anchor', () => {
  const viewports = [
    { name: 'iPhone SE', w: 375, h: 355, contentH: 460 },
    { name: 'iPhone 17 Pro', w: 402, h: 497, contentH: 497 },
  ];

  for (const vp of viewports) {
    for (const fontScale of [1, 1.4, 2.0]) {
      it(`keeps all 6 stands (edge-most included) inside ${vp.name} at fontScale=${fontScale}`, () => {
        for (let i = 0; i < 6; i += 1) {
          const slotIdx = i as RecipeSlotIndex;
          const anchor = computeFallbackStandAnchor(slotIdx, vp.w, vp.h, 0, vp.contentH);
          const layout = computeStandCardLayout({
            anchor,
            containerW: vp.w,
            containerH: vp.h,
            fontScale,
            compact: vp.h < 400,
          });
          expect(layout.left).toBeGreaterThanOrEqual(8);
          expect(layout.left + layout.width).toBeLessThanOrEqual(vp.w - 8 + 0.01);
          expect(layout.top).toBeGreaterThanOrEqual(8);
          expect(layout.arrowX).toBeGreaterThanOrEqual(18);
          expect(layout.arrowX).toBeLessThanOrEqual(layout.width - 18);
        }
      });
    }
  }

  it('flips card above anchor when near bottom edge and adjusts scrolled anchors without double subtraction', () => {
    const bottomLayout = computeStandCardLayout({
      anchor: { x: 20, y: 340, height: 44 },
      containerW: 375,
      containerH: 355,
      compact: true,
    });
    expect(bottomLayout.flippedAbove).toBe(true);
    expect(bottomLayout.arrowDirection).toBe('down');
    expect(bottomLayout.clampedHorizontal).toBe(true);
    expect(bottomLayout.left).toBe(8);

    // RoomV3 translated container emits anchor with scrollY=0; host visible scrollY=60
    const rawAnchor = { x: 100, y: 140, width: 52, height: 52, scrollY: 0 };
    const adjusted = adjustStandAnchorForScroll(rawAnchor, 60, 375, 355);
    expect(adjusted.y).toBe(80);
    expect(adjusted.scrollY).toBe(60);

    // Applying again with same scrollY=60 does NOT double-subtract
    const adjustedAgain = adjustStandAnchorForScroll(adjusted, 60, 375, 355);
    expect(adjustedAgain.y).toBe(80);
    expect(adjustedAgain.scrollY).toBe(60);

    // Scrolling further to 90 tracks delta cleanly
    const adjustedMore = adjustStandAnchorForScroll(adjustedAgain, 90, 375, 355);
    expect(adjustedMore.y).toBe(50);
    expect(adjustedMore.scrollY).toBe(90);

    // Sanity check slot type coverage
    const slots: RecipeSlot[] = [1, 2, 3, 4, 5, 6];
    expect(slots).toHaveLength(6);
  });
});
