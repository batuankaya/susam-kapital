import { diningLayout } from './diningLayout';
/**
 * Pure TypeScript Room Touch Geometry, Scroll Transform & Hit-Resolution Helpers.
 *
 * - Zero React Native runtime dependencies (safe in Node Jest without RN mocks).
 * - Single source of truth for viewport/scroll transforms, stand popover anchors,
 *   z-prioritized room hit resolution, drag-suppression, and interactivity state.
 */

import { getValidTipIdsForTable, type RoomSceneModel } from './roomEngine';
import {
  MIN_TARGET_PT_V3,
  OFFERER_TOUCH_H,
  OFFERER_TOUCH_W,
  RECIPE_SLOTS_V3,
  SEATS_V3,
  TIP_TOUCH_H,
  TIP_TOUCH_W,
  WORLD_H_V3,
  WORLD_W_V3,
  makeViewport,
  type PtV3,
  type RoomViewport,
  type ScreenRect,
} from './roomLayout';
import type {
  RecipeSlotIndex,
  RoomViewSnapshot,
  SeatIndex,
  TableIndex,
} from './v3Contract';

export { formatExactCurrency } from '../engine/format';

const VIEWPORT_FIT_EPS = 1e-6;
const START_SERVICE_BTN_W = 164;
const START_SERVICE_BTN_H = 44;
const START_SERVICE_TOP_RATIO = 0.38;
const SCROLL_DRIFT_EPS = 0.5;

// ---------------------------------------------------------------------------
// 1. Shared Viewport + Vertical Scroll Transform (101 R1)
// ---------------------------------------------------------------------------

export interface RoomTouchViewport extends RoomViewport {
  /** Current vertical scroll offset in screen pt, clamped to [0, maxScrollY]. */
  readonly scrollY: number;
  /** Maximum vertical scroll offset in screen pt (>= 0; 0 when world fits viewport). */
  readonly maxScrollY: number;
  /** True when worldScreenH exceeds viewH and vertical scrolling is active. */
  readonly canScroll: boolean;
  /** Total scrollable content height in screen pt (>= viewH). */
  readonly contentHeight: number;
}

export interface CreateTouchViewportOptions {
  readonly scrollY?: number;
  /** Optional shared transform from canvas/host; finite fields are respected. */
  readonly viewport?: Partial<RoomViewport>;
  /** Optional minimum scale for scrollable short screens. */
  readonly minWorldScale?: number;
  /** Enables Neon-4 scrollable scale (`fitScale >= 1 ? fitScale : min(safeW / 375, 1)`). */
  readonly allowVerticalScroll?: boolean;
}

export interface VisibleWindowRect {
  readonly top: number;
  readonly height: number;
}

function isFiniteNonNeg(v: number | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Create a touch viewport extending `makeViewport` with optional vertical scroll
 * alignment matching Neon-4's `makeScrollableViewport`. When `maxScrollY > 0`,
 * `offsetY` already includes `-scrollY` so screen transforms never double-subtract.
 */
export function createTouchViewport(
  viewW: number,
  viewH: number,
  options?: CreateTouchViewportOptions,
): RoomTouchViewport {
  const safeW = Number.isFinite(viewW) ? Math.max(0, viewW) : 0;
  const safeH = Number.isFinite(viewH) ? Math.max(0, viewH) : 0;
  const base = makeViewport(safeW, safeH);
  const vpOverride = options?.viewport;
  const hasLayout = safeW > 0 && safeH > 0;

  const minScale =
    options?.minWorldScale !== undefined &&
    Number.isFinite(options.minWorldScale) &&
    options.minWorldScale > 0
      ? options.minWorldScale
      : undefined;

  let scale = base.scale;
  if (isFiniteNonNeg(vpOverride?.scale)) {
    scale = vpOverride.scale;
  } else if (hasLayout) {
    if (options?.allowVerticalScroll) {
      const scrollableScale =
        base.scale >= 1 ? base.scale : Math.min(safeW / WORLD_W_V3, 1);
      scale =
        minScale !== undefined
          ? Math.max(scrollableScale, minScale)
          : scrollableScale;
    } else if (minScale !== undefined) {
      scale = Math.max(base.scale, minScale);
    }
  }

  const worldScreenW = isFiniteNonNeg(vpOverride?.worldScreenW)
    ? vpOverride.worldScreenW
    : WORLD_W_V3 * scale;
  const worldScreenH = isFiniteNonNeg(vpOverride?.worldScreenH)
    ? vpOverride.worldScreenH
    : WORLD_H_V3 * scale;

  const offsetX =
    vpOverride?.offsetX !== undefined && Number.isFinite(vpOverride.offsetX)
      ? vpOverride.offsetX
      : (safeW - worldScreenW) / 2;

  const rawOverflow = hasLayout ? worldScreenH - safeH : 0;
  const maxScrollY = rawOverflow > VIEWPORT_FIT_EPS ? rawOverflow : 0;
  const canScroll = maxScrollY > 0;
  const contentHeight = canScroll ? worldScreenH : safeH;

  const hasOverrideOffsetY =
    vpOverride?.offsetY !== undefined && Number.isFinite(vpOverride.offsetY);
  const overrideScrollY = (vpOverride as Partial<RoomTouchViewport> | undefined)?.scrollY;
  const hasOverrideScrollY =
    typeof overrideScrollY === 'number' && Number.isFinite(overrideScrollY);
  const hasOptionScrollY =
    options?.scrollY !== undefined && Number.isFinite(options.scrollY);

  let scrollY = 0;
  let offsetY = 0;

  if (hasOverrideOffsetY && canScroll) {
    if (hasOptionScrollY) {
      scrollY = clampRange(options.scrollY!, 0, maxScrollY);
      offsetY = -scrollY;
    } else if (hasOverrideScrollY) {
      scrollY = clampRange(overrideScrollY, 0, maxScrollY);
      offsetY = vpOverride!.offsetY!;
    } else {
      offsetY = vpOverride!.offsetY!;
      scrollY = clampRange(-offsetY, 0, maxScrollY);
    }
  } else if (canScroll) {
    const rawScrollY = hasOptionScrollY
      ? options.scrollY!
      : hasOverrideScrollY
        ? overrideScrollY
        : 0;
    scrollY = clampRange(rawScrollY, 0, maxScrollY);
    offsetY = -scrollY;
  } else {
    scrollY = 0;
    offsetY = hasOverrideOffsetY
      ? vpOverride!.offsetY!
      : (safeH - worldScreenH) / 2;
  }

  return {
    viewW: safeW,
    viewH: safeH,
    scale,
    offsetX,
    offsetY,
    worldScreenW,
    worldScreenH,
    scrollY,
    maxScrollY,
    canScroll,
    contentHeight,
  };
}

/** Transform a logical world coordinate into screen coordinates (`offsetY` already includes `-scrollY`). */
export function worldToTouchScreen(vp: RoomTouchViewport, pt: PtV3): PtV3 {
  return {
    x: vp.offsetX + pt.x * vp.scale,
    y: vp.offsetY + pt.y * vp.scale,
  };
}

/** Inverse transform from screen coordinates into logical world coordinates. */
export function touchScreenToWorld(vp: RoomTouchViewport, pt: PtV3): PtV3 {
  if (!Number.isFinite(vp.scale) || vp.scale <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: (pt.x - vp.offsetX) / vp.scale,
    y: (pt.y - vp.offsetY) / vp.scale,
  };
}

/**
 * Project a world-space touch target into screen space (>= 44x44 pt).
 * Clamps horizontally to `[0, viewW - width]` and vertically within the scrolled
 * world bounds when `canScroll` is true, or `[0, viewH - height]` otherwise.
 */
export function projectTouchRect(
  vp: RoomTouchViewport,
  worldCenter: PtV3,
  worldW: number,
  worldH: number,
): ScreenRect {
  const width = Math.max(MIN_TARGET_PT_V3, worldW * vp.scale);
  const height = Math.max(MIN_TARGET_PT_V3, worldH * vp.scale);
  const center = worldToTouchScreen(vp, worldCenter);
  const maxLeft = Math.max(0, vp.viewW - width);
  const left = Math.min(maxLeft, Math.max(0, center.x - width / 2));

  const rawTop = center.y - height / 2;
  let top: number;
  if (vp.canScroll) {
    const minTop = vp.offsetY;
    const maxTop = Math.max(vp.offsetY, vp.offsetY + vp.worldScreenH - height);
    top = Math.min(maxTop, Math.max(minTop, rawTop));
  } else {
    const maxTop = Math.max(0, vp.viewH - height);
    top = Math.min(maxTop, Math.max(0, rawTop));
  }

  return { left, top, width, height };
}

/**
 * Returns true iff the intersection of `rect` with `[0, viewW] x [windowTop, windowTop + windowH]`
 * has width >= `minVisiblePx` and height >= `minVisiblePx`.
 */
export function isRectVisibleInWindow(
  rect: ScreenRect,
  viewW: number,
  windowTop: number,
  windowH: number,
  minVisiblePx = 8,
): boolean {
  if (
    !Number.isFinite(viewW) ||
    !Number.isFinite(windowTop) ||
    !Number.isFinite(windowH) ||
    viewW <= 0 ||
    windowH <= 0
  ) {
    return false;
  }
  const ixLeft = Math.max(0, rect.left);
  const ixTop = Math.max(windowTop, rect.top);
  const ixRight = Math.min(viewW, rect.left + rect.width);
  const ixBottom = Math.min(windowTop + windowH, rect.top + rect.height);
  const req = Number.isFinite(minVisiblePx) ? Math.max(0, minVisiblePx) : 8;
  return ixRight - ixLeft >= req && ixBottom - ixTop >= req;
}

/**
 * Returns true iff the intersection of `rect` with the visible viewport (or
 * optional `visibleWindow`) has width >= `minVisiblePx` and height >= `minVisiblePx`.
 */
export function isRectVisibleInViewport(
  rect: ScreenRect,
  viewW: number,
  viewH: number,
  minVisiblePx = 8,
  visibleWindow?: VisibleWindowRect,
): boolean {
  if (visibleWindow) {
    return isRectVisibleInWindow(
      rect,
      viewW,
      visibleWindow.top,
      visibleWindow.height,
      minVisiblePx,
    );
  }
  return isRectVisibleInWindow(rect, viewW, 0, viewH, minVisiblePx);
}

// ---------------------------------------------------------------------------
// 2. Stand Selection & Screen Anchor for Neon-2
// ---------------------------------------------------------------------------

export interface StandAnchorPoint {
  readonly slotIndex: RecipeSlotIndex;
  readonly worldPt: PtV3;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rect: ScreenRect;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly containerW: number;
  readonly containerH: number;
  readonly scrollY: number;
}

export interface StandSelectionEvent {
  readonly slotIndex: RecipeSlotIndex;
  readonly recipeId: string;
  readonly anchor: StandAnchorPoint;
}

export function computeStandAnchor(
  vp: RoomTouchViewport,
  slotIndex: RecipeSlotIndex,
): StandAnchorPoint {
  const slot = RECIPE_SLOTS_V3[slotIndex] ?? RECIPE_SLOTS_V3[0];
  const rect = projectTouchRect(vp, slot.labelCenter, slot.touchW, slot.touchH);
  return {
    slotIndex: slot.slotIndex,
    worldPt: slot.labelCenter,
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height,
    width: rect.width,
    height: rect.height,
    rect,
    viewportWidth: vp.viewW,
    viewportHeight: vp.viewH,
    containerW: vp.viewW,
    containerH: vp.viewH,
    scrollY: vp.scrollY,
  };
}

export interface ClampedCardPlacement {
  readonly left: number;
  readonly top: number;
  readonly arrowX: number;
  readonly placement: 'below' | 'above';
}

export function clampCardToViewport(
  anchor: StandAnchorPoint,
  cardW: number,
  cardH: number,
  margin = 8,
): ClampedCardPlacement {
  const safeMargin = Number.isFinite(margin) ? Math.max(0, margin) : 8;
  const safeW = Number.isFinite(cardW) ? Math.max(0, cardW) : 0;
  const safeH = Number.isFinite(cardH) ? Math.max(0, cardH) : 0;

  const maxLeft = Math.max(safeMargin, anchor.viewportWidth - safeW - safeMargin);
  const left = Math.min(maxLeft, Math.max(safeMargin, anchor.x - safeW / 2));

  const canPlaceBelow = anchor.y + safeH <= anchor.viewportHeight - safeMargin;
  const placement: 'below' | 'above' = canPlaceBelow ? 'below' : 'above';
  const rawTop = placement === 'below' ? anchor.y : anchor.rect.top - safeH;
  const maxTop = Math.max(safeMargin, anchor.viewportHeight - safeH - safeMargin);
  const top = Math.min(maxTop, Math.max(safeMargin, rawTop));

  const maxArrowX = Math.max(12, safeW - 12);
  const arrowX = Math.min(maxArrowX, Math.max(12, anchor.x - left));

  return { left, top, arrowX, placement };
}

/**
 * Compute a viewport- and visible-window-clamped popover rect for a seated
 * customer's order detail & priority confirmation card.
 */
export function computeOrderDetailPopoverRect(
  vp: RoomTouchViewport,
  seatId: SeatIndex,
  cardW = 188,
  cardH = 112,
  margin = 8,
  visibleWindow?: VisibleWindowRect,
  seats = SEATS_V3,
): ScreenRect {
  const safeMargin = Number.isFinite(margin) ? Math.max(0, margin) : 8;
  const rawW = Number.isFinite(cardW) ? Math.max(0, cardW) : 188;
  const rawH = Number.isFinite(cardH) ? Math.max(0, cardH) : 112;
  const viewW = Number.isFinite(vp.viewW) ? Math.max(0, vp.viewW) : 0;
  const viewH = Number.isFinite(vp.viewH) ? Math.max(0, vp.viewH) : 0;
  const windowTop =
    visibleWindow && Number.isFinite(visibleWindow.top) ? visibleWindow.top : 0;
  const windowH =
    visibleWindow && Number.isFinite(visibleWindow.height)
      ? Math.max(0, visibleWindow.height)
      : viewH;
  const windowBottom = windowTop + windowH;

  const availW = Math.max(0, viewW - safeMargin * 2);
  const availH = Math.max(0, windowH - safeMargin * 2);
  const safeW = viewW > 0 ? Math.min(rawW, availW > 0 ? availW : viewW) : 0;
  const safeH = windowH > 0 ? Math.min(rawH, availH > 0 ? availH : windowH) : 0;

  const seat = seats[seatId] ?? seats[0];
  const seatRect = projectTouchRect(vp, seat.touchCenter, seat.touchW, seat.touchH);
  const seatCenterX = seatRect.left + seatRect.width / 2;

  const maxLeft = Math.max(safeMargin, viewW - safeW - safeMargin);
  const left = clampRange(seatCenterX - safeW / 2, safeMargin, maxLeft);

  const minTop = windowTop + safeMargin;
  const maxTop = Math.max(minTop, windowBottom - safeH - safeMargin);
  const gap = 4;
  const aboveTop = seatRect.top - safeH - gap;
  const fitsAbove =
    aboveTop >= minTop && aboveTop + safeH <= windowBottom - safeMargin;
  const rawTop = fitsAbove ? aboveTop : seatRect.top + seatRect.height + gap;
  const top = clampRange(rawTop, minTop, maxTop);

  return {
    left,
    top,
    width: safeW,
    height: safeH,
  };
}

// ---------------------------------------------------------------------------
// 3. Unlockable Stand Resolution
// ---------------------------------------------------------------------------

export const RECIPE_NEXT_UNLOCK_LEVEL = 10;

export function resolveUnlockableStandSlot(
  snapshot: RoomViewSnapshot,
  options?: { unlockableStandSlot?: RecipeSlotIndex | null; cash?: number },
): RecipeSlotIndex | null {
  if (options?.unlockableStandSlot !== undefined) {
    if (options.unlockableStandSlot === null) {
      return null;
    }
    const explicit = snapshot.recipes.find(
      (r) => r.slotIndex === options.unlockableStandSlot,
    );
    return explicit && !explicit.unlocked ? explicit.slotIndex : null;
  }

  const nextLocked = snapshot.recipes.find((rec) => !rec.unlocked && rec.isNextLocked);
  if (!nextLocked) {
    return null;
  }

  if (nextLocked.slotIndex > 0) {
    const prev =
      snapshot.recipes.find((r) => r.slotIndex === nextLocked.slotIndex - 1) ??
      snapshot.recipes[nextLocked.slotIndex - 1];
    if ((prev?.level ?? 0) < RECIPE_NEXT_UNLOCK_LEVEL) {
      return null;
    }
  }

  if (options?.cash === undefined) {
    return null;
  }
  return Number.isFinite(options.cash) && options.cash >= nextLocked.unlockCost
    ? nextLocked.slotIndex
    : null;
}

// ---------------------------------------------------------------------------
// 4. Offerer Real ID Validation & Exact Currency Formatting
// ---------------------------------------------------------------------------

export function getRealOffererId(offerId: string | null | undefined): string | null {
  if (typeof offerId !== 'string') {
    return null;
  }
  const trimmed = offerId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// ---------------------------------------------------------------------------
// 5. Room Touch Targets & Z-Priority Hit Resolution (Single Source of Truth)
// ---------------------------------------------------------------------------

export type TouchTargetKind =
  | 'stand'
  | 'seat_order'
  | 'priority_confirm'
  | 'tip'
  | 'offerer'
  | 'start_service';

export const TOUCH_Z_PRIORITY: Readonly<Record<TouchTargetKind, number>> = {
  stand: 20,
  seat_order: 40,
  offerer: 45,
  tip: 50,
  priority_confirm: 60,
  start_service: 70,
};

export type TouchTargetPayload =
  | {
      readonly kind: 'stand';
      readonly slotIndex: RecipeSlotIndex;
      readonly recipeId: string;
    }
  | {
      readonly kind: 'seat_order';
      readonly tableIndex: TableIndex;
      readonly seatId: SeatIndex;
      readonly orderId: string;
      readonly recipeSlot?: RecipeSlotIndex;
      readonly canPrioritize?: boolean;
    }
  | {
      readonly kind: 'priority_confirm';
      readonly tableIndex: TableIndex;
      readonly seatId: SeatIndex;
      readonly orderId: string;
    }
  | {
      readonly kind: 'tip';
      readonly tableIndex: TableIndex;
      readonly tipIds: readonly string[];
    }
  | {
      readonly kind: 'offerer';
      readonly offerId: string;
    }
  | {
      readonly kind: 'start_service';
    };

export interface TouchTargetDescriptor {
  readonly id: string;
  readonly kind: TouchTargetKind;
  readonly rect: ScreenRect;
  readonly zPriority: number;
  readonly visibleInViewport: boolean;
  readonly payload: TouchTargetPayload;
}

export interface ComputeTouchTargetsOptions {
  readonly confirmOrderId?: string | null;
  readonly visible?: boolean;
  readonly confirmRect?: ScreenRect | null;
  readonly visibleWindow?: VisibleWindowRect;
}

const ACTIVE_PRE_DELIVERY_PHASES = new Set([
  'queued',
  'cooking',
  'ready',
  'delivering',
]);

export function computeRoomTouchTargets(
  vp: RoomTouchViewport,
  snapshot: RoomViewSnapshot,
  scene: RoomSceneModel,
  options?: ComputeTouchTargetsOptions,
): TouchTargetDescriptor[] {
  if (options?.visible === false || vp.viewW <= 0 || vp.viewH <= 0) {
    return [];
  }

  const visibleWindow = options?.visibleWindow;
  const targets: TouchTargetDescriptor[] = [];
  const hall = diningLayout(snapshot.cityIndex, snapshot.recipes.length);

  // 1. 6 kitchen recipe stands
  for (const slot of RECIPE_SLOTS_V3.slice(0, snapshot.recipes.length)) {
    const rec =
      snapshot.recipes[slot.slotIndex]?.slotIndex === slot.slotIndex
        ? snapshot.recipes[slot.slotIndex]
        : snapshot.recipes.find((r) => r.slotIndex === slot.slotIndex);
    if (!rec?.unlocked && !rec?.unlockTile) continue;
    const recipeId = rec.recipeId;
    const rect = rec.unlockTile
      ? projectTouchRect(vp, { x: slot.x, y: slot.y - 21 }, 56, 56)
      : projectTouchRect(vp, slot.standTouchCenter, slot.touchW, slot.standTouchH);
    targets.push({
      id: `stand_${slot.slotIndex}`,
      kind: 'stand',
      rect,
      zPriority: TOUCH_Z_PRIORITY.stand,
      visibleInViewport: isRectVisibleInViewport(
        rect,
        vp.viewW,
        vp.viewH,
        8,
        visibleWindow,
      ),
      payload: {
        kind: 'stand',
        slotIndex: slot.slotIndex,
        recipeId,
      },
    });
  }

  // 3. Active seats on open tables in pre-delivery phases (queued | cooking | ready | delivering)
  for (const seat of hall.seats) {
    if (seat.tableIndex >= snapshot.openTables) {
      continue;
    }
    const direct = scene.seatStates[seat.seatId];
    const st =
      direct?.seatId === seat.seatId
        ? direct
        : scene.seatStates.find((s) => s.seatId === seat.seatId);
    if (!st || !st.orderId || st.recipeSlot === null) {
      continue;
    }
    if (!st.phase || !ACTIVE_PRE_DELIVERY_PHASES.has(st.phase)) {
      continue;
    }
    const rect = projectTouchRect(vp, seat.touchCenter, seat.touchW, seat.touchH);
    targets.push({
      id: `seat_${seat.seatId}`,
      kind: 'seat_order',
      rect,
      zPriority: TOUCH_Z_PRIORITY.seat_order,
      visibleInViewport: isRectVisibleInViewport(
        rect,
        vp.viewW,
        vp.viewH,
        8,
        visibleWindow,
      ),
      payload: {
        kind: 'seat_order',
        tableIndex: seat.tableIndex,
        seatId: seat.seatId,
        orderId: st.orderId,
        recipeSlot: st.recipeSlot,
        canPrioritize: st.canPrioritize,
      },
    });
  }

  // 4. Per-table tips (validated non-expired tipIds at snapshot.activeTimeSec)
  for (const group of scene.tipGroups) {
    const validTipIds = getValidTipIdsForTable(
      snapshot,
      group.tableIndex,
      snapshot.activeTimeSec,
    );
    if (validTipIds.length === 0) {
      continue;
    }
    const tbl = hall.tables[group.tableIndex];
    if (!tbl) {
      continue;
    }
    const rect = projectTouchRect(vp, tbl.tipPoint, TIP_TOUCH_W, TIP_TOUCH_H);
    targets.push({
      id: `tip_table_${group.tableIndex}`,
      kind: 'tip',
      rect,
      zPriority: TOUCH_Z_PRIORITY.tip,
      visibleInViewport: isRectVisibleInViewport(
        rect,
        vp.viewW,
        vp.viewH,
        8,
        visibleWindow,
      ),
      payload: {
        kind: 'tip',
        tableIndex: group.tableIndex,
        tipIds: validTipIds,
      },
    });
  }

  // 5. Offerer at courtyard door (only when visible, tappable, and ID is valid)
  const offerId = getRealOffererId(scene.offererUi.offerId);
  if (scene.offererUi.visible && scene.offererUi.tappable && offerId !== null) {
    const rect = projectTouchRect(
      vp,
      { x: scene.offererUi.x, y: scene.offererUi.y },
      OFFERER_TOUCH_W,
      OFFERER_TOUCH_H,
    );
    targets.push({
      id: `offerer_${offerId}`,
      kind: 'offerer',
      rect,
      zPriority: TOUCH_Z_PRIORITY.offerer,
      visibleInViewport: isRectVisibleInViewport(
        rect,
        vp.viewW,
        vp.viewH,
        8,
        visibleWindow,
      ),
      payload: {
        kind: 'offerer',
        offerId,
      },
    });
  }

  // 6. Priority confirm CTA
  if (options?.confirmOrderId && options.confirmRect) {
    const matchingSeat = scene.seatStates.find(
      (s) =>
        s.orderId === options.confirmOrderId &&
        s.canPrioritize &&
        s.tableIndex < snapshot.openTables,
    );
    if (matchingSeat && matchingSeat.orderId) {
      targets.push({
        id: `priority_confirm_${matchingSeat.orderId}`,
        kind: 'priority_confirm',
        rect: options.confirmRect,
        zPriority: TOUCH_Z_PRIORITY.priority_confirm,
        visibleInViewport: isRectVisibleInViewport(
          options.confirmRect,
          vp.viewW,
          vp.viewH,
          8,
          visibleWindow,
        ),
        payload: {
          kind: 'priority_confirm',
          tableIndex: matchingSeat.tableIndex,
          seatId: matchingSeat.seatId,
          orderId: matchingSeat.orderId,
        },
      });
    }
  }

  // 7. Start service CTA (when service has not started yet)
  if (!snapshot.serviceStarted) {
    const width = Math.min(vp.viewW, START_SERVICE_BTN_W);
    const height = Math.min(vp.viewH, START_SERVICE_BTN_H);
    const left = Math.max(0, (vp.viewW - width) / 2);
    const top = Math.max(0, Math.min(vp.viewH - height, vp.viewH * START_SERVICE_TOP_RATIO));
    const rect: ScreenRect = { left, top, width, height };
    targets.push({
      id: 'start_service',
      kind: 'start_service',
      rect,
      zPriority: TOUCH_Z_PRIORITY.start_service,
      visibleInViewport: isRectVisibleInViewport(
        rect,
        vp.viewW,
        vp.viewH,
        8,
        visibleWindow,
      ),
      payload: { kind: 'start_service' },
    });
  }

  return targets;
}

function pointInRect(x: number, y: number, rect: ScreenRect): boolean {
  return (
    x >= rect.left &&
    x <= rect.left + rect.width &&
    y >= rect.top &&
    y <= rect.top + rect.height
  );
}

/**
 * Resolve a single touch point `(x, y)` to the highest-priority visible target.
 * Tie-breaks equal `zPriority` by smaller hitbox area, then later array order.
 */
export function resolveTouchAtPoint(
  targets: readonly TouchTargetDescriptor[],
  x: number,
  y: number,
): TouchTargetDescriptor | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }

  let best: TouchTargetDescriptor | null = null;
  let bestArea = Infinity;

  for (const candidate of targets) {
    if (!candidate.visibleInViewport || !pointInRect(x, y, candidate.rect)) {
      continue;
    }
    const area = candidate.rect.width * candidate.rect.height;
    if (best === null || candidate.zPriority > best.zPriority) {
      best = candidate;
      bestArea = area;
    } else if (candidate.zPriority === best.zPriority) {
      if (area < bestArea - 1e-6 || Math.abs(area - bestArea) <= 1e-6) {
        best = candidate;
        bestArea = area;
      }
    }
  }

  return best;
}

// ---------------------------------------------------------------------------
// 6. Drag-Suppression & Single-Tap Guard
// ---------------------------------------------------------------------------

export const DRAG_THRESHOLD_PT = 8;

export function isTapNotDrag(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  thresholdPt = DRAG_THRESHOLD_PT,
): boolean {
  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(endX) ||
    !Number.isFinite(endY)
  ) {
    return false;
  }
  const threshold = Number.isFinite(thresholdPt) ? Math.max(0, thresholdPt) : DRAG_THRESHOLD_PT;
  return Math.hypot(endX - startX, endY - startY) < threshold;
}

export interface TouchGestureGuard {
  begin(x: number, y: number, scrollY?: number): void;
  move(x: number, y: number, scrollY?: number): void;
  markScrolled(): void;
  canTriggerTap(endX?: number, endY?: number, isDraggingProp?: boolean): boolean;
  reset(): void;
}

export function createTouchGestureGuard(
  thresholdPt = DRAG_THRESHOLD_PT,
): TouchGestureGuard {
  const safeThreshold = Number.isFinite(thresholdPt)
    ? Math.max(0, thresholdPt)
    : DRAG_THRESHOLD_PT;

  let hasStart = false;
  let startX = 0;
  let startY = 0;
  let startScrollY: number | undefined;
  let dragged = false;
  let scrolled = false;
  let consumed = false;

  return {
    begin(x: number, y: number, scrollY?: number): void {
      hasStart = Number.isFinite(x) && Number.isFinite(y);
      startX = hasStart ? x : 0;
      startY = hasStart ? y : 0;
      startScrollY =
        scrollY !== undefined && Number.isFinite(scrollY) ? scrollY : undefined;
      dragged = false;
      scrolled = false;
      consumed = false;
    },

    move(x: number, y: number, scrollY?: number): void {
      if (hasStart && !dragged) {
        if (!isTapNotDrag(startX, startY, x, y, safeThreshold)) {
          dragged = true;
        }
      }
      if (
        scrollY !== undefined &&
        Number.isFinite(scrollY) &&
        startScrollY !== undefined &&
        Math.abs(scrollY - startScrollY) > SCROLL_DRIFT_EPS
      ) {
        scrolled = true;
      }
    },

    markScrolled(): void {
      scrolled = true;
    },

    canTriggerTap(
      endX?: number,
      endY?: number,
      isDraggingProp?: boolean,
    ): boolean {
      if (consumed || dragged || scrolled || isDraggingProp === true) {
        consumed = true;
        return false;
      }
      if (endX !== undefined && endY !== undefined) {
        if (hasStart && !isTapNotDrag(startX, startY, endX, endY, safeThreshold)) {
          dragged = true;
          consumed = true;
          return false;
        }
        if (!Number.isFinite(endX) || !Number.isFinite(endY)) {
          consumed = true;
          return false;
        }
      }
      consumed = true;
      return true;
    },

    reset(): void {
      hasStart = false;
      startX = 0;
      startY = 0;
      startScrollY = undefined;
      dragged = false;
      scrolled = false;
      consumed = false;
    },
  };
}

// ---------------------------------------------------------------------------
// 7. Visibility & Interactivity Reporter (for Sonnet-5)
// ---------------------------------------------------------------------------

export interface RoomTouchInteractiveState {
  readonly visible: boolean;
  readonly hasLayout: boolean;
  readonly isDragging: boolean;
  readonly interactive: boolean;
  readonly offererReachable: boolean;
  readonly activeOfferId: string | null;
}

export function evaluateRoomTouchInteractive(params: {
  visible: boolean;
  width: number;
  height: number;
  isDragging: boolean;
  vp: RoomTouchViewport;
  scene: RoomSceneModel;
  visibleWindow?: VisibleWindowRect;
}): RoomTouchInteractiveState {
  const hasLayout =
    Number.isFinite(params.width) &&
    Number.isFinite(params.height) &&
    params.width > 0 &&
    params.height > 0;
  const interactive = params.visible && hasLayout && !params.isDragging;
  const realOfferId = getRealOffererId(params.scene.offererUi.offerId);
  const offererRect = projectTouchRect(
    params.vp,
    { x: params.scene.offererUi.x, y: params.scene.offererUi.y },
    OFFERER_TOUCH_W,
    OFFERER_TOUCH_H,
  );
  const offererReachable =
    interactive &&
    params.scene.offererUi.visible &&
    params.scene.offererUi.tappable &&
    realOfferId !== null &&
    isRectVisibleInViewport(
      offererRect,
      params.vp.viewW,
      params.vp.viewH,
      8,
      params.visibleWindow,
    );
  const activeOfferId = offererReachable ? realOfferId : null;

  return {
    visible: params.visible,
    hasLayout,
    isDragging: params.isDragging,
    interactive,
    offererReachable,
    activeOfferId,
  };
}

export function areInteractiveStatesEqual(
  a: RoomTouchInteractiveState | null,
  b: RoomTouchInteractiveState,
): boolean {
  if (a === null) {
    return false;
  }
  return (
    a.visible === b.visible &&
    a.hasLayout === b.hasLayout &&
    a.isDragging === b.isDragging &&
    a.interactive === b.interactive &&
    a.offererReachable === b.offererReachable &&
    a.activeOfferId === b.activeOfferId
  );
}
