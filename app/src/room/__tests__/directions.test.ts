import {
  CLOTHING_DRAW_ORDER,
  FACING_DIRS_4,
  FACING_DIRS_8,
  MOCK_MANIFEST_V1_8DIR,
  PLACEHOLDER_MANIFEST_V1,
  clothingAtlasKey,
  customerWalkAtlasKey,
  fallbackHandOffsetWorld,
  fallbackTrayOffsetWorld,
  getFallbackHumanFacingCue,
  getFallbackPetFacingCue,
  hasEightDirAtlas,
  inferSheetCols,
  isValidManifestV1,
  resolveActorLayeredFrames,
  resolveAtlasAnchorPx,
  resolveAtlasFrame,
  resolveAtlasFrameStrict,
  resolveCustomerAtlasEntry,
  resolveDirIndex,
  selectCustomerVariant,
  vectorToDir,
  vectorToDir4,
  vectorToDir8,
  type AtlasEntry,
  type AtlasManifestV1,
  type ClothingSetId,
  type CustomerVariantId,
  type FacingDir,
  type PetId,
} from '../atlasContract';
import { computeRoomContentMetrics } from '../roomAssetState';
import {
  MAX_INTERPOLATION_LEAD_SEC,
  PET_LAG_SEC,
  clampDisplayActiveSec,
  evaluateRoomScene,
} from '../roomEngine';
import {
  CENTER_AISLE_X,
  COUNTER_CENTER_X,
  COUNTER_FRONT_Y,
  COUNTER_WIDTH,
  CUSTOMER_DOOR_PT,
  MIN_TARGET_PT_V3,
  OFFERER_DOOR_PT,
  OFFERER_WAIT_PT,
  SEATS_V3,
  TABLES_V3,
  WAITER_HOMES_V3,
  WAITER_PICKUP_Y,
  WORLD_H_V3,
  WORLD_W_V3,
  buildCustomerWalkInPath,
  buildCustomerWalkOutPath,
  buildWaiterDeliveryPath,
  buildWaiterReturnPath,
  getStandAnchorScreen,
  makeScrollableViewport,
  samplePolyline,
  screenToWorldV3,
  worldToScreenV3,
  type PtV3,
} from '../roomLayout';
import {
  RECIPE_SLOT_INDICES,
  createBusyHallScenario,
  createSixOfSixScenario,
  type RoomOrderPhase,
  type RoomViewSnapshot,
} from '../v3Contract';

const CLOTHING_SETS: readonly ClothingSetId[] = ['susam', 'lale', 'bogaz'];
const PET_IDS: readonly PetId[] = ['serce', 'tekir', 'marti'];

const OPPOSITE_DIR: Record<FacingDir, FacingDir> = {
  E: 'W',
  SE: 'NW',
  S: 'N',
  SW: 'NE',
  W: 'E',
  NW: 'SE',
  N: 'S',
  NE: 'SW',
};

function degVec(deg: number): { dx: number; dy: number } {
  const rad = (deg * Math.PI) / 180;
  return { dx: Math.cos(rad), dy: Math.sin(rad) };
}

describe('vectorToDir8 & vectorToDir (8-dir axes, diagonals, boundaries, edge vectors)', () => {
  it('maps cardinal axes and exact 45-degree diagonals in world space (+x right, +y down)', () => {
    const cases: readonly [number, number, FacingDir][] = [
      [1, 0, 'E'],
      [0, 1, 'S'],
      [-1, 0, 'W'],
      [0, -1, 'N'],
      [1, 1, 'SE'],
      [-1, 1, 'SW'],
      [-1, -1, 'NW'],
      [1, -1, 'NE'],
    ];

    for (const [dx, dy, expected] of cases) {
      expect(vectorToDir8(dx, dy)).toBe(expected);
      expect(vectorToDir(dx, dy)).toBe(expected);
      expect(vectorToDir(dx, dy, 'SE', '8')).toBe(expected);
    }
  });

  it('breaks all 8 sector boundaries (22.5° + k*45°) clockwise and separates -0.01° / +0.01°', () => {
    const boundaries: readonly {
      deg: number;
      ccw: FacingDir;
      tieCw: FacingDir;
    }[] = [
      { deg: 22.5, ccw: 'E', tieCw: 'SE' },
      { deg: 67.5, ccw: 'SE', tieCw: 'S' },
      { deg: 112.5, ccw: 'S', tieCw: 'SW' },
      { deg: 157.5, ccw: 'SW', tieCw: 'W' },
      { deg: 202.5, ccw: 'W', tieCw: 'NW' },
      { deg: 247.5, ccw: 'NW', tieCw: 'N' },
      { deg: 292.5, ccw: 'N', tieCw: 'NE' },
      { deg: 337.5, ccw: 'NE', tieCw: 'E' },
    ];

    for (const { deg, ccw, tieCw } of boundaries) {
      const exact = degVec(deg);
      const below = degVec(deg - 0.01);
      const above = degVec(deg + 0.01);

      expect(vectorToDir8(exact.dx, exact.dy)).toBe(tieCw);
      expect(vectorToDir8(below.dx, below.dy)).toBe(ccw);
      expect(vectorToDir8(above.dx, above.dy)).toBe(tieCw);
    }

    // Negative boundary alias: -22.5° === 337.5°
    const negTie = degVec(-22.5);
    const negBelow = degVec(-22.51);
    const negAbove = degVec(-22.49);
    expect(vectorToDir8(negTie.dx, negTie.dy)).toBe('E');
    expect(vectorToDir8(negBelow.dx, negBelow.dy)).toBe('NE');
    expect(vectorToDir8(negAbove.dx, negAbove.dy)).toBe('E');
  });

  it('preserves fallback for zero-length, sub-epsilon, and non-finite vectors for every FacingDir', () => {
    const invalidVecs: readonly [number, number][] = [
      [0, 0],
      [-0, 0],
      [1e-9, -1e-9],
      [NaN, 1],
      [1, NaN],
      [1, Infinity],
      [-Infinity, 0],
    ];

    for (const fb of FACING_DIRS_8) {
      for (const [dx, dy] of invalidVecs) {
        expect(vectorToDir8(dx, dy, fb)).toBe(fb);
        expect(vectorToDir(dx, dy, fb, '8')).toBe(fb);
        expect(vectorToDir4(dx, dy, fb)).toBe(fb);
      }
    }
  });
});

describe('samplePolyline & waypoint routes', () => {
  it('preserves fallbackDir for empty, single-point, and all-zero-length polylines', () => {
    for (const fb of FACING_DIRS_8) {
      expect(samplePolyline([], 0.5, fb)).toEqual({
        x: CENTER_AISLE_X,
        y: WAITER_PICKUP_Y,
        dir: fb,
      });

      expect(samplePolyline([{ x: 42, y: 84 }], 0.5, fb)).toEqual({
        x: 42,
        y: 84,
        dir: fb,
      });

      const zeroPath: PtV3[] = [
        { x: 10, y: 20 },
        { x: 10, y: 20 },
        { x: 10 + 1e-6, y: 20 - 1e-6 },
      ];
      expect(samplePolyline(zeroPath, 0, fb).dir).toBe(fb);
      expect(samplePolyline(zeroPath, 1, fb).dir).toBe(fb);
    }
  });

  it('never reverts to fallbackDir on leading, middle, or trailing zero-length segments', () => {
    const leadingZero: PtV3[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    expect(samplePolyline(leadingZero, 0, 'NW').dir).toBe('E');
    expect(samplePolyline(leadingZero, 0.5, 'NW').dir).toBe('E');
    expect(samplePolyline(leadingZero, 1, 'NW').dir).toBe('E');

    const middleZero: PtV3[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(samplePolyline(middleZero, 0.25, 'NW').dir).toBe('E');
    expect(samplePolyline(middleZero, 0.5, 'NW').dir).toBe('E');
    expect(samplePolyline(middleZero, 0.75, 'NW').dir).toBe('S');
    expect(samplePolyline(middleZero, 1, 'NW').dir).toBe('S');

    const trailingZero: PtV3[] = [
      { x: 0, y: 0 },
      { x: 0, y: -100 },
      { x: 0, y: -100 },
      { x: 0 + 1e-6, y: -100 },
    ];
    expect(samplePolyline(trailingZero, 0, 'SE').dir).toBe('N');
    expect(samplePolyline(trailingZero, 1, 'SE')).toEqual({ x: 0, y: -100, dir: 'N' });
  });

  it('transitions cleanly across L-path and Z-path corners including diagonals', () => {
    const zPath: PtV3[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }, // E (len 100)
      { x: 100, y: 100 }, // S (len 100)
      { x: 0, y: 100 }, // W (len 100)
    ];
    expect(samplePolyline(zPath, 0.15).dir).toBe('E');
    expect(samplePolyline(zPath, 0.5).dir).toBe('S');
    expect(samplePolyline(zPath, 0.85).dir).toBe('W');

    const diagPath: PtV3[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }, // E (100)
      { x: 200, y: 100 }, // SE (~141.42)
      { x: 200, y: 200 }, // S (100)
      { x: 100, y: 300 }, // SW (~141.42)
    ];
    expect(samplePolyline(diagPath, 0.1).dir).toBe('E');
    expect(samplePolyline(diagPath, 0.35).dir).toBe('SE');
    expect(samplePolyline(diagPath, 0.6).dir).toBe('S');
    expect(samplePolyline(diagPath, 0.9).dir).toBe('SW');
  });

  it('produces exact opposite directions on every segment when a polyline is reversed', () => {
    const forward: PtV3[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }, // E
      { x: 200, y: 100 }, // SE
      { x: 200, y: 200 }, // S
      { x: 100, y: 300 }, // SW
    ];
    const reversed = forward.slice().reverse();

    const segLengths = forward.slice(0, -1).map((p, i) => Math.hypot(forward[i + 1].x - p.x, forward[i + 1].y - p.y));
    const total = segLengths.reduce((a, b) => a + b, 0);

    let acc = 0;
    for (let i = 0; i < segLengths.length; i++) {
      const midT = (acc + segLengths[i] * 0.5) / total;
      const revMidT = 1 - midT;
      const fwdDir = samplePolyline(forward, midT, 'SE', '8').dir;
      const revDir = samplePolyline(reversed, revMidT, 'SE', '8').dir;
      expect(revDir).toBe(OPPOSITE_DIR[fwdDir]);
      acc += segLengths[i];
    }
  });

  it('produces exact 8-dir segment headings for waiter delivery and return paths on left & right tables', () => {
    const sampleSegmentDirs = (pts: readonly PtV3[]): FacingDir[] => {
      const lens = pts.slice(0, -1).map((p, i) => Math.hypot(pts[i + 1].x - p.x, pts[i + 1].y - p.y));
      const total = lens.reduce((a, b) => a + b, 0);
      const dirs: FacingDir[] = [];
      let acc = 0;
      for (const len of lens) {
        dirs.push(samplePolyline(pts, (acc + len * 0.5) / total, 'SE', '8').dir);
        acc += len;
      }
      return dirs;
    };

    // Left table (table 0, seat 0) from left shelf slot 0 (x=65 < 187.5): E -> N -> W
    expect(sampleSegmentDirs(buildWaiterDeliveryPath(0, 0))).toEqual(['E', 'N', 'W']);
    // Left table (table 2, seat 5) from right shelf slot 7 (x=310 > 187.5): W -> N -> W
    expect(sampleSegmentDirs(buildWaiterDeliveryPath(7, 5))).toEqual(['W', 'N', 'W']);
    // Right table (table 1, seat 2) from left shelf slot 0: E -> N -> E
    expect(sampleSegmentDirs(buildWaiterDeliveryPath(0, 2))).toEqual(['E', 'N', 'E']);
    // Right table (table 3, seat 7) from right shelf slot 7: W -> N -> E
    expect(sampleSegmentDirs(buildWaiterDeliveryPath(7, 7))).toEqual(['W', 'N', 'E']);

    // Return paths:
    // Left seat 0 -> waiter 0 (home x=108 < 187.5): E -> S -> W
    expect(sampleSegmentDirs(buildWaiterReturnPath(0, 0))).toEqual(['E', 'S', 'W']);
    // Left seat 4 -> waiter 1 (home x=267 > 187.5): E -> S -> E
    expect(sampleSegmentDirs(buildWaiterReturnPath(4, 1))).toEqual(['E', 'S', 'E']);
    // Right seat 3 -> waiter 0 (home x=108 < 187.5): W -> S -> W
    expect(sampleSegmentDirs(buildWaiterReturnPath(3, 0))).toEqual(['W', 'S', 'W']);
    // Right seat 7 -> waiter 1 (home x=267 > 187.5): W -> S -> E
    expect(sampleSegmentDirs(buildWaiterReturnPath(7, 1))).toEqual(['W', 'S', 'E']);

    // Home sanity check
    expect(WAITER_HOMES_V3[0].x).toBeLessThan(CENTER_AISLE_X);
    expect(WAITER_HOMES_V3[1].x).toBeGreaterThan(CENTER_AISLE_X);
  });
});

describe('frame skipping, pet lagged heading, offerer door directions, and fixed actors', () => {
  function baseSnap(nowSec: number): RoomViewSnapshot {
    const s = createBusyHallScenario(nowSec);
    return {
      ...s,
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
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
      equipped: { hat: null, apron: null, shoes: null, pet: 'tekir' },
    };
  }

  it('clamps display clock lead to +0.25s and immediately re-syncs across skipped segments', () => {
    expect(clampDisplayActiveSec(50, 0)).toBe(50);
    expect(clampDisplayActiveSec(50, 0.1)).toBeCloseTo(50.1, 6);
    expect(clampDisplayActiveSec(50, 10)).toBe(50 + MAX_INTERPOLATION_LEAD_SEC);
    expect(clampDisplayActiveSec(50, -5)).toBe(50);

    const snap: RoomViewSnapshot = {
      ...baseSnap(100),
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
          state: 'delivering',
          orderId: 'ord_jump',
          recipeSlot: 1,
          seatId: 4, // left table 2: E -> S -> W
          tableIndex: 2,
          shelfSlot: 0,
          startAtSec: 100,
          endAtSec: 102,
        },
      ],
      offerer: {
        active: true,
        offerId: 'offer_jump',
        rewardCash: 500,
        appearedAtSec: 100,
        expiresAtSec: 125,
      },
    };

    // Frame skip directly from t=0.1s into t=0.95s (last segment heading W) and offerer waiting
    const sEarly = evaluateRoomScene(snap, 100.2, MOCK_MANIFEST_V1_8DIR);
    const sSkipped = evaluateRoomScene(snap, 101.9, MOCK_MANIFEST_V1_8DIR);
    const wEarly = sEarly.drawList.find((d) => d.kind === 'waiter');
    const wSkipped = sSkipped.drawList.find((d) => d.kind === 'waiter');

    expect(wEarly?.kind === 'waiter' && wEarly.dir).toBe('SW');
    expect(wSkipped?.kind === 'waiter' && wSkipped.dir).toBe('W');
    // Re-evaluating at exact timestamp produces exact same pose regardless of prior frames
    const sFresh = evaluateRoomScene(snap, 101.9, MOCK_MANIFEST_V1_8DIR);
    expect(sSkipped).toEqual(sFresh);
  });

  it('computes pet lagged heading from its own lagged segment on both delivery and return paths', () => {
    // Delivery path (shelf 0 -> seat 4): E (len 122.5) -> S (len 208) -> W (len 51.5), total=382, dur=2s
    const deliverSnap: RoomViewSnapshot = {
      ...baseSnap(10),
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
          state: 'delivering',
          orderId: 'ord_d',
          recipeSlot: 0,
          seatId: 4,
          tableIndex: 2,
          shelfSlot: 0,
          startAtSec: 10,
          endAtSec: 12,
        },
      ],
    };

    // After the 0.35s pickup, waiter turns north while pet is still moving east
    const d1 = evaluateRoomScene(deliverSnap, 11.22, MOCK_MANIFEST_V1_8DIR);
    const w1 = d1.drawList.find((d) => d.kind === 'waiter');
    const p1 = d1.drawList.find((d) => d.kind === 'pet');
    expect(w1?.kind === 'waiter' && w1.dir).toBe('N');
    expect(p1?.kind === 'pet' && p1.clip).toBe('follow');
    expect(p1?.kind === 'pet' && p1.dir).toBe('E');

    const d2 = evaluateRoomScene(deliverSnap, 11.81, MOCK_MANIFEST_V1_8DIR);
    const w2 = d2.drawList.find((d) => d.kind === 'waiter');
    const p2 = d2.drawList.find((d) => d.kind === 'pet');
    expect(w2?.kind === 'waiter' && w2.dir).toBe('W');
    expect(p2?.kind === 'pet' && p2.dir).toBe('N');

    const returnSnap: RoomViewSnapshot = {
      ...baseSnap(20),
      waiters: [
        {
          waiterIndex: 0,
          hireOrder: 0,
          state: 'returning',
          orderId: null,
          recipeSlot: null,
          seatId: 4,
          tableIndex: 2,
          shelfSlot: null,
          startAtSec: 20,
          endAtSec: 22,
        },
      ],
    };

    const r1 = evaluateRoomScene(returnSnap, 20.62, MOCK_MANIFEST_V1_8DIR);
    const rw1 = r1.drawList.find((d) => d.kind === 'waiter');
    const rp1 = r1.drawList.find((d) => d.kind === 'pet');
    expect(rw1?.kind === 'waiter' && rw1.dir).toBe('S');
    expect(rp1?.kind === 'pet' && rp1.clip).toBe('follow');
    expect(rp1?.kind === 'pet' && rp1.dir).toBe('E');

    const r2 = evaluateRoomScene(returnSnap, 21.36, MOCK_MANIFEST_V1_8DIR);
    const rw2 = r2.drawList.find((d) => d.kind === 'waiter');
    const rp2 = r2.drawList.find((d) => d.kind === 'pet');
    expect(rw2?.kind === 'waiter' && rw2.dir).toBe('W');
    expect(rp2?.kind === 'pet' && rp2.dir).toBe('S');

    // Idle waiter -> pet is idle
    const idleScene = evaluateRoomScene(baseSnap(30), 30, MOCK_MANIFEST_V1_8DIR);
    const petIdle = idleScene.drawList.find((d) => d.kind === 'pet');
    expect(petIdle?.kind === 'pet' && petIdle.clip).toBe('idle');
    expect(PET_LAG_SEC).toBeCloseTo(0.28, 6);
  });

  it('uses S/S/N door directions on 8-dir offerer manifest and SE/SE/NE on legacy 4-dir manifest', () => {
    const snap: RoomViewSnapshot = {
      ...baseSnap(100),
      offerer: {
        active: true,
        offerId: 'offer_dir',
        rewardCash: 300,
        appearedAtSec: 100,
        expiresAtSec: 125,
      },
    };

    // 8-dir manifest
    const arr8 = evaluateRoomScene(snap, 101, MOCK_MANIFEST_V1_8DIR).drawList.find((d) => d.kind === 'offerer');
    const wait8 = evaluateRoomScene(snap, 110, MOCK_MANIFEST_V1_8DIR).drawList.find((d) => d.kind === 'offerer');
    const leave8 = evaluateRoomScene(snap, 124, MOCK_MANIFEST_V1_8DIR).drawList.find((d) => d.kind === 'offerer');
    expect(arr8?.kind === 'offerer' && { dir: arr8.dir, clip: arr8.clip }).toEqual({ dir: 'S', clip: 'walk' });
    expect(wait8?.kind === 'offerer' && { dir: wait8.dir, clip: wait8.clip }).toEqual({ dir: 'S', clip: 'wave' });
    expect(leave8?.kind === 'offerer' && { dir: leave8.dir, clip: leave8.clip }).toEqual({ dir: 'N', clip: 'walk' });
    expect(OFFERER_WAIT_PT.y).toBeGreaterThan(OFFERER_DOOR_PT.y);

    // Legacy 4-dir manifest
    const arr4 = evaluateRoomScene(snap, 101, PLACEHOLDER_MANIFEST_V1).drawList.find((d) => d.kind === 'offerer');
    const wait4 = evaluateRoomScene(snap, 110, PLACEHOLDER_MANIFEST_V1).drawList.find((d) => d.kind === 'offerer');
    const leave4 = evaluateRoomScene(snap, 124, PLACEHOLDER_MANIFEST_V1).drawList.find((d) => d.kind === 'offerer');
    expect(arr4?.kind === 'offerer' && { dir: arr4.dir, clip: arr4.clip }).toEqual({ dir: 'SE', clip: 'walk' });
    expect(wait4?.kind === 'offerer' && { dir: wait4.dir, clip: wait4.clip }).toEqual({ dir: 'SE', clip: 'wave' });
    expect(leave4?.kind === 'offerer' && { dir: leave4.dir, clip: leave4.clip }).toEqual({ dir: 'NE', clip: 'walk' });
  });

  it('faces working chefs toward stations and keeps seated guests facing their tables', () => {
    const base6 = createSixOfSixScenario(900);
    // Ensure all 8 seats have orders so every guest renders
    const fullOrders = SEATS_V3.map((seat, idx) => ({
      orderId: `ord_seat_${seat.seatId}`,
      seatId: seat.seatId,
      tableIndex: seat.tableIndex,
      recipeSlot: (idx % 6) as 0 | 1 | 2 | 3 | 4 | 5,
      recipeId: `tr_${idx % 6}`,
      phase: 'queued' as const,
      createdAtSec: 890 + idx,
    }));

    const scene = evaluateRoomScene({ ...base6, orders: fullOrders }, 900.1, MOCK_MANIFEST_V1_8DIR);
    const chefs = scene.drawList.filter((d) => d.kind === 'chef');
    expect(chefs).toHaveLength(4);
    for (const c of chefs) {
      if (c.kind !== 'chef') continue;
      if (c.clip === 'cook') expect(['NE', 'NW']).toContain(c.dir);
      else if (c.clip === 'idle') expect(c.dir).toBe(c.chefIndex < 2 ? 'SE' : 'SW');
    }

    const guests = scene.drawList.filter((d) => d.kind === 'seatedGuest');
    expect(guests).toHaveLength(8);
    const expectedSeatDirs: readonly FacingDir[] = ['SE', 'NW', 'SW', 'NE', 'SE', 'NW', 'SW', 'NE'];
    for (const g of guests) {
      if (g.kind !== 'seatedGuest') continue;
      expect(g.dir).toBe(expectedSeatDirs[g.seatId]);
    }
  });
});

describe('missing-direction nearest-dir fallback (resolveDirIndex & resolveAtlasFrame)', () => {
  it('resolves 2-dir chef [SE, SW] to angularly nearest dir with clockwise tie-breaks', () => {
    const dirs: readonly FacingDir[] = ['SE', 'SW'];
    expect(resolveDirIndex(dirs, 'SE')).toBe(0);
    expect(resolveDirIndex(dirs, 'SW')).toBe(1);
    expect(resolveDirIndex(dirs, 'E')).toBe(0);
    expect(resolveDirIndex(dirs, 'W')).toBe(1);
    expect(resolveDirIndex(dirs, 'NE')).toBe(0);
    expect(resolveDirIndex(dirs, 'NW')).toBe(1);
    expect(resolveDirIndex(dirs, 'S')).toBe(1); // clockwise tie from S -> SW
    expect(resolveDirIndex(dirs, 'N')).toBe(0); // clockwise tie from N -> SE

    const chef = MOCK_MANIFEST_V1_8DIR.atlases.chef;
    expect(resolveAtlasFrame(chef, 'cook', 'S', 0).row).toBe(2 + 1);
    expect(resolveAtlasFrame(chef, 'cook', 'N', 0).row).toBe(1);
  });

  it('resolves 4-dir legacy [SE, NE, NW, SW] exact matches and missing cardinals without dropping to row 0 blindly', () => {
    expect(resolveDirIndex(FACING_DIRS_4, 'SE')).toBe(0);
    expect(resolveDirIndex(FACING_DIRS_4, 'NE')).toBe(1);
    expect(resolveDirIndex(FACING_DIRS_4, 'NW')).toBe(2);
    expect(resolveDirIndex(FACING_DIRS_4, 'SW')).toBe(3);

    expect(resolveDirIndex(FACING_DIRS_4, 'E')).toBe(0); // SE
    expect(resolveDirIndex(FACING_DIRS_4, 'S')).toBe(3); // SW
    expect(resolveDirIndex(FACING_DIRS_4, 'W')).toBe(2); // NW
    expect(resolveDirIndex(FACING_DIRS_4, 'N')).toBe(1); // NE

    const waiter4 = PLACEHOLDER_MANIFEST_V1.atlases.waiter;
    expect(resolveAtlasFrame(waiter4, 'carry', 'S', 0).row).toBe(8 + 3);
    expect(resolveAtlasFrame(waiter4, 'carry', 'N', 0).row).toBe(8 + 1);
  });

  it('resolves static [SE] to row 0 for all 8 directions', () => {
    for (const dir of FACING_DIRS_8) {
      expect(resolveDirIndex(['SE'], dir)).toBe(0);
      expect(resolveAtlasFrame(MOCK_MANIFEST_V1_8DIR.atlases['prop.table'], 'still', dir, 0).row).toBe(0);
    }
  });
});

describe('Atlas v1 colStart, cols, MOCK_MANIFEST_V1_8DIR & legacy PLACEHOLDER_MANIFEST_V1', () => {
  it('validates waiter 14x8 packed layout, carry frames, anchors, and all 9 clothing layers', () => {
    const waiter = MOCK_MANIFEST_V1_8DIR.atlases.waiter;
    expect(hasEightDirAtlas(waiter)).toBe(true);
    expect(waiter.cols).toBe(14);
    expect(waiter.dirs).toEqual(FACING_DIRS_8);
    expect(waiter.cell).toEqual([128, 128]);
    expect(waiter.foot).toEqual([64, 108]);
    expect(waiter.density).toBe(2);
    expect(waiter.clips.idle).toEqual({ row: 0, colStart: 0, frames: 2, fps: 3, loop: true });
    expect(waiter.clips.walk).toEqual({ row: 0, colStart: 2, frames: 6, fps: 10, loop: true });
    expect(waiter.clips.carry).toEqual({ row: 0, colStart: 8, frames: 6, fps: 10, loop: true });

    // All 48 carry frames (8 dirs x 6 frames)
    for (let row = 0; row < FACING_DIRS_8.length; row++) {
      const dir = FACING_DIRS_8[row];
      for (let localFrame = 0; localFrame < 6; localFrame++) {
        const t = (localFrame + 0.1) / 10;
        const frame = resolveAtlasFrame(waiter, 'carry', dir, t);
        const expectedCol = 8 + localFrame;
        expect(frame.row).toBe(row);
        expect(frame.col).toBe(expectedCol);
        expect(frame.srcX).toBe(expectedCol * 128);
        expect(frame.srcY).toBe(row * 128);
        expect(frame.anchorIndex).toBe(row * 14 + expectedCol);
        expect(resolveAtlasAnchorPx(waiter, 'tray', frame)).not.toBeNull();

        for (const setId of CLOTHING_SETS) {
          for (const slot of CLOTHING_DRAW_ORDER) {
            const clothEntry = MOCK_MANIFEST_V1_8DIR.atlases[clothingAtlasKey('waiter', slot, setId)];
            const clothFrame = resolveAtlasFrame(clothEntry, 'carry', dir, t);
            expect(clothFrame).toEqual(frame);
          }
        }
      }
    }
  });

  it('validates chef 8x4 layout, cook frames, hand anchors, and all 9 clothing layers', () => {
    const chef = MOCK_MANIFEST_V1_8DIR.atlases.chef;
    expect(chef.dirs).toEqual(FACING_DIRS_4);
    expect(chef.cols).toBe(8);
    expect(chef.clips.idle).toEqual({ row: 0, colStart: 0, frames: 1, fps: 1, loop: true });
    expect(chef.clips.walk).toEqual({ row: 0, colStart: 1, frames: 4, fps: 8, loop: true });
    expect(chef.clips.cook).toEqual({ row: 0, colStart: 5, frames: 3, fps: 6, loop: true });

    for (const [dirIdx, dir] of FACING_DIRS_4.entries()) {
      for (let localFrame = 0; localFrame < 3; localFrame++) {
        const t = (localFrame + 0.1) / 6;
        const frame = resolveAtlasFrame(chef, 'cook', dir, t);
        expect(frame.row).toBe(dirIdx);
        expect(frame.col).toBe(5 + localFrame);
        expect(frame.anchorIndex).toBe(dirIdx * 8 + 5 + localFrame);
        expect(resolveAtlasAnchorPx(chef, 'hand', frame)).not.toBeNull();

        for (const setId of CLOTHING_SETS) {
          for (const slot of CLOTHING_DRAW_ORDER) {
            const clothEntry = MOCK_MANIFEST_V1_8DIR.atlases[clothingAtlasKey('chef', slot, setId)];
            const clothFrame = resolveAtlasFrame(clothEntry, 'cook', dir, t);
            expect(clothFrame).toEqual(frame);
          }
        }
      }
    }
  });

  it('validates customer, offerer, and pet entries in MOCK_MANIFEST_V1_8DIR', () => {
    for (const key of ['customer', 'customer_2'] as const) {
      const entry = MOCK_MANIFEST_V1_8DIR.atlases[key];
      expect(entry.dirs).toEqual(FACING_DIRS_4);
      expect(entry.cols).toBe(2);
      expect(entry.clips.sit).toBeDefined();
    }

    const offerer = MOCK_MANIFEST_V1_8DIR.atlases.offerer;
    expect(hasEightDirAtlas(offerer)).toBe(true);
    expect(offerer.cols).toBe(4);
    expect(offerer.clips.walk).toBeDefined();
    expect(offerer.clips.wave).toBeDefined();

    for (const petId of PET_IDS) {
      const pet = MOCK_MANIFEST_V1_8DIR.atlases[`pet.${petId}`];
      expect(hasEightDirAtlas(pet)).toBe(true);
      expect(pet.cols).toBe(4);
      expect(pet.clips.idle).toBeDefined();
      expect(pet.clips.follow).toBeDefined();
    }
  });

  it('infers sheet columns via explicit cols, omitted cols (with/without colStart), and imageWidthPx', () => {
    const withCols: AtlasEntry = {
      file: 'a.png',
      cell: [128, 128],
      foot: [64, 108],
      density: 2,
      dirs: FACING_DIRS_8,
      cols: 14,
      clips: { idle: { row: 0, frames: 2, fps: 3, loop: true } },
    };
    expect(inferSheetCols(withCols)).toBe(14);
    expect(inferSheetCols(withCols, 2048)).toBe(16); // imageWidthPx takes precedence

    const withoutColsWithStart: AtlasEntry = {
      file: 'b.png',
      cell: [128, 128],
      foot: [64, 108],
      density: 2,
      dirs: FACING_DIRS_8,
      clips: {
        idle: { row: 0, colStart: 0, frames: 2, fps: 3, loop: true },
        carry: { row: 0, colStart: 8, frames: 6, fps: 10, loop: true },
      },
    };
    expect(inferSheetCols(withoutColsWithStart)).toBe(14);

    const withoutColsNoStart: AtlasEntry = {
      file: 'c.png',
      cell: [128, 128],
      foot: [64, 108],
      density: 2,
      dirs: FACING_DIRS_4,
      clips: {
        idle: { row: 0, frames: 4, fps: 6, loop: true },
        walk: { row: 4, frames: 6, fps: 10, loop: true },
      },
    };
    expect(inferSheetCols(withoutColsNoStart)).toBe(6);
  });

  it('validates 4-dir & 8-dir manifests and rejects negative colStart or non-positive cols', () => {
    expect(isValidManifestV1(PLACEHOLDER_MANIFEST_V1)).toBe(true);
    expect(isValidManifestV1(MOCK_MANIFEST_V1_8DIR)).toBe(true);

    const negColStart = {
      version: 1,
      atlases: {
        waiter: {
          ...MOCK_MANIFEST_V1_8DIR.atlases.waiter,
          clips: {
            idle: { row: 0, colStart: -1, frames: 2, fps: 3, loop: true },
          },
        },
      },
    };
    expect(isValidManifestV1(negColStart)).toBe(false);

    for (const badCols of [0, -2, 3.5]) {
      const badManifest = {
        version: 1,
        atlases: {
          waiter: {
            ...MOCK_MANIFEST_V1_8DIR.atlases.waiter,
            cols: badCols,
          },
        },
      };
      expect(isValidManifestV1(badManifest)).toBe(false);
    }
  });

  it('preserves legacy 4-dir PLACEHOLDER_MANIFEST_V1 waiter carry row=8, 12x6 anchors, colStart=0', () => {
    const waiter = PLACEHOLDER_MANIFEST_V1.atlases.waiter;
    expect(hasEightDirAtlas(waiter)).toBe(false);
    const frame = resolveAtlasFrame(waiter, 'carry', 'NE', 0.35);
    expect(frame.row).toBe(8 + 1);
    expect(frame.col).toBe(Math.floor(0.35 * 10) % 6);
    expect(waiter.anchors?.tray?.length).toBe(12 * 6);
    expect(resolveAtlasAnchorPx(waiter, 'tray', frame)).not.toBeNull();
  });
});

describe('fallback drawing direction cues & fallback anchor offsets', () => {
  it('gives distinct non-mirrored 8-dir cues for FallbackHuman across all 8 directions', () => {
    const seen = new Set<string>();
    for (const dir of FACING_DIRS_8) {
      const cue = getFallbackHumanFacingCue(dir);
      const expectsBack = dir === 'N' || dir === 'NW' || dir === 'NE';
      expect(cue.showBack).toBe(expectsBack);

      if (dir === 'E' || dir === 'SE' || dir === 'NE') expect(cue.faceDx).toBeGreaterThan(0);
      if (dir === 'W' || dir === 'SW' || dir === 'NW') expect(cue.faceDx).toBeLessThan(0);
      if (dir === 'N' || dir === 'S') expect(cue.faceDx).toBe(0);

      seen.add(JSON.stringify(cue));
    }
    expect(seen.size).toBe(8);
  });

  it('gives distinct 8-dir cues for FallbackPet across all 8 directions', () => {
    const seen = new Set<string>();
    for (const dir of FACING_DIRS_8) {
      const cue = getFallbackPetFacingCue(dir);
      const expectsBack = dir === 'N' || dir === 'NW' || dir === 'NE';
      expect(cue.showBack).toBe(expectsBack);
      if (expectsBack) expect(cue.headDy).toBeLessThan(0);
      if (dir === 'E') expect(cue).toMatchObject({ headDx: 6, headDy: 0 });
      if (dir === 'W') expect(cue).toMatchObject({ headDx: -6, headDy: 0 });
      if (dir === 'S') {
        expect(cue.headDx).toBe(0);
        expect(cue.headDy).toBeGreaterThan(0);
        expect(cue.twoEyes).toBe(true);
      }
      seen.add(JSON.stringify(cue));
    }
    expect(seen.size).toBe(8);
  });

  it('positions fallbackTrayOffsetWorld and fallbackHandOffsetWorld by facing side', () => {
    for (const dir of FACING_DIRS_8) {
      const tray = fallbackTrayOffsetWorld(dir);
      const hand = fallbackHandOffsetWorld(dir);
      if (dir === 'E' || dir === 'SE' || dir === 'NE') {
        expect(tray.dx).toBeGreaterThan(0);
        expect(hand.dx).toBeGreaterThan(0);
      } else if (dir === 'W' || dir === 'SW' || dir === 'NW') {
        expect(tray.dx).toBeLessThan(0);
        expect(hand.dx).toBeLessThan(0);
      } else {
        expect(tray.dx).toBe(0);
        expect(hand.dx).toBe(0);
      }
    }
  });
});

interface RectBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function segmentIntersectsRect(a: PtV3, b: PtV3, rect: RectBounds): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (maxX < rect.left - 1e-6 || minX > rect.right + 1e-6) return false;
  if (maxY < rect.top - 1e-6 || minY > rect.bottom + 1e-6) return false;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const checks: readonly [number, number][] = [
    [-dx, a.x - rect.left],
    [dx, rect.right - a.x],
    [-dy, a.y - rect.top],
    [dy, rect.bottom - a.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

describe('customer variant selection, walk paths, and walk atlas resolution', () => {
  it('deterministically selects customer variant (customerSeed -> orderId hash -> seatId % 2) and maps walk atlas keys', () => {
    expect(selectCustomerVariant(0, 'ord_any', 1)).toBe('customer');
    expect(selectCustomerVariant(1, 'ord_any', 0)).toBe('customer_2');
    expect(selectCustomerVariant(42, 'ord_any', 3)).toBe('customer');
    expect(selectCustomerVariant(43, 'ord_any', 2)).toBe('customer_2');
    expect(selectCustomerVariant(-7.9, 'ord_any', 0)).toBe('customer_2');

    // Without customerSeed, falls back to stable orderId hash
    const seenFromOrderId = new Set<CustomerVariantId>();
    for (let i = 0; i < 30; i++) {
      const orderId = `ord_stable_${i}`;
      const picked = selectCustomerVariant(null, orderId, 0);
      expect(selectCustomerVariant(undefined, orderId, 7)).toBe(picked);
      expect(selectCustomerVariant(Number.NaN, orderId, 5)).toBe(picked);
      seenFromOrderId.add(picked);
    }
    expect(seenFromOrderId).toEqual(new Set(['customer', 'customer_2']));

    // Without customerSeed and orderId, falls back to seatId % 2
    for (const seat of SEATS_V3) {
      expect(selectCustomerVariant(null, null, seat.seatId)).toBe(
        seat.seatId % 2 === 1 ? 'customer_2' : 'customer',
      );
      expect(selectCustomerVariant(undefined, '', seat.seatId)).toBe(
        seat.seatId % 2 === 1 ? 'customer_2' : 'customer',
      );
    }

    expect(customerWalkAtlasKey('customer')).toBe('customer.walk');
    expect(customerWalkAtlasKey('customer_2')).toBe('customer_2.walk');
  });

  it('keeps customer variant invariant across the full order lifecycle in evaluateRoomScene', () => {
    const base = createSixOfSixScenario(200);
    const phases: readonly RoomOrderPhase[] = ['queued', 'cooking', 'ready', 'delivering', 'eating'];
    const expectedVariants = new Set<CustomerVariantId>();

    for (const seed of [10, 11]) {
      const orderId = `ord_lifecycle_${seed}`;
      const variantByPhase: CustomerVariantId[] = [];
      for (const phase of phases) {
        const snap: RoomViewSnapshot = {
          ...base,
          orders: [
            {
              orderId,
              seatId: 3,
              tableIndex: 1,
              recipeSlot: 2,
              recipeId: 'tr_2',
              phase,
              createdAtSec: 195,
              cookStartAtSec: phase === 'cooking' ? 198 : undefined,
              cookEndAtSec: phase === 'cooking' ? 202 : undefined,
              eatStartAtSec: phase === 'eating' ? 199 : undefined,
              eatEndAtSec: phase === 'eating' ? 205 : undefined,
              customerSeed: seed,
            },
          ],
        };
        const scene = evaluateRoomScene(snap, 200, MOCK_MANIFEST_V1_8DIR);
        const guest = scene.drawList.find((d) => d.kind === 'seatedGuest' && d.seatId === 3);
        expect(guest?.kind).toBe('seatedGuest');
        if (guest?.kind === 'seatedGuest') {
          variantByPhase.push(guest.variant);
        }
      }
      expect(new Set(variantByPhase).size).toBe(1);
      expectedVariants.add(variantByPhase[0]);
    }
    expect(expectedVariants).toEqual(new Set(['customer', 'customer_2']));
  });

  it('builds symmetric, obstacle-free walk-in and walk-out paths with valid 4-dir sampling for all 8 seats', () => {
    const tableRects: RectBounds[] = TABLES_V3.map((t) => ({
      left: t.x - t.width / 2,
      right: t.x + t.width / 2,
      top: t.y - t.height / 2,
      bottom: t.y + t.height / 2,
    }));
    const counterRect: RectBounds = {
      left: COUNTER_CENTER_X - COUNTER_WIDTH / 2,
      right: COUNTER_CENTER_X + COUNTER_WIDTH / 2,
      top: COUNTER_FRONT_Y - 42,
      bottom: COUNTER_FRONT_Y,
    };

    for (const seat of SEATS_V3) {
      const walkIn = buildCustomerWalkInPath(seat.seatId);
      const walkOut = buildCustomerWalkOutPath(seat.seatId);

      expect(walkIn.length).toBeGreaterThanOrEqual(2);
      expect(walkIn[0]).toEqual(CUSTOMER_DOOR_PT);
      expect(walkIn[walkIn.length - 1]).toEqual(seat.guestPt);
      expect(walkOut).toEqual(walkIn.slice().reverse());
      expect(walkOut[0]).toEqual(seat.guestPt);
      expect(walkOut[walkOut.length - 1]).toEqual(CUSTOMER_DOOR_PT);

      for (const path of [walkIn, walkOut]) {
        for (let i = 0; i < path.length - 1; i++) {
          const a = path[i];
          const b = path[i + 1];
          for (const tRect of tableRects) {
            expect(segmentIntersectsRect(a, b, tRect)).toBe(false);
          }
          expect(segmentIntersectsRect(a, b, counterRect)).toBe(false);
        }
      }

      for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
        const poseIn = samplePolyline(walkIn, t, 'NE', '4');
        const poseOut = samplePolyline(walkOut, 1 - t, 'SE', '4');
        expect(FACING_DIRS_4).toContain(poseIn.dir);
        expect(FACING_DIRS_4).toContain(poseOut.dir);
        expect(poseIn.x).toBeCloseTo(poseOut.x, 5);
        expect(poseIn.y).toBeCloseTo(poseOut.y, 5);
      }
    }
  });
});

describe('real manifest strict clip/dir resolution & layered clothing frames', () => {
  const realManifest = require('../../../assets/tur3/manifest.json') as AtlasManifestV1;

  it('resolves all live (actor, clip, dir) pairs in real manifest with zero clip/dir fallback', () => {
    const cases: readonly {
      key: string;
      clips: readonly string[];
      dirs: readonly FacingDir[];
    }[] = [
      { key: 'chef', clips: ['idle', 'cook'], dirs: ['SE', 'SW'] },
      { key: 'waiter', clips: ['idle', 'walk', 'carry'], dirs: FACING_DIRS_8 },
      { key: 'customer', clips: ['sit'], dirs: FACING_DIRS_4 },
      { key: 'customer_2', clips: ['sit'], dirs: FACING_DIRS_4 },
      { key: 'offerer', clips: ['walk', 'wave'], dirs: FACING_DIRS_8 },
      ...PET_IDS.map((petId) => ({
        key: `pet.${petId}`,
        clips: ['idle', 'follow'] as const,
        dirs: FACING_DIRS_8,
      })),
      ...CLOTHING_SETS.flatMap((setId) =>
        CLOTHING_DRAW_ORDER.map((slot) => ({
          key: clothingAtlasKey('waiter', slot, setId),
          clips: ['idle', 'walk', 'carry'] as const,
          dirs: FACING_DIRS_8,
        })),
      ),
      ...CLOTHING_SETS.flatMap((setId) =>
        CLOTHING_DRAW_ORDER.map((slot) => ({
          key: clothingAtlasKey('chef', slot, setId),
          clips: ['idle', 'cook'] as const,
          dirs: ['SE', 'SW'] as const,
        })),
      ),
    ];

    for (const tc of cases) {
      const entry = realManifest.atlases[tc.key];
      expect(entry).toBeDefined();
      for (const clip of tc.clips) {
        for (const dir of tc.dirs) {
          const strict = resolveAtlasFrameStrict(entry, clip, dir, 0.25);
          expect({
            key: tc.key,
            clip,
            dir,
            usedClipFallback: strict.usedClipFallback,
            usedDirFallback: strict.usedDirFallback,
          }).toEqual({
            key: tc.key,
            clip,
            dir,
            usedClipFallback: false,
            usedDirFallback: false,
          });
        }
      }
    }
  });

  it('validates customer.walk & customer_2.walk in MOCK_MANIFEST_V1_8DIR and graceful resolution on real manifest', () => {
    for (const variant of ['customer', 'customer_2'] as const) {
      const walkKey = customerWalkAtlasKey(variant);
      const mockWalk = MOCK_MANIFEST_V1_8DIR.atlases[walkKey];
      expect(mockWalk).toBeDefined();
      expect(mockWalk.cell).toEqual([80, 80]);
      expect(mockWalk.foot).toEqual([40, 68]);
      expect(mockWalk.density).toBe(1.25);
      expect(mockWalk.dirs).toEqual(FACING_DIRS_4);

      for (const dir of FACING_DIRS_4) {
        const strict = resolveAtlasFrameStrict(mockWalk, 'walk', dir, 0.2);
        expect(strict.usedClipFallback).toBe(false);
        expect(strict.usedDirFallback).toBe(false);
      }

      const resolvedMock = resolveCustomerAtlasEntry(MOCK_MANIFEST_V1_8DIR, variant, true);
      expect(resolvedMock).not.toBeNull();
      expect(resolvedMock?.atlasKey).toBe(walkKey);
      expect(resolvedMock?.clipName).toBe('walk');
      expect(resolvedMock?.usedWalkFallback).toBe(false);

      const resolvedReal = resolveCustomerAtlasEntry(realManifest, variant, true);
      expect(resolvedReal).not.toBeNull();
      if (realManifest.atlases[walkKey]) {
        expect(resolvedReal?.atlasKey).toBe(walkKey);
        expect(resolvedReal?.clipName).toBe('walk');
        expect(resolvedReal?.usedWalkFallback).toBe(false);
        for (const dir of FACING_DIRS_4) {
          const strictReal = resolveAtlasFrameStrict(resolvedReal!.entry, 'walk', dir, 0.2);
          expect(strictReal.usedClipFallback).toBe(false);
          expect(strictReal.usedDirFallback).toBe(false);
        }
      } else {
        expect(resolvedReal?.atlasKey).toBe(variant);
        expect(resolvedReal?.clipName).toBe('sit');
        expect(resolvedReal?.usedWalkFallback).toBe(true);
      }
    }
  });

  it('shares exact ResolvedAtlasFrame reference between body and CLOTHING_DRAW_ORDER layers on both manifests', () => {
    const manifests: readonly [string, AtlasManifestV1][] = [
      ['realManifest', realManifest],
      ['MOCK_MANIFEST_V1_8DIR', MOCK_MANIFEST_V1_8DIR],
    ];

    for (const [label, manifest] of manifests) {
      for (const setId of CLOTHING_SETS) {
        const equipped = { hat: setId, apron: setId, shoes: setId };

        for (const clip of ['idle', 'cook'] as const) {
          for (const dir of ['SE', 'SW'] as const) {
            const layers = resolveActorLayeredFrames(manifest, 'chef', clip, dir, 0.4, equipped);
            expect({ label, slots: layers.map((l) => l.slot) }).toEqual({
              label,
              slots: ['body', ...CLOTHING_DRAW_ORDER],
            });
            for (const layer of layers) {
              expect(layer.sharedWithBody).toBe(true);
              expect(layer.frame).toBe(layers[0].frame);
            }
          }
        }

        for (const clip of ['idle', 'walk', 'carry'] as const) {
          for (const dir of FACING_DIRS_8) {
            const layers = resolveActorLayeredFrames(manifest, 'waiter', clip, dir, 0.4, equipped);
            expect({ label, slots: layers.map((l) => l.slot) }).toEqual({
              label,
              slots: ['body', ...CLOTHING_DRAW_ORDER],
            });
            for (const layer of layers) {
              expect(layer.sharedWithBody).toBe(true);
              expect(layer.frame).toBe(layers[0].frame);
            }
          }
        }
      }
    }
  });
});

describe('scrollable viewport, inverse world/screen transform & stand anchor targets', () => {
  const SIZES: readonly [string, number, number][] = [
    ['SE short', 375, 320],
    ['17 Pro short', 402, 420],
    ['narrow short', 320, 280],
    ['standard tall', 390, 700],
    ['tablet tall', 768, 1024],
  ];

  it.each(SIZES)(
    'matches computeRoomContentMetrics, preserves worldToScreenV3 <-> screenToWorldV3, and keeps 6 stand targets >= 44x44 (%s)',
    (_label, w, h) => {
      const metrics = computeRoomContentMetrics(w, h);
      const vp0 = makeScrollableViewport(w, h, 0);

      expect(vp0.canScroll).toBe(metrics.canScroll);
      expect(vp0.maxScrollY).toBeCloseTo(metrics.maxScrollY, 6);
      expect(vp0.contentHeight).toBeCloseTo(metrics.contentHeight, 6);
      const expectedScale = metrics.canScroll ? w / WORLD_W_V3 : Math.min(w / WORLD_W_V3, h / WORLD_H_V3);
      expect(vp0.scale).toBeCloseTo(expectedScale, 6);

      const scrollSamples = metrics.canScroll
        ? [0, metrics.maxScrollY * 0.5, metrics.maxScrollY, -40, metrics.maxScrollY + 120]
        : [0, 50];

      for (const rawScroll of scrollSamples) {
        const vp = makeScrollableViewport(w, h, rawScroll);
        const expectedScroll = metrics.canScroll
          ? Math.min(metrics.maxScrollY, Math.max(0, rawScroll))
          : 0;
        expect(vp.scrollY).toBeCloseTo(expectedScroll, 6);

        const testWorldPts: readonly PtV3[] = [
          { x: 0, y: 0 },
          { x: WORLD_W_V3 / 2, y: WORLD_H_V3 / 2 },
          { x: WORLD_W_V3, y: WORLD_H_V3 },
          CUSTOMER_DOOR_PT,
        ];
        for (const pt of testWorldPts) {
          const scr = worldToScreenV3(vp, pt);
          const back = screenToWorldV3(vp, scr);
          expect(back.x).toBeCloseTo(pt.x, 6);
          expect(back.y).toBeCloseTo(pt.y, 6);
        }

        for (const slotIndex of RECIPE_SLOT_INDICES) {
          const anchor = getStandAnchorScreen(vp, slotIndex);
          expect(anchor.width).toBeGreaterThanOrEqual(MIN_TARGET_PT_V3 - 1e-6);
          expect(anchor.height).toBeGreaterThanOrEqual(MIN_TARGET_PT_V3 - 1e-6);
          expect(anchor.scrollY).toBeCloseTo(vp.scrollY, 6);
          expect(anchor.viewportWidth).toBe(w);
          expect(anchor.viewportHeight).toBe(h);
        }
      }
    },
  );
});
