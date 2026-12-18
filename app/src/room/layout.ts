/**
 * Room geometry (S1'b — 57_astra_oda_olcek.md §1). Pure TypeScript, no RN dependency.
 * World is 375x460 units, origin top-left. Centers/feet map via (x*sx, y*sy),
 * while sprites/furniture scale uniformly with s = min(sx, 1.20 * sy).
 */
import type { BusinessId } from '../store/types';

export const WORLD_W = 375;
export const WORLD_H = 460;

export interface Pt {
  x: number;
  y: number;
}

export interface StationDef {
  id: BusinessId;
  x: number;
  y: number;
  side: 'left' | 'right';
}

/** Left column bottom-to-top: simit, doner, baklava. Right: cay, lahmacun, kafe. */
export const STATIONS: readonly StationDef[] = [
  { id: 'simit', x: 48, y: 337, side: 'left' },
  { id: 'cay', x: 327, y: 337, side: 'right' },
  { id: 'doner', x: 48, y: 224, side: 'left' },
  { id: 'lahmacun', x: 327, y: 224, side: 'right' },
  { id: 'baklava', x: 48, y: 111, side: 'left' },
  { id: 'kafe', x: 327, y: 111, side: 'right' },
];

export const STATION_W = 96;
export const STATION_H = 80;
export const STATION_TARGET_W = 96;
export const STATION_TARGET_H = 80;
export const MIN_TARGET_PT = 44;

export const TABLE_W = 64;
export const TABLE_H = 40;
export const TABLES: readonly Pt[] = [
  { x: 132, y: 266 },
  { x: 243, y: 266 },
  { x: 132, y: 140 },
  { x: 243, y: 140 },
];

export const CHAIR_W = 32;
export const CHAIR_H = 40;
export const CHAIR_DY = 32;
export const SEAT_LANE_DY = 52;
/** Seated body/chair horizontal offset: back shifts x-12 facing right, front x+12 facing left. */
export const SEAT_SIT_DX = 12;

/** Seat id = tableIndex * 2 + (0 front | 1 back). Front seats sit below the table. */
export interface SeatDef {
  id: number;
  table: number;
  front: boolean;
  x: number;
  y: number;
  /** Seated draw X (shifted by +/-12 so both faces separate cleanly). */
  sitX: number;
  /** Facing direction while seated (+1 right for back seat, -1 left for front seat). */
  sitFlip: 1 | -1;
  /** y of the walking lane used to reach this seat (tableY +/- 52). */
  laneY: number;
  /** x of the waiter delivery spot (170 left tables, 205 right tables). */
  edgeX: number;
  /** y of the waiter delivery spot (tableY + 10). */
  edgeY: number;
}

export const SEATS: readonly SeatDef[] = TABLES.flatMap((t, ti) =>
  [true, false].map((front): SeatDef => {
    const y = front ? t.y + CHAIR_DY : t.y - CHAIR_DY;
    const isLeftTable = t.x < 188;
    return {
      id: ti * 2 + (front ? 0 : 1),
      table: ti,
      front,
      x: t.x,
      y,
      sitX: front ? t.x + SEAT_SIT_DX : t.x - SEAT_SIT_DX,
      sitFlip: front ? -1 : 1,
      laneY: front ? t.y + SEAT_LANE_DY : t.y - SEAT_LANE_DY,
      edgeX: isLeftTable ? 170 : 205,
      edgeY: t.y + 10,
    };
  }),
);

export const COUNTER = { x: 145, y: 385, w: 80, h: 64 };
export const TRAY_POINT: Pt = { x: 145, y: 374 };
export const ORDER_POINT: Pt = { x: 199, y: 390 };
export const QUEUE_POINT: Pt = { x: 199, y: 422 };
export const ENTRY_POINT: Pt = { x: 199, y: 452 };
export const CENTER_LANE_X = 188;
export const EXIT_POINT: Pt = { x: 188, y: 50 };
export const BALLOON_POINT: Pt = { x: 199, y: 339 };

/** Three waiter idle spots (57 §1). */
export const WAITER_HOMES: readonly Pt[] = [
  { x: 99, y: 394 },
  { x: 263, y: 394 },
  { x: 188, y: 310 },
];
/** Primary waiter home (kept for API compatibility). */
export const WAITER_HOME: Pt = WAITER_HOMES[0];

/** Pickup points for each station (left x=100, right x=275; rows y=88/203/318). */
export const STATION_PICKUP: Readonly<Record<BusinessId, Pt>> = {
  simit: { x: 100, y: 318 },
  cay: { x: 275, y: 318 },
  doner: { x: 100, y: 203 },
  lahmacun: { x: 275, y: 203 },
  baklava: { x: 100, y: 88 },
  kafe: { x: 275, y: 88 },
};
/** Primary pickup point (simit, kept for API compatibility). */
export const WAITER_PICKUP: Pt = STATION_PICKUP.simit;

/** Master stands behind station counter: foot at (stationX, stationY + 4). */
export const USTA_DY = 4;

/** Coin pile center offset from table center: (tableX, tableY - 24). */
export const COIN_OFFSET_Y = -24;
/** Target point where collected/auto-collected coins fly (top-left cash HUD direction). */
export const CASH_TARGET_POINT: Pt = { x: 64, y: 12 };

/** Ready tray draw point on a station's inner countertop edge. */
export function stationTrayPoint(st: StationDef): Pt {
  'worklet';
  return {
    x: st.x + (st.side === 'left' ? 28 : -28),
    y: st.y + 8,
  };
}

/** Coin pile center point in world units for a given table index. */
export function tableCoinPoint(tableIndex: number): Pt {
  'worklet';
  const t = TABLES[tableIndex];
  return { x: t.x, y: t.y + COIN_OFFSET_Y };
}

/** Plate draw point on the table for a given seat (front vs back side). */
export function seatPlatePoint(seat: SeatDef): Pt {
  'worklet';
  const t = TABLES[seat.table];
  return {
    x: t.x + (seat.front ? 10 : -10),
    y: t.y + (seat.front ? 4 : -6),
  };
}

export const SPRITE_CELL_W = 96;
export const SPRITE_CELL_H = 128;
export const SPRITE_FOOT: Pt = { x: 48, y: 120 };
/** Character cell in world units: 48x64 (57 §1). */
export const SPRITE_WORLD_W = 48;
export const SPRITE_WORLD_H = 64;

/** Safe horizontal transfer Y above the counter (counter top is 385 - 32 = 353). */
const COUNTER_CLEAR_Y = 318;

function pushUnique(out: Pt[], p: Pt): void {
  'worklet';
  const last = out.length > 0 ? out[out.length - 1] : null;
  if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) return;
  out.push(p);
}

/** Customer route from order point to seat: center -> lane -> seat X -> seat. */
export function seatRouteIn(seat: SeatDef): Pt[] {
  'worklet';
  const out: Pt[] = [];
  pushUnique(out, { x: CENTER_LANE_X, y: seat.laneY });
  pushUnique(out, { x: seat.x, y: seat.laneY });
  pushUnique(out, { x: seat.x, y: seat.y });
  return out;
}

/** Customer route from seat to exit archway: lane -> center -> exit. */
export function seatRouteOut(seat: SeatDef): Pt[] {
  'worklet';
  const out: Pt[] = [];
  pushUnique(out, { x: seat.x, y: seat.laneY });
  pushUnique(out, { x: CENTER_LANE_X, y: seat.laneY });
  pushUnique(out, EXIT_POINT);
  return out;
}

/**
 * Waiter route from any current position to a station pickup point,
 * routing above the counter (y <= 318) whenever crossing sides.
 */
export function waiterRouteToPickup(from: Pt, stationId: BusinessId): Pt[] {
  'worklet';
  const pickup = STATION_PICKUP[stationId];
  const out: Pt[] = [];
  const sameLeftSide = from.x <= 102 && pickup.x <= 102;
  const sameRightSide = from.x >= 260 && pickup.x >= 260;

  if (sameLeftSide || sameRightSide) {
    if (Math.abs(from.x - pickup.x) > 0.5) {
      pushUnique(out, { x: pickup.x, y: from.y });
    }
    pushUnique(out, pickup);
    return out;
  }

  if (from.y > COUNTER_CLEAR_Y) {
    pushUnique(out, { x: from.x, y: COUNTER_CLEAR_Y });
    pushUnique(out, { x: CENTER_LANE_X, y: COUNTER_CLEAR_Y });
  } else {
    pushUnique(out, { x: CENTER_LANE_X, y: from.y });
  }
  pushUnique(out, { x: CENTER_LANE_X, y: pickup.y });
  pushUnique(out, pickup);
  return out;
}

/**
 * Waiter route from station pickup to table delivery edge (57 §1):
 * pickup -> (188, pickup.y) -> (188, tableY+10) -> (170|205, tableY+10).
 */
export function waiterRouteToSeat(seat: SeatDef, stationId: BusinessId = 'simit'): Pt[] {
  'worklet';
  const pickup = STATION_PICKUP[stationId];
  const out: Pt[] = [];
  pushUnique(out, { x: CENTER_LANE_X, y: pickup.y });
  pushUnique(out, { x: CENTER_LANE_X, y: seat.edgeY });
  pushUnique(out, { x: seat.edgeX, y: seat.edgeY });
  return out;
}

/** Waiter route from any position safely back to its home point without intersecting COUNTER. */
export function waiterRouteToHome(from: Pt, home: Pt = WAITER_HOME): Pt[] {
  'worklet';
  const out: Pt[] = [];
  const sameLeftSide = from.x <= 102 && home.x <= 102;
  const sameRightSide = from.x >= 260 && home.x >= 260;
  if (sameLeftSide || sameRightSide) {
    if (Math.abs(from.x - home.x) > 0.5) {
      pushUnique(out, { x: home.x, y: from.y });
    }
    pushUnique(out, home);
    return out;
  }

  if (from.y > COUNTER_CLEAR_Y) {
    pushUnique(out, { x: from.x, y: COUNTER_CLEAR_Y });
  }
  pushUnique(out, { x: CENTER_LANE_X, y: Math.min(from.y, COUNTER_CLEAR_Y) });
  if (home.y > COUNTER_CLEAR_Y) {
    pushUnique(out, { x: CENTER_LANE_X, y: COUNTER_CLEAR_Y });
    pushUnique(out, { x: home.x, y: COUNTER_CLEAR_Y });
    pushUnique(out, home);
  } else {
    pushUnique(out, { x: CENTER_LANE_X, y: home.y });
    pushUnique(out, home);
  }
  return out;
}

/** Waiter return route from table delivery spot back to its home point (reverse path). */
export function waiterRouteBack(seat: SeatDef, home: Pt = WAITER_HOME): Pt[] {
  'worklet';
  const out: Pt[] = [];
  pushUnique(out, { x: CENTER_LANE_X, y: seat.edgeY });
  if (home.y > COUNTER_CLEAR_Y) {
    pushUnique(out, { x: CENTER_LANE_X, y: COUNTER_CLEAR_Y });
    pushUnique(out, { x: home.x, y: COUNTER_CLEAR_Y });
    pushUnique(out, home);
  } else {
    pushUnique(out, { x: CENTER_LANE_X, y: home.y });
    pushUnique(out, home);
  }
  return out;
}

export interface RoomMetrics {
  w: number;
  h: number;
  sx: number;
  sy: number;
  /** Uniform sprite/furniture scale: min(sx, 1.20 * sy) (57 §1). */
  s: number;
}

export function makeMetrics(w: number, h: number): RoomMetrics {
  const sx = w / WORLD_W;
  const sy = h / WORLD_H;
  return { w, h, sx, sy, s: Math.min(sx, 1.2 * sy) };
}

export function toScreen(m: RoomMetrics, p: Pt): Pt {
  return { x: p.x * m.sx, y: p.y * m.sy };
}

export interface TargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Centered touch rect (screen pt) of at least 44x44. */
export function targetRect(m: RoomMetrics, c: Pt, worldW: number, worldH: number): TargetRect {
  const width = Math.max(MIN_TARGET_PT, worldW * m.s);
  const height = Math.max(MIN_TARGET_PT, worldH * m.s);
  const p = toScreen(m, c);
  return { left: p.x - width / 2, top: p.y - height / 2, width, height };
}

export const FLOOR_SRC_W = 1152;
export const FLOOR_SRC_H = 1536;
/** Top 16% preserves the entire turquoise çini wall and archway pillar bases unstretched. */
const FLOOR_TOP_FRAC = 0.16;
const FLOOR_BOTTOM_FRAC = 0.08;

export interface Slice {
  sy: number;
  sh: number;
  dy: number;
  dh: number;
}

/**
 * The 3:4 floor is drawn full-width in three horizontal slices: the arch band
 * and the entrance threshold keep their natural scale, the tiled middle takes
 * the remaining height.
 */
export function floorSlices(w: number, h: number): Slice[] {
  const k = w / FLOOR_SRC_W;
  const topSrc = FLOOR_SRC_H * FLOOR_TOP_FRAC;
  const botSrc = FLOOR_SRC_H * FLOOR_BOTTOM_FRAC;
  const midSrc = FLOOR_SRC_H - topSrc - botSrc;
  const topH = Math.min(topSrc * k, h * 0.4);
  const botH = Math.min(botSrc * k, h * 0.4);
  const midH = Math.max(0, h - topH - botH);
  return [
    { sy: 0, sh: topSrc, dy: 0, dh: topH },
    { sy: topSrc, sh: midSrc, dy: topH, dh: midH },
    { sy: topSrc + midSrc, sh: botSrc, dy: topH + midH, dh: botH },
  ];
}

/** Depth key for a chair: back chair behind back guest, front backrest in front of front guest. */
export function chairDepth(seat: SeatDef): number {
  return seat.front ? Math.round(seat.y) + 4 : Math.round(seat.y) - 2;
}

/** Depth (foot y) of each static item, used to interleave actors. */
export function staticDepths(): number[] {
  const set = new Set<number>();
  for (const st of STATIONS) set.add(Math.round(st.y + STATION_H / 2 - 2));
  for (const t of TABLES) set.add(Math.round(t.y + TABLE_H / 2));
  for (const s of SEATS) set.add(chairDepth(s));
  set.add(Math.round(COUNTER.y + COUNTER.h / 2 - 2));
  return Array.from(set).sort((a, b) => a - b);
}

export interface ChromeLayout {
  compact: boolean;
  headerH: number;
  questH: number;
  tabH: number;
  panelH: number;
  roomH: number;
}

// SE safe height 647 − (44 + 48 + 156) leaves 399 pt for the room.
export const COURTYARD_PANEL_H = 196;
export const COMPACT_PANEL_H = 156;

export function computeChromeLayout(safeH: number): ChromeLayout {
  const compact = safeH > 0 && safeH < 703;
  const headerH = compact ? 44 : 48;
  const questH = 0;
  const tabH = compact ? 48 : 56;
  const panelH = compact ? COMPACT_PANEL_H : COURTYARD_PANEL_H;
  const roomH = Math.max(0, safeH - (headerH + questH + tabH + panelH));
  return { compact, headerH, questH, tabH, panelH, roomH };
}

export function lerp(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}
