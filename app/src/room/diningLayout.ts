/**
 * Per-restaurant dining hall variants (pure data, no React).
 *
 * Every variant is derived from the base TABLES_V3 / SEATS_V3 constants (which stay untouched):
 *  - the four base table "positions" are re-assigned to table indices (changes unlock order), and
 *  - each position gets one rigid translation applied to EVERY point of its table and both seats
 *    (table, contact lines, delivery X, tip point, chairs, guests, plates, waiter stops, touch centers, sort Ys).
 * Facing, touch sizes, seat/table offsets relative to each other and the central aisle, offerer and door
 * points are never altered, so customer/tip/waiter clearances hold by construction.
 *
 * Keys are stable: tables[i].tableIndex === i, seats[s].seatId === s (= table * 2 + isFront),
 * byTable[i] === [backSeat, frontSeat] of table i.
 */
import { RESTAURANT_ROUTES } from '../config/restaurants';
import type { PtV3, SeatLayoutV3, TableLayoutV3 } from './roomLayout';
import { SEATS_V3, TABLES_V3 } from './roomLayout';
import type { SeatIndex, TableIndex } from './v3Contract';

export interface DiningLayoutV3 {
  readonly tables: readonly TableLayoutV3[];
  readonly seats: readonly SeatLayoutV3[];
  readonly byTable: readonly (readonly SeatLayoutV3[])[];
}

/** [outward, dy]: outward moves a table away from the central aisle (left col -x, right col +x). */
type Shift = readonly [number, number];

interface VariantSpec {
  /** order[tableIndex] = base position (0..3) whose spot that table occupies. */
  readonly order: readonly [number, number, number, number];
  /** Shift per base POSITION (not per table index). */
  readonly shifts: readonly [Shift, Shift, Shift, Shift];
}

// Safe envelopes (world units) that keep tips off the aisle, seats on screen,
// rows clear of the kitchen/waiter homes and of the door/offerer, and row gap >= ~16.
const OUT_MIN = -2;
const OUT_MAX = 8;
const ROW0_DY_MIN = -4;
const ROW0_DY_MAX = 8;
const ROW1_DY_MIN = -8;
const ROW1_DY_MAX = 6;
const MIN_COLUMN_DY_DELTA = -9; // dyRow1 - dyRow0 for the same column

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const ZERO: Shift = [0, 0];
const IDENTITY_ORDER = [0, 1, 2, 3] as const;

/**
 * Specs per city, indexed by position in RESTAURANT_ROUTES[city] (size 2 -> ... -> 6).
 * City 0 / size 6 (last entry) is the untouched base.
 */
const SPECS: readonly (readonly VariantSpec[])[] = [
  // City 0 — street stall -> grand restaurant (default growth, near-base)
  [
    { order: [0, 1, 3, 2], shifts: [[3, 2], [1, -2], [5, 0], [0, 3]] },
    { order: [0, 1, 2, 3], shifts: [[2, 3], [4, 0], [0, -2], [6, 2]] },
    { order: [1, 0, 2, 3], shifts: [[5, 0], [2, 4], [3, 2], [-1, -3]] },
    { order: [0, 1, 2, 3], shifts: [[1, -2], [3, 2], [4, -4], [2, 0]] },
    { order: IDENTITY_ORDER, shifts: [ZERO, ZERO, ZERO, ZERO] },
  ],
  // City 1 — 2 / 4 / 6
  [
    { order: [2, 3, 0, 1], shifts: [[4, 4], [6, -1], [2, -2], [0, 2]] },
    { order: [1, 0, 3, 2], shifts: [[0, 3], [5, 2], [6, -5], [3, 1]] },
    { order: [0, 2, 1, 3], shifts: [[3, -3], [7, 5], [1, 1], [-2, -4]] },
  ],
  // City 2 — 2 / 3 / 5 / 6
  [
    { order: [0, 2, 1, 3], shifts: [[6, -1], [0, 3], [2, 4], [4, -2]] },
    { order: [2, 0, 3, 1], shifts: [[2, 5], [3, -3], [-1, 0], [7, 3]] },
    { order: [1, 3, 0, 2], shifts: [[4, 1], [1, 6], [5, -3], [-2, 2]] },
    { order: [3, 1, 2, 0], shifts: [[0, -3], [5, 0], [7, 1], [2, -5]] },
  ],
  // City 3 — 2 / 4 / 5 / 6
  [
    { order: [1, 0, 3, 2], shifts: [[1, 2], [4, 4], [3, -2], [5, 0]] },
    { order: [0, 3, 1, 2], shifts: [[7, 0], [-1, 3], [1, 3], [3, -4]] },
    { order: [2, 3, 1, 0], shifts: [[3, -2], [2, 1], [6, 2], [-2, -1]] },
    { order: [0, 1, 3, 2], shifts: [[2, 4], [6, -3], [-1, -1], [4, 5]] },
  ],
  // City 4 — 2 / 3 / 4 / 6
  [
    { order: [3, 2, 1, 0], shifts: [[5, 3], [0, -1], [1, 2], [7, -3]] },
    { order: [0, 2, 3, 1], shifts: [[0, -4], [3, 2], [4, -2], [1, 3]] },
    { order: [1, 2, 0, 3], shifts: [[6, 2], [1, 3], [-2, 0], [3, -5]] },
    { order: [2, 0, 1, 3], shifts: [[4, -1], [2, 0], [2, 3], [-1, 4]] },
  ],
  // City 5 — 2 / 3 / 5 / 6
  [
    { order: [1, 3, 0, 2], shifts: [[2, 0], [7, 4], [0, -4], [5, 2]] },
    { order: [3, 0, 2, 1], shifts: [[5, 5], [3, 1], [6, -3], [-2, -2]] },
    { order: [2, 1, 3, 0], shifts: [[1, -3], [6, 2], [3, 5], [1, 0]] },
    { order: [1, 0, 2, 3], shifts: [[3, 3], [0, -4], [0, 0], [5, 3]] },
  ],
];

function shiftPt(p: PtV3, dx: number, dy: number): PtV3 {
  return { x: p.x + dx, y: p.y + dy };
}

function buildBaseLayout(): DiningLayoutV3 {
  const byTable = TABLES_V3.map((t) => SEATS_V3.filter((s) => s.tableIndex === t.tableIndex));
  return { tables: TABLES_V3, seats: SEATS_V3, byTable };
}

/** Sanitize shifts into the safe envelope; returns per-position [dx, dy]. */
function resolveOffsets(shifts: VariantSpec['shifts']): readonly (readonly [number, number])[] {
  const dys = TABLES_V3.map((t, pos) => {
    const dy = shifts[pos][1];
    return t.row === 0
      ? clamp(dy, ROW0_DY_MIN, ROW0_DY_MAX)
      : clamp(dy, ROW1_DY_MIN, ROW1_DY_MAX);
  });
  // Keep same-column row gap: row-1 table may not rise too far toward its row-0 neighbour.
  TABLES_V3.forEach((t, pos) => {
    if (t.row !== 1) return;
    const above = TABLES_V3.findIndex((o) => o.col === t.col && o.row === 0);
    if (above >= 0) dys[pos] = Math.max(dys[pos], dys[above] + MIN_COLUMN_DY_DELTA);
  });
  return TABLES_V3.map((t, pos) => {
    const out = clamp(shifts[pos][0], OUT_MIN, OUT_MAX);
    return [t.col === 0 ? -out : out, dys[pos]] as const;
  });
}

function buildVariant(spec: VariantSpec): DiningLayoutV3 {
  const offsets = resolveOffsets(spec.shifts);
  const tables: TableLayoutV3[] = [];
  const seats: SeatLayoutV3[] = [];
  const byTable: SeatLayoutV3[][] = [];

  spec.order.forEach((pos, i) => {
    const base = TABLES_V3[pos];
    const [dx, dy] = offsets[pos];
    const tableIndex = i as TableIndex;

    tables.push({
      tableIndex,
      col: base.col,
      row: base.row,
      x: base.x + dx,
      y: base.y + dy,
      width: base.width,
      height: base.height,
      backContactY: base.backContactY + dy,
      frontContactY: base.frontContactY + dy,
      deliveryX: base.deliveryX + dx,
      tipPoint: shiftPt(base.tipPoint, dx, dy),
    });

    const group: SeatLayoutV3[] = SEATS_V3.filter((s) => s.tableIndex === base.tableIndex)
      .sort((a, b) => Number(a.isFront) - Number(b.isFront))
      .map((s) => ({
        seatId: (i * 2 + (s.isFront ? 1 : 0)) as SeatIndex,
        tableIndex,
        isFront: s.isFront,
        chairPt: shiftPt(s.chairPt, dx, dy),
        chairSortY: s.chairSortY + dy,
        guestPt: shiftPt(s.guestPt, dx, dy),
        guestSortY: s.guestSortY + dy,
        facing: s.facing,
        platePt: shiftPt(s.platePt, dx, dy),
        plateSortY: s.plateSortY + dy,
        waiterDeliverPt: shiftPt(s.waiterDeliverPt, dx, dy),
        touchCenter: shiftPt(s.touchCenter, dx, dy),
        touchW: s.touchW,
        touchH: s.touchH,
      }));
    seats.push(...group);
    byTable.push(group);
  });

  return { tables, seats, byTable };
}

const BASE_LAYOUT: DiningLayoutV3 = buildBaseLayout();

/** All 24 city/size variants, precomputed once. Index: [city][position of size in the city's route]. */
const VARIANTS: readonly (readonly DiningLayoutV3[])[] = RESTAURANT_ROUTES.map((route, city) =>
  route.map((_, stage) => {
    const spec = SPECS[city]?.[stage];
    // City 0 / last stage is the exact base (same constants, not copies).
    if (!spec || (city === 0 && stage === route.length - 1)) return BASE_LAYOUT;
    return buildVariant(spec);
  }),
);

/**
 * Dining layout for a restaurant stop (`cityIndex`) at a given restaurant `size`
 * (one of RESTAURANT_ROUTES[cityIndex]). Unsupported city/size falls back to the base layout
 * (identical to city 0, size 6).
 */
export function diningLayout(cityIndex: number, size: number): DiningLayoutV3 {
  if (!Number.isInteger(cityIndex) || !Number.isInteger(size)) return BASE_LAYOUT;
  const route = RESTAURANT_ROUTES[cityIndex];
  if (!route) return BASE_LAYOUT;
  const stage = route.indexOf(size);
  return stage < 0 ? BASE_LAYOUT : (VARIANTS[cityIndex]?.[stage] ?? BASE_LAYOUT);
}
