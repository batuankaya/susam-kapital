/* eslint-disable import/first */
/**
 * Neon-2 kabul testleri: Avlu paneli akışı ve dar seçici kararlılığı (101 R1, R4, R5).
 * - Varsayılan tek satırlık toparlanmış panel, servis öncesi tek sessiz satır
 * - İlk bahşiş ipucu ("Masadaki bahşişe dokun"), öncelik yalnız >= 2 bekleyen sipariş
 * - 4 masa sonrası "Tüm masalar açık" + sonraki gelir önerisi (asla "Koltuk yetersiz" yok)
 * - Kilitli masa dokunuşu 0-tabanlı doğru Salon satırını açar ve vurgular (en alt masa #3 dahil)
 * - Stand dokunuşu yalnız kart açar (alım yok), ROOM_HIDDEN teklifçi koruması
 * - Dar seçiciler: değişmeyen satır 60 sn (600 tick) boyunca 0 ek çizim; yoğun panelde >= %30 düşüş
 */
jest.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: jest.fn() },
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Image: 'Image',
  Linking: { openURL: jest.fn(() => Promise.resolve(true)), canOpenURL: jest.fn(() => Promise.resolve(true)) },
  PanResponder: { create: jest.fn(() => ({ panHandlers: {} })) },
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
  Button: 'Button',
  haptic: jest.fn(),
  ProgressBar: 'ProgressBar',
  useReducedMotion: () => false,
}));
jest.mock('../tur3Icons', () => ({
  getTur3IconSource: () => null,
}));
jest.mock('../Icons', () => ({
  ArrowUpIcon: 'ArrowUpIcon',
  BoltIcon: 'BoltIcon',
  CheckIcon: 'CheckIcon',
  ClockIcon: 'ClockIcon',
  CloseIcon: 'CloseIcon',
  CoinIcon: 'CoinIcon',
  LockIcon: 'LockIcon',
}));

import { shallow } from 'zustand/vanilla/shallow';
import { createInitialGameState } from '../../engine/initialState';
import { stepGameState } from '../../engine/tick';
import { startServicePure } from '../../engine/service';
import {
  availableUpgrades,
  nextUpgrades,
  computeNextIncomeSuggestion,
  getHallStatusSummary,
  normalizeCourtyardSection,
  selectCrewHeaderSlice,
  selectCrewUnitSlice,
  selectHallBannerSlice,
  selectHallRowSlice,
  selectPanelHeaderSlice,
  selectStandRowSlice,
  shouldShowPriorityStatus,
  shouldShowScrollHint,
} from '../CourtyardPanel';
import {
  courtyardUiReducer,
  createInitialCourtyardUiState,
} from '../../screens/BusinessesScreen';
import { snapshotFromGameState } from '../tur3StoreAdapter';
import { RECIPE_SLOTS, type Tur3Snapshot } from '../tur3Contract';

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
    priority: {
      ...base.priority,
      ...(overrides.priority ?? {}),
    },
    pendingTips: {
      ...base.pendingTips,
      ...(overrides.pendingTips ?? {}),
    },
  };
}

describe('Courtyard UI reducer & navigation flows', () => {
  it('starts collapsed (single-line panel), opens card on TAP_STAND without expanding panel', () => {
    const initial = createInitialCourtyardUiState();
    expect(initial.subTab).toBe('upgrades');
    expect(initial.panelExpanded).toBe(false);
    expect(initial.standCardSlot).toBeNull();
    expect(initial.firstTipCollected).toBe(false);

    const tapped = courtyardUiReducer(initial, {
      type: 'TAP_STAND',
      slot: 2,
      anchor: { x: 100, y: 120, width: 48, height: 48, scrollY: 0 },
    });
    expect(tapped.standCardSlot).toBe(2);
    expect(tapped.selectedSlot).toBe(2);
    expect(tapped.panelExpanded).toBe(false);
  });

  it('opens Salon and focuses 0-based table index on locked table tap (including bottom table 3)', () => {
    const initial = createInitialCourtyardUiState();
    const afterTable1 = courtyardUiReducer(initial, { type: 'TAP_LOCKED_TABLE', tableIndex: 1 });
    expect(afterTable1.panelExpanded).toBe(true);
    expect(afterTable1.subTab).toBe('hall');
    expect(afterTable1.focusedTableIndex).toBe(1);
    expect(afterTable1.standCardSlot).toBeNull();

    const afterBottomTable = courtyardUiReducer(afterTable1, {
      type: 'TAP_LOCKED_TABLE',
      tableIndex: 3,
    });
    expect(afterBottomTable.panelExpanded).toBe(true);
    expect(afterBottomTable.subTab).toBe('hall');
    expect(afterBottomTable.focusedTableIndex).toBe(3);

    // Clamps out-of-range table indices safely to 0..3
    const clamped = courtyardUiReducer(initial, { type: 'TAP_LOCKED_TABLE', tableIndex: 99 });
    expect(clamped.focusedTableIndex).toBe(3);
  });

  it('applies focus targets for stands, hall, crew and openStandCard', () => {
    const initial = createInitialCourtyardUiState();
    expect(normalizeCourtyardSection('recipes')).toBe('stands');
    expect(normalizeCourtyardSection('tables')).toBe('hall');
    expect(normalizeCourtyardSection('team')).toBe('crew');

    const crewFocus = courtyardUiReducer(initial, {
      type: 'APPLY_FOCUS_TARGET',
      section: 'team',
      rowIndex: 1,
    });
    expect(crewFocus.panelExpanded).toBe(true);
    expect(crewFocus.subTab).toBe('crew');
    expect(crewFocus.focusedCrewIndex).toBe(1);

    const cardFocus = courtyardUiReducer(initial, {
      type: 'APPLY_FOCUS_TARGET',
      section: 'recipes',
      rowIndex: 0,
      openStandCard: true,
    });
    expect(cardFocus.standCardSlot).toBe(1);
    expect(cardFocus.standCardAnchor).not.toBeNull();
    expect(cardFocus.panelExpanded).toBe(false);
  });

  it('closes StandCard on ROOM_HIDDEN while preserving activeOfferId when offerer/ad window owns screen', () => {
    const withOffer = courtyardUiReducer(
      courtyardUiReducer(createInitialCourtyardUiState(), {
        type: 'TAP_STAND',
        slot: 1,
        anchor: { x: 40, y: 80 },
      }),
      { type: 'OPEN_OFFERER', offerId: 'offer_1' },
    );
    expect(withOffer.standCardSlot).toBeNull();
    expect(withOffer.activeOfferId).toBe('offer_1');

    const hiddenForOffer = courtyardUiReducer(withOffer, {
      type: 'ROOM_HIDDEN',
      preserveOfferer: true,
    });
    expect(hiddenForOffer.activeOfferId).toBe('offer_1');

    const hiddenForTabSwitch = courtyardUiReducer(withOffer, { type: 'ROOM_HIDDEN' });
    expect(hiddenForTabSwitch.activeOfferId).toBeNull();
  });
});

describe('CourtyardPanel status rules (first tip, priority >=2, 4 tables open, scroll hint)', () => {
  it('shows the tip amount (no tip hint text, user decision) on first pending tip and switches to summary after collection', () => {
    const snap = makeSnapshot({
      serviceStarted: true,
      pendingTips: {
        count: 1,
        totalCash: 15,
        byTable: [{ tableIndex: 0, count: 1, cash: 15, minRemainingSec: 10 }],
      },
    });
    const firstHeader = selectPanelHeaderSlice(snap, true);
    expect(firstHeader.tipBannerKind).toBe('first_hint');
    expect(firstHeader.tipBannerText).toMatch(/^Bahşiş \+/);

    const afterFirstHeader = selectPanelHeaderSlice(snap, false);
    expect(afterFirstHeader.tipBannerKind).toBe('summary');
    expect(afterFirstHeader.tipBannerText).toContain('Bahşiş');
    expect(afterFirstHeader.tipBannerText).toContain('₺15');
  });

  it('shows priority readiness only when >= 2 waiting orders exist', () => {
    expect(
      shouldShowPriorityStatus({ activeOrderId: null, cooldownRemainingSec: 0, eligibleWaitingCount: 0 }),
    ).toBe(false);
    expect(
      shouldShowPriorityStatus({ activeOrderId: null, cooldownRemainingSec: 0, eligibleWaitingCount: 1 }),
    ).toBe(false);
    expect(
      shouldShowPriorityStatus({ activeOrderId: null, cooldownRemainingSec: 0, eligibleWaitingCount: 2 }),
    ).toBe(true);
    expect(
      shouldShowPriorityStatus({ activeOrderId: 'ord_1', cooldownRemainingSec: 0, eligibleWaitingCount: 0 }),
    ).toBe(true);
    expect(
      shouldShowPriorityStatus({ activeOrderId: null, cooldownRemainingSec: 5, eligibleWaitingCount: 0 }),
    ).toBe(true);
  });

  it('shows "Tüm masalar açık" with next income suggestion after 4 tables open, never "Koltuk yetersiz"', () => {
    const snap = makeSnapshot({
      serviceStarted: true,
      tablesUnlocked: 4,
      bottleneck: 'seat',
      cash: 500,
    });
    const summary = getHallStatusSummary(snap);
    expect(summary.allTablesOpen).toBe(true);
    expect(summary.label).toBe('Tüm masalar açık');
    expect(summary.suggestion).not.toBeNull();
    expect(summary.suggestion?.subtitle).toContain('/sn');

    const banner = selectHallBannerSlice(snap);
    expect(banner.allTablesOpen).toBe(true);
    expect(banner.label).toBe('Tüm masalar açık');
    expect(banner.hasSuggestion).toBe(true);

    const crewHeader = selectCrewHeaderSlice(snap);
    expect(crewHeader.hideSeatWarning).toBe(true);
    expect(crewHeader.statusLabel).toBe('Tüm masalar açık');
    expect(crewHeader.statusLabel).not.toContain('Koltuk yetersiz');

    const panelHeader = selectPanelHeaderSlice(snap, false);
    expect(panelHeader.allTablesOpen).toBe(true);
    expect(panelHeader.statusLabel).toBe('Tüm masalar açık');

    // Suggestion uses Neon-1 formatRate contract
    const suggestion = computeNextIncomeSuggestion(snap);
    expect(suggestion?.subtitle).toMatch(/\+₺[\d,]+[A-Za-z]*\/sn/);
  });

  it('computes scroll hint visibility accurately', () => {
    expect(shouldShowScrollHint(500, 240, 0)).toBe(true);
    expect(shouldShowScrollHint(500, 240, 255)).toBe(false);
    expect(shouldShowScrollHint(200, 240, 0)).toBe(false);
  });
});

describe('Narrow primitive selectors: 0 extra renders on unchanged rows over 60s & >=30% reduction', () => {
  it('produces 0 extra renders for unchanged rows across 60s (600 ticks @ 10Hz) and >=30% reduction in busy panel', () => {
    let state = createInitialGameState(NOW);
    // Start service with 1 completed stand (Simit Lv25), 1 affordable stand (Midye Lv2),
    // 1 locked stand (Lahmacun), 2 open tables, 1 maxed crew (4 chefs)
    state.cash = 10_000;
    state.recipes[0].level = 25;
    state.recipes[1].level = 2;
    state.recipes[2].level = 0; // unlockable only at slot1 Lv10 -> locked
    state.recipes[3].level = 0;
    state.recipes[4].level = 0;
    state.recipes[5].level = 0;
    state.service.tablesOwned = 2;
    state.service.chefsOwned = 4;
    state.service.waitersOwned = 1;
    state = startServicePure(state);

    let nowMs = NOW;
    const initialSnap = snapshotFromGameState(state, nowMs);

    // Track shallow-equality changes per row across 600 ticks (60 simulated seconds)
    const prevStands = RECIPE_SLOTS.map((slot) => selectStandRowSlice(initialSnap, slot));
    const prevHall = [1, 2, 3, 4].map((num) => selectHallRowSlice(initialSnap, num));
    let prevChef = selectCrewUnitSlice(initialSnap, 'chef');
    let prevWaiter = selectCrewUnitSlice(initialSnap, 'waiter');

    const standRenders = [0, 0, 0, 0, 0, 0];
    const hallRenders = [0, 0, 0, 0];
    let chefRenders = 0;
    let waiterRenders = 0;
    let snapshotChanges = 0;
    let lastCash = initialSnap.cash;

    for (let tick = 1; tick <= 600; tick += 1) {
      nowMs += 100;
      state = stepGameState(state, 100, nowMs, { offerVisible: false });
      const snap = snapshotFromGameState(state, nowMs);
      if (snap.cash !== lastCash) {
        snapshotChanges += 1;
        lastCash = snap.cash;
      }

      for (let i = 0; i < RECIPE_SLOTS.length; i += 1) {
        const next = selectStandRowSlice(snap, RECIPE_SLOTS[i]);
        if (!shallow(prevStands[i], next)) {
          standRenders[i] += 1;
          prevStands[i] = next;
        }
      }
      for (let i = 0; i < 4; i += 1) {
        const next = selectHallRowSlice(snap, i + 1);
        if (!shallow(prevHall[i], next)) {
          hallRenders[i] += 1;
          prevHall[i] = next;
        }
      }
      const nextChef = selectCrewUnitSlice(snap, 'chef');
      if (!shallow(prevChef, nextChef)) {
        chefRenders += 1;
        prevChef = nextChef;
      }
      const nextWaiter = selectCrewUnitSlice(snap, 'waiter');
      if (!shallow(prevWaiter, nextWaiter)) {
        waiterRenders += 1;
        prevWaiter = nextWaiter;
      }
    }

    // Confirm real cash ticks occurred during the 60s window
    expect(snapshotChanges).toBeGreaterThan(5);

    // Unchanged rows MUST have exactly 0 extra renders over 60 seconds:
    expect(standRenders[0]).toBe(0); // Completed Simit (25/25)
    expect(standRenders[1]).toBe(0); // Affordable x1 Midye (cost << 10,000)
    expect(standRenders[2]).toBe(0); // Locked Döner (prereq not met)
    expect(standRenders[3]).toBe(0); // Locked Lahmacun
    expect(standRenders[4]).toBe(0); // Locked Baklava
    expect(standRenders[5]).toBe(0); // Locked İskender
    expect(hallRenders[3]).toBe(0);  // Locked Masa 4 (not next to buy)
    expect(chefRenders).toBe(0);     // Maxed chefs (4/4)
    expect(waiterRenders).toBe(0);   // Affordable waiter (cost 100 << 10,000)

    // Compare total row renders vs naive full-snapshot subscription (12 rows * snapshotChanges)
    const naiveRenders = 12 * snapshotChanges;
    const actualRenders =
      standRenders.reduce((a, b) => a + b, 0) +
      hallRenders.reduce((a, b) => a + b, 0) +
      chefRenders +
      waiterRenders;
    const reductionRatio = 1 - actualRenders / naiveRenders;
    expect(reductionRatio).toBeGreaterThanOrEqual(0.3);
  });
});

describe('Yükseltmeler', () => {
  it('sorts single-level prices with expansions, excluding unopened stands and inactive waiters', () => {
    const s = makeSnapshot({ restaurantSize: 2, cash: 500 });
    expect(nextUpgrades(s).map(u => [u.kind, u.price])).toEqual([['stand', 30], ['table', 40], ['chef', 180]]);
    expect(availableUpgrades({ ...s, cash: 29 })).toBe(0);
    expect(availableUpgrades({ ...s, cash: 30 })).toBe(1);
    expect(availableUpgrades({ ...s, cash: 40 })).toBe(2);
    const recipes = { ...s.recipes, 1: { ...s.recipes[1], level: 10 } };
    expect(nextUpgrades({ ...s, recipes }).some(r => r.slot === 2)).toBe(false);
    recipes[2] = { ...recipes[2], level: 1 };
    for (const buyMode of ['x1','x10','max'] as const) {
      const rows = nextUpgrades({ ...s, recipes, buyMode });
      const prices = rows.map(r => r.price);
      expect(prices).toEqual([...prices].sort((a,b) => a-b));
      expect(rows.filter(r => r.kind === 'stand')).toHaveLength(2);
    }
  });
  it('updates after expansion and drops completed categories', () => {
    const s = makeSnapshot({ restaurantSize: 3, waitersHired: 1, cash: 140 });
    expect(nextUpgrades(s).map(u => u.kind)).toEqual(['stand','table','waiter','chef']);
    expect(availableUpgrades(s)).toBe(3);
    const after = { ...s, tablesUnlocked: 2, cash: 100 };
    expect(nextUpgrades(after).find(u => u.kind === 'table')?.price).toBe(600);
    const full = makeSnapshot({ restaurantSize: 3, waitersHired: 4, tablesUnlocked: 4, chefsHired: 4 });
    const recipes = { ...full.recipes, 1: { ...full.recipes[1], level: 25 } };
    expect(nextUpgrades({ ...full, recipes })).toEqual([]);
  });
});
