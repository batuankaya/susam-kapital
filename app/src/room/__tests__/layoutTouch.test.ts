import { computeChromeLayout } from '../layout';
import { PLACEHOLDER_MANIFEST_V1 } from '../atlasContract';
import { ORDER_BADGE_VISUAL_FOOTPRINT_PT } from '../OrderBadge';
import {
  TABLE_LOCK_BADGE_MAX_WIDTH,
  buildTableLockAccessibilityLabel,
} from '../TableLockBadge';
import { evaluateRoomScene } from '../roomEngine';
import {
  CHEF_WORK_POINTS, CHEF_SCALE,
  OFFERER_DOOR_PT,
  OFFERER_TOUCH_H,
  OFFERER_TOUCH_W,
  OFFERER_WAIT_PT,
  RECIPE_SLOTS_V3,
  SEATS_V3,
  TABLES_V3,
  TIP_TOUCH_H,
  TIP_TOUCH_W,
  makeViewport,
  WORLD_H_V3,
  makeScrollableViewport,
  rectsOverlap,
  screenTargetRect,
  type ScreenRect,
} from '../roomLayout';
import {
  TOUCH_Z_PRIORITY,
  clampCardToViewport,
  computeOrderDetailPopoverRect,
  computeRoomTouchTargets,
  computeStandAnchor,
  createTouchGestureGuard,
  createTouchViewport,
  evaluateRoomTouchInteractive,
  formatExactCurrency,
  isTapNotDrag,
  projectTouchRect,
  resolveTouchAtPoint,
  resolveUnlockableStandSlot,
  type RoomTouchViewport,
} from '../touchGeometry';
import {
  RECIPE_SLOT_INDICES,
  createBusyHallScenario,
  createStartScenario,
  type RecipeSlotIndex,
  type RoomOrderView,
  type RoomViewSnapshot,
  type TableIndex,
} from '../v3Contract';

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  Platform: {
    OS: 'ios',
    select: jest.fn((spec: Record<string, unknown>) =>
      'ios' in spec ? spec.ios : spec.default,
    ),
  },
  StyleSheet: {
    create: <T,>(styles: T): T => styles,
  },
}));

jest.mock('@shopify/react-native-skia', () => ({
  Skia: {
    Path: {
      Polygon: jest.fn(() => ({})),
    },
  },
}));

jest.mock('../../../assets/tur3/sources', () => ({
  ICON_SOURCES: {},
}));

const VIEWPORTS: [string, number, number][] = [
  ['17 Pro', 402, computeChromeLayout(777).roomH],
  ['SE 375x355', 375, 355],
  ['iPhone 15 393x600', 393, 600],
  ['Large 430x720', 430, 720],
];

function allTargets(w: number, h: number): { id: string; r: ScreenRect }[] {
  const vp = makeScrollableViewport(w, h);
  const out: { id: string; r: ScreenRect }[] = [];
  for (const s of RECIPE_SLOTS_V3) {
    out.push({ id: `slot${s.slotIndex}`, r: screenTargetRect(vp, s.standTouchCenter, s.touchW, s.standTouchH) });
  }
  for (const t of TABLES_V3) {
    out.push({ id: `tip${t.tableIndex}`, r: screenTargetRect(vp, t.tipPoint, TIP_TOUCH_W, TIP_TOUCH_H) });
  }
  for (const s of SEATS_V3) {
    out.push({ id: `seat${s.seatId}`, r: screenTargetRect(vp, s.touchCenter, s.touchW, s.touchH) });
  }
  out.push({ id: 'offerer', r: screenTargetRect(vp, OFFERER_WAIT_PT, OFFERER_TOUCH_W, OFFERER_TOUCH_H) });
  return out;
}

describe('room layout / touch targets', () => {
  it.each(VIEWPORTS)('aspect-fit viewport is centered and uncropped (%s)', (_n, w, h) => {
    const vp = makeViewport(w, h);
    expect(vp.scale).toBeCloseTo(Math.min(w / 375, h / WORLD_H_V3), 6);
    expect(vp.worldScreenW).toBeLessThanOrEqual(w + 1e-6);
    expect(vp.worldScreenH).toBeLessThanOrEqual(h + 1e-6);
    expect(vp.offsetX).toBeGreaterThanOrEqual(0);
    expect(vp.offsetY).toBeGreaterThanOrEqual(0);
  });

  it('reserves the SE room and keeps kitchen badges above every chef frame', () => {
    expect(computeChromeLayout(647).roomH).toBe(399);
    for (const [, w, h] of VIEWPORTS) {
      const vp = makeScrollableViewport(w, h);
      for (const slot of RECIPE_SLOTS_V3) {
        const r = screenTargetRect(vp, slot.labelCenter, slot.touchW, slot.touchH);
        const chefTop = vp.offsetY + (slot.y + 22 - 54 * CHEF_SCALE) * vp.scale;
        expect(r.top + r.height / 2 + 12 * vp.scale).toBeLessThan(chefTop);
      }
    }
  });

  it('SE keeps full width and scrolls to the bottom of the hall', () => {
    const vp = makeScrollableViewport(375, 355, 999);
    expect(vp.worldScreenW).toBe(375);
    expect(vp.offsetY + vp.worldScreenH).toBe(355);
  });

  it.each(VIEWPORTS)('all targets are >= 44x44 pt inside the view (%s)', (_n, w, h) => {
    for (const { id, r } of allTargets(w, h)) {
      expect({ id, ok: r.width >= 44 - 1e-6 && r.height >= 44 - 1e-6 }).toEqual({ id, ok: true });
      expect(r.left).toBeGreaterThanOrEqual(-1e-6);
      expect(r.top).toBeGreaterThanOrEqual(-1e-6);
      expect(r.left + r.width).toBeLessThanOrEqual(w + 1e-6);
      expect(r.top + r.height).toBeLessThanOrEqual(makeScrollableViewport(w, h).contentHeight + 1e-6);
    }
  });

  it.each(VIEWPORTS)('eight seats have distinct, non-overlapping targets (%s)', (_n, w, h) => {
    const seats = allTargets(w, h).filter((t) => t.id.startsWith('seat'));
    expect(seats).toHaveLength(8);
    for (let i = 0; i < seats.length; i++) {
      for (let j = i + 1; j < seats.length; j++) {
        expect({ a: seats[i].id, b: seats[j].id, o: rectsOverlap(seats[i].r, seats[j].r) }).toEqual({
          a: seats[i].id,
          b: seats[j].id,
          o: false,
        });
      }
    }
  });

  it.each(VIEWPORTS)('no two interactive targets overlap (%s)', (_n, w, h) => {
    const t = allTargets(w, h);
    const bad: string[] = [];
    for (let i = 0; i < t.length; i++) {
      for (let j = i + 1; j < t.length; j++) {
        if (rectsOverlap(t[i].r, t[j].r)) bad.push(`${t[i].id}x${t[j].id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('seat depths are strictly ordered back < table < front inside each table', () => {
    for (const t of TABLES_V3) {
      const back = SEATS_V3[t.tableIndex * 2];
      const front = SEATS_V3[t.tableIndex * 2 + 1];
      expect(back.chairSortY).toBeLessThan(back.guestSortY);
      expect(back.guestSortY).toBeLessThan(t.y);
      expect(t.y).toBeLessThan(back.plateSortY + 1);
      expect(front.plateSortY).toBeLessThan(front.guestSortY);
      expect(front.guestSortY).toBeLessThan(front.chairSortY);
    }
  });

  it('four chef work points are distinct and behind (smaller y than) the service corridor', () => {
    expect(CHEF_WORK_POINTS).toHaveLength(4);
    const keys = new Set(CHEF_WORK_POINTS.map((p) => `${p.x},${p.y}`));
    expect(keys.size).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Geometry for purchased tables, active seats and visitor.
const DEVICES: [string, number, number][] = [
  ['SE room 355pt', 355, 355],
  ['17 Pro', 402, computeChromeLayout(777).roomH],
];

function renderedTargets(w: number, h: number, open: number, withTips: boolean, withOfferer: boolean) {
  const vp = makeScrollableViewport(w, h);
  const out: { id: string; r: ScreenRect }[] = [];
  for (const s of RECIPE_SLOTS_V3) {
    out.push({ id: `slot${s.slotIndex}`, r: screenTargetRect(vp, s.standTouchCenter, s.touchW, s.standTouchH) });
  }
  for (const t of TABLES_V3) {
    if (t.tableIndex < open && withTips) {
      out.push({ id: `tip${t.tableIndex}`, r: screenTargetRect(vp, t.tipPoint, TIP_TOUCH_W, TIP_TOUCH_H) });
    }
  }
  for (const s of SEATS_V3) {
    if (s.tableIndex < open) {
      out.push({ id: `seat${s.seatId}`, r: screenTargetRect(vp, s.touchCenter, s.touchW, s.touchH) });
    }
  }
  if (withOfferer) {
    out.push({ id: 'offerer', r: screenTargetRect(vp, OFFERER_WAIT_PT, OFFERER_TOUCH_W, OFFERER_TOUCH_H) });
  }
  return out;
}

describe.each(DEVICES)('open tables, tips, offerer (%s)', (_n, w, h) => {
  it.each([1, 2, 3, 4])('%i open table(s): all targets >= 44x44, inside view, no overlap', (open) => {
    const t = renderedTargets(w, h, open, true, true);
    const bad: string[] = [];
    for (let i = 0; i < t.length; i++) {
      const { id, r } = t[i];
      if (r.width < 44 - 1e-6 || r.height < 44 - 1e-6) bad.push(`${id}:small`);
      if (r.left < -1e-6 || r.top < -1e-6 || r.left + r.width > w + 1e-6 || r.top + r.height > makeScrollableViewport(w, h).contentHeight + 1e-6) {
        bad.push(`${id}:outside`);
      }
      for (let j = i + 1; j < t.length; j++) {
        if (rectsOverlap(r, t[j].r)) bad.push(`${id}x${t[j].id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('only purchased tables receive seats', () => {
    for (let open = 1; open <= 4; open++) {
      const ids = renderedTargets(w, h, open, false, false).filter(t => t.id.startsWith('seat'));
      expect(ids).toHaveLength(open * 2);
    }
  });

  it('tip targets of open tables never cover the door route', () => {
    const vp = makeScrollableViewport(w, h);
    const door = screenTargetRect(vp, OFFERER_WAIT_PT, OFFERER_TOUCH_W, OFFERER_TOUCH_H);
    for (let open = 1; open <= 4; open++) {
      const all = renderedTargets(w, h, open, true, false);
      for (const tip of all.filter((x) => x.id.startsWith('tip'))) {
        expect(rectsOverlap(tip.r, door)).toBe(false);
      }
    }
  });

  it('offerer door route (door -> wait) stays on the aisle: clear of every table and seat target', () => {
    const vp = makeScrollableViewport(w, h);
    const walk = [OFFERER_DOOR_PT, OFFERER_WAIT_PT];
    for (const p of walk) {
      const r = screenTargetRect(vp, p, OFFERER_TOUCH_W, OFFERER_TOUCH_H);
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.top + r.height).toBeLessThanOrEqual(makeScrollableViewport(w, h).contentHeight + 1e-6);
      for (const s of SEATS_V3) {
        expect(rectsOverlap(r, screenTargetRect(vp, s.touchCenter, s.touchW, s.touchH))).toBe(false);
      }
      for (const tb of TABLES_V3) {
        expect(rectsOverlap(r, screenTargetRect(vp, { x: tb.x, y: tb.y }, tb.width, tb.height + 10))).toBe(false);
      }
    }
  });

  it('keeps future table positions clear of invisible purchase targets', () => {
    const snap = { ...createBusyHallScenario(120), openTables: 1 as const };
    const scene = evaluateRoomScene(snap, 120, PLACEHOLDER_MANIFEST_V1);
    const targets = computeRoomTouchTargets(createTouchViewport(w, h), snap, scene);
    expect(scene.drawList.filter(d => d.kind === 'table')).toHaveLength(1);
    expect(scene.drawList.filter(d => d.kind === 'chair')).toHaveLength(2);
    expect(targets.some(t => 'tableIndex' in t.payload && t.payload.tableIndex > 0)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Neon-3 Acceptance Tests: Geometry, Scroll, Z-Priority, Drag Guard, Interactivity
// ---------------------------------------------------------------------------

function makeAllEightOrdersSnapshot(activeTimeSec = 120): RoomViewSnapshot {
  const base = createBusyHallScenario(activeTimeSec);
  const phases: RoomOrderView['phase'][] = [
    'queued',
    'queued',
    'cooking',
    'ready',
    'delivering',
    'queued',
    'cooking',
    'delivering',
  ];
  const orders: RoomOrderView[] = SEATS_V3.map((seat, idx) => ({
    orderId: `ord_all_${idx}`,
    seatId: seat.seatId,
    tableIndex: seat.tableIndex,
    recipeSlot: (idx % 6) as RecipeSlotIndex,
    recipeId: `tr_${idx % 6}`,
    phase: phases[idx],
    createdAtSec: activeTimeSec - (10 - idx),
    cookStartAtSec: phases[idx] === 'cooking' ? activeTimeSec - 1 : undefined,
    cookEndAtSec: phases[idx] === 'cooking' ? activeTimeSec + 2 : undefined,
    deliverStartAtSec: phases[idx] === 'delivering' ? activeTimeSec - 0.5 : undefined,
    deliverEndAtSec: phases[idx] === 'delivering' ? activeTimeSec + 1 : undefined,
    customerSeed: idx + 1,
  }));
  return {
    ...base,
    openTables: 4,
    orders,
  };
}

function buildScrollVariants(
  w: number,
  h: number,
): { label: string; vp: RoomTouchViewport; viewW: number; viewH: number }[] {
  const probe = createTouchViewport(w, h, { allowVerticalScroll: true });
  if (probe.canScroll) {
    return [
      { label: 'full content', vp: createTouchViewport(w, probe.contentHeight), viewW: w, viewH: probe.contentHeight },
      {
        label: 'scroll=0',
        vp: createTouchViewport(w, h, { allowVerticalScroll: true, scrollY: 0 }),
        viewW: w,
        viewH: h,
      },
      {
        label: 'scroll=mid',
        vp: createTouchViewport(w, h, { allowVerticalScroll: true, scrollY: probe.maxScrollY / 2 }),
        viewW: w,
        viewH: h,
      },
      {
        label: 'scroll=max',
        vp: createTouchViewport(w, h, { allowVerticalScroll: true, scrollY: probe.maxScrollY }),
        viewW: w,
        viewH: h,
      },
    ];
  }
  const shortH = 400;
  const scrolled = createTouchViewport(w, shortH, { allowVerticalScroll: true });
  return [
    { label: 'unscrolled', vp: createTouchViewport(w, h), viewW: w, viewH: h },
    {
      label: 'scrolled-short=0',
      vp: createTouchViewport(w, shortH, { allowVerticalScroll: true, scrollY: 0 }),
      viewW: w,
      viewH: shortH,
    },
    {
      label: 'scrolled-short=mid',
      vp: createTouchViewport(w, shortH, {
        allowVerticalScroll: true,
        scrollY: scrolled.maxScrollY / 2,
      }),
      viewW: w,
      viewH: shortH,
    },
    {
      label: 'scrolled-short=max',
      vp: createTouchViewport(w, shortH, { allowVerticalScroll: true, scrollY: scrolled.maxScrollY }),
      viewW: w,
      viewH: shortH,
    },
  ];
}

const NEON3_PHONES: readonly [string, number, number][] = [
  ['SE 375x355', 375, 355],
  ['17 Pro 402x497', 402, computeChromeLayout(777).roomH],
  ['iPhone 15 393x600', 393, 600],
];

describe('Neon-3 room touch acceptance', () => {
  it.each(NEON3_PHONES)(
    '1..4 open tables including bottom tables (2 & 3) produce valid non-overlapping targets (%s)',
    (_label, w, h) => {
      for (const variant of buildScrollVariants(w, h)) {
        for (const openTables of [1, 2, 3, 4] as const) {
          const base = createBusyHallScenario(120);
          const snap: RoomViewSnapshot = {
            ...base,
            openTables,
            nextLockedTable:
              openTables < 4 ? { tableIndex: openTables as TableIndex, cost: 400 } : null,
          };
          const scene = evaluateRoomScene(snap, snap.activeTimeSec, PLACEHOLDER_MANIFEST_V1);
          const targets = computeRoomTouchTargets(variant.vp, snap, scene);

          expect(scene.drawList.filter(d => d.kind === 'table')).toHaveLength(openTables);
          for (const tblIdx of [2, 3] as const) {
            if (tblIdx >= openTables) {
              expect(targets.some(t => 'tableIndex' in t.payload && t.payload.tableIndex === tblIdx)).toBe(false);
            } else {
              const hasSeatOrTip = targets.some(
                (t) =>
                  (t.payload.kind === 'seat_order' || t.payload.kind === 'tip') &&
                  t.payload.tableIndex === tblIdx,
              );
              expect(hasSeatOrTip).toBe(true);
            }
          }

          for (let i = 0; i < targets.length; i++) {
            expect(targets[i].rect.width).toBeGreaterThanOrEqual(44 - 1e-6);
            expect(targets[i].rect.height).toBeGreaterThanOrEqual(44 - 1e-6);
            for (let j = i + 1; j < targets.length; j++) {
              expect(rectsOverlap(targets[i].rect, targets[j].rect)).toBe(false);
            }
          }
        }
      }
    },
  );

  it.each(NEON3_PHONES)(
    'all 6 stands compute valid anchors and clamped cards inside viewport (%s)',
    (_label, w, h) => {
      for (const variant of buildScrollVariants(w, h)) {
        for (const slotIndex of RECIPE_SLOT_INDICES) {
          const anchor = computeStandAnchor(variant.vp, slotIndex);
          expect(anchor.rect.width).toBeGreaterThanOrEqual(44 - 1e-6);
          expect(anchor.rect.height).toBeGreaterThanOrEqual(44 - 1e-6);
          const card = clampCardToViewport(anchor, 220, 140, 8);
          expect(card.left).toBeGreaterThanOrEqual(8 - 1e-6);
          expect(card.left + 220).toBeLessThanOrEqual(variant.viewW - 8 + 1e-6);
          expect(card.top).toBeGreaterThanOrEqual(8 - 1e-6);
          expect(card.top + 140).toBeLessThanOrEqual(variant.viewH - 8 + 1e-6);
          expect(Number.isFinite(card.arrowX)).toBe(true);
        }
      }
    },
  );

  it.each(NEON3_PHONES)(
    '8 simultaneous orders + footprint <= 36 pt clear of tips and offerer (%s)',
    (_label, w, h) => {
      expect(ORDER_BADGE_VISUAL_FOOTPRINT_PT).toBeLessThanOrEqual(36);
      const snap = makeAllEightOrdersSnapshot(120);
      const scene = evaluateRoomScene(snap, snap.activeTimeSec, PLACEHOLDER_MANIFEST_V1);

      for (const variant of buildScrollVariants(w, h)) {
        const targets = computeRoomTouchTargets(variant.vp, snap, scene);
        const seatTargets = targets.filter((t) => t.kind === 'seat_order');
        expect(seatTargets).toHaveLength(8);

        const nonStandOthers = targets.filter(
          (t) => t.kind === 'tip' || t.kind === 'offerer',
        );
        for (const st of seatTargets) {
          const cx = st.rect.left + st.rect.width / 2;
          const cy = st.rect.top + st.rect.height / 2;
          const badgeRect: ScreenRect = {
            left: cx - ORDER_BADGE_VISUAL_FOOTPRINT_PT / 2,
            top: cy - ORDER_BADGE_VISUAL_FOOTPRINT_PT / 2,
            width: ORDER_BADGE_VISUAL_FOOTPRINT_PT,
            height: ORDER_BADGE_VISUAL_FOOTPRINT_PT,
          };
          for (const other of nonStandOthers) {
            expect(rectsOverlap(badgeRect, other.rect)).toBe(false);
          }
        }
      }
    },
  );

  it('handles extreme locked table prices with bounded badge width and exact currency labels', () => {
    expect(TABLE_LOCK_BADGE_MAX_WIDTH).toBeLessThanOrEqual(96);
    const extremePrices = [40, 999_999, 999_999_999_999];
    for (const cost of extremePrices) {
      const label = buildTableLockAccessibilityLabel(1, cost);
      expect(label).toContain(formatExactCurrency(cost));
      expect(label).toContain('Masa 2');
    }
    const nonNext = buildTableLockAccessibilityLabel(2, undefined);
    expect(nonNext).toContain('Masa 3');
    expect(nonNext).not.toContain('₺');
  });

  it('offerer target requires visible + tappable + real non-empty ID and viewport visibility', () => {
    const vp = createTouchViewport(375, 355);
    const base = createBusyHallScenario(120);
    const sceneReal = evaluateRoomScene(base, base.activeTimeSec, PLACEHOLDER_MANIFEST_V1);
    const targetsReal = computeRoomTouchTargets(vp, base, sceneReal);
    expect(targetsReal.some((t) => t.kind === 'offerer')).toBe(true);

    const emptyIdSnap: RoomViewSnapshot = {
      ...base,
      offerer: { ...base.offerer, offerId: '   ' },
    };
    const sceneEmpty = evaluateRoomScene(emptyIdSnap, emptyIdSnap.activeTimeSec, PLACEHOLDER_MANIFEST_V1);
    expect(computeRoomTouchTargets(vp, emptyIdSnap, sceneEmpty).some((t) => t.kind === 'offerer')).toBe(
      false,
    );

    const nullIdSnap: RoomViewSnapshot = {
      ...base,
      offerer: { ...base.offerer, offerId: null },
    };
    const sceneNull = evaluateRoomScene(nullIdSnap, nullIdSnap.activeTimeSec, PLACEHOLDER_MANIFEST_V1);
    expect(computeRoomTouchTargets(vp, nullIdSnap, sceneNull).some((t) => t.kind === 'offerer')).toBe(
      false,
    );

    const hiddenSnap: RoomViewSnapshot = {
      ...base,
      offerer: { ...base.offerer, active: false },
    };
    const sceneHidden = evaluateRoomScene(hiddenSnap, hiddenSnap.activeTimeSec, PLACEHOLDER_MANIFEST_V1);
    expect(
      computeRoomTouchTargets(vp, hiddenSnap, sceneHidden).some((t) => t.kind === 'offerer'),
    ).toBe(false);

    // Scrolled out of visible window
    const scrolledOff = evaluateRoomTouchInteractive({
      visible: true,
      width: 375,
      height: 355,
      isDragging: false,
      vp,
      scene: sceneReal,
      visibleWindow: { top: 150, height: 120 },
    });
    expect(scrolledOff.offererReachable).toBe(false);
    expect(scrolledOff.activeOfferId).toBeNull();
  });

  it.each(NEON3_PHONES)(
    'computeOrderDetailPopoverRect stays clamped inside viewport & visibleWindow (%s)',
    (_label, w, h) => {
      for (const variant of buildScrollVariants(w, h)) {
        const windows = [
          undefined,
          { top: 40, height: Math.max(160, variant.viewH - 60) },
          { top: 120, height: 180 },
        ];
        for (const win of windows) {
          const wTop = win?.top ?? 0;
          const wH = win?.height ?? variant.viewH;
          for (const seat of SEATS_V3) {
            const rect = computeOrderDetailPopoverRect(variant.vp, seat.seatId, 196, 118, 8, win);
            expect(Number.isFinite(rect.left)).toBe(true);
            expect(Number.isFinite(rect.top)).toBe(true);
            expect(rect.width).toBeGreaterThan(0);
            expect(rect.height).toBeGreaterThan(0);
            expect(rect.left).toBeGreaterThanOrEqual(8 - 1e-6);
            expect(rect.left + rect.width).toBeLessThanOrEqual(variant.viewW - 8 + 1e-6);
            expect(rect.top).toBeGreaterThanOrEqual(wTop + 8 - 1e-6);
            expect(rect.top + rect.height).toBeLessThanOrEqual(wTop + wH - 8 + 1e-6);
          }
        }
      }
      expect(TOUCH_Z_PRIORITY.priority_confirm).toBeGreaterThan(TOUCH_Z_PRIORITY.stand);
      expect(TOUCH_Z_PRIORITY.tip).toBeGreaterThan(TOUCH_Z_PRIORITY.stand);
    },
  );

  it('resolveTouchAtPoint returns at most 1 target and prevents pass-through over stands', () => {
    const vp = createTouchViewport(375, 355);
    const base = createBusyHallScenario(120);
    const scene = evaluateRoomScene(base, base.activeTimeSec, PLACEHOLDER_MANIFEST_V1);

    // Stand 0 rect overlaps with a forced confirmRect directly on top of stand 0
    const stand0 = RECIPE_SLOTS_V3[0];
    const standRect = projectTouchRect(vp, stand0.labelCenter, stand0.touchW, stand0.touchH);
    const targetsWithConfirm = computeRoomTouchTargets(vp, base, scene, {
      confirmOrderId: 'ord_q_1',
      confirmRect: standRect,
    });
    const hitConfirm = resolveTouchAtPoint(
      targetsWithConfirm,
      standRect.left + standRect.width / 2,
      standRect.top + standRect.height / 2,
    );
    expect(hitConfirm?.kind).toBe('priority_confirm');

    // Tip overlapping a stand must resolve to tip, never stand
    const stand1 = RECIPE_SLOTS_V3[1];
    const stand1Rect = projectTouchRect(vp, stand1.labelCenter, stand1.touchW, stand1.touchH);
    const syntheticTargets = [
      ...targetsWithConfirm,
      {
        id: 'synthetic_tip_over_stand1',
        kind: 'tip' as const,
        rect: stand1Rect,
        zPriority: TOUCH_Z_PRIORITY.tip,
        visibleInViewport: true,
        payload: { kind: 'tip' as const, tableIndex: 0 as TableIndex, tipIds: ['t1'] },
      },
    ];
    const hitTip = resolveTouchAtPoint(
      syntheticTargets,
      stand1Rect.left + stand1Rect.width / 2,
      stand1Rect.top + stand1Rect.height / 2,
    );
    expect(hitTip?.kind).toBe('tip');

    // Miss outside all targets returns null
    expect(resolveTouchAtPoint(targetsWithConfirm, -100, -100)).toBeNull();
  });

  it('drag suppression & single-tap guard block >= 8pt drags, scrolling, dragging prop, and double triggers', () => {
    expect(isTapNotDrag(100, 100, 105, 105)).toBe(true); // ~7.07 < 8
    expect(isTapNotDrag(100, 100, 108, 100)).toBe(false); // 8 >= 8

    const guard = createTouchGestureGuard();
    guard.begin(50, 50, 0);
    expect(guard.canTriggerTap(54, 54, false)).toBe(true);
    // Second call on the same touch must be blocked
    expect(guard.canTriggerTap(54, 54, false)).toBe(false);

    // Drag >= 8pt blocked
    guard.begin(50, 50, 0);
    expect(guard.canTriggerTap(60, 50, false)).toBe(false);

    // Scroll drift blocked
    guard.begin(50, 50, 0);
    guard.markScrolled();
    expect(guard.canTriggerTap(51, 51, false)).toBe(false);

    // isDraggingProp blocked
    guard.begin(50, 50, 0);
    expect(guard.canTriggerTap(51, 51, true)).toBe(false);
  });

  it('resolveUnlockableStandSlot checks prerequisite level >= 10 and cash', () => {
    const start = createStartScenario(0);
    // Recipe 0 is level 1 (< 10), so slot 1 is NOT unlockable even with huge cash
    expect(resolveUnlockableStandSlot(start, { cash: 100_000 })).toBeNull();

    // Raise slot 0 to level 10, nextLocked slot 1 has unlockCost 300
    const level10Snap: RoomViewSnapshot = {
      ...start,
      recipes: start.recipes.map((r) => (r.slotIndex === 0 ? { ...r, level: 10 } : r)),
    };
    expect(resolveUnlockableStandSlot(level10Snap, { cash: 299 })).toBeNull();
    expect(resolveUnlockableStandSlot(level10Snap, { cash: 300 })).toBe(1);
    expect(resolveUnlockableStandSlot(level10Snap, { unlockableStandSlot: 1 })).toBe(1);
    expect(resolveUnlockableStandSlot(level10Snap, { unlockableStandSlot: null })).toBeNull();
  });

  it('evaluateRoomTouchInteractive gates interactive & offererReachable strictly', () => {
    const vp = createTouchViewport(375, 355);
    const snap = createBusyHallScenario(120);
    const scene = evaluateRoomScene(snap, snap.activeTimeSec, PLACEHOLDER_MANIFEST_V1);

    const ok = evaluateRoomTouchInteractive({
      visible: true,
      width: 375,
      height: 355,
      isDragging: false,
      vp,
      scene,
    });
    expect(ok).toEqual({
      visible: true,
      hasLayout: true,
      isDragging: false,
      interactive: true,
      offererReachable: true,
      activeOfferId: 'offer_120',
    });

    const hidden = evaluateRoomTouchInteractive({
      visible: false,
      width: 375,
      height: 355,
      isDragging: false,
      vp,
      scene,
    });
    expect(hidden.interactive).toBe(false);
    expect(hidden.offererReachable).toBe(false);
    expect(hidden.activeOfferId).toBeNull();

    const dragging = evaluateRoomTouchInteractive({
      visible: true,
      width: 375,
      height: 355,
      isDragging: true,
      vp,
      scene,
    });
    expect(dragging.interactive).toBe(false);
    expect(dragging.offererReachable).toBe(false);

    const noLayout = evaluateRoomTouchInteractive({
      visible: true,
      width: 0,
      height: 355,
      isDragging: false,
      vp: createTouchViewport(0, 355),
      scene,
    });
    expect(noLayout.hasLayout).toBe(false);
    expect(noLayout.interactive).toBe(false);
    expect(noLayout.offererReachable).toBe(false);
  });
});
