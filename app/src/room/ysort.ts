/**
 * Deterministic Y-Sort Engine (79_astra_3d_karar.md §Sahne ve örtüşme #3 & #4).
 *
 * Rules:
 * 1. After background & ground shadows, sort ascending by `sortY` (foot Y for people/pets,
 *    base contact line Y for furniture). Head height NEVER affects `sortY`.
 * 2. Ties break by `layerOrder` ascending, then `stableId` ascending (deterministic).
 * 3. Seating group order guaranteed:
 *      backChair -> backGuest -> table -> tablePlate -> frontGuest -> frontChair
 *    with waiters interleaved cleanly according to table back/front contact lines.
 * 4. Counter occlusion guaranteed:
 *      chef -> counterFront -> cookingDish (chef hands/active plate) -> shelfPlate -> waiter
 */

export const LayerOrder = {
  BACK_EQUIPMENT: 10,
  CHEF: 20,
  COUNTER_FRONT: 30,
  COOKING_DISH: 35,
  SHELF_BASE: 40,
  SHELF_PLATE: 45,
  PLATE_FLIGHT: 46,
  BACK_CHAIR: 50,
  BACK_GUEST: 55,
  ACTOR: 60,
  TABLE: 70,
  TABLE_PLATE: 75,
  FRONT_GUEST: 80,
  FRONT_CHAIR: 85,
  OFFERER: 90,
} as const;

export type LayerOrderValue = (typeof LayerOrder)[keyof typeof LayerOrder];

export interface SortableDrawItem {
  /** Stable unique identifier for deterministic tie-breaking. */
  readonly stableId: string;
  /** Foot Y (actors/pets) or base contact line Y (furniture). Never head height. */
  readonly sortY: number;
  /** Explicit layer order tie-breaker at equal sortY. */
  readonly layerOrder: LayerOrderValue;
}

/** Deterministic comparator: sortY ASC -> layerOrder ASC -> stableId ASC. */
export function compareDrawItems(a: SortableDrawItem, b: SortableDrawItem): number {
  'worklet';
  if (a.sortY !== b.sortY) return a.sortY - b.sortY;
  if (a.layerOrder !== b.layerOrder) return a.layerOrder - b.layerOrder;
  if (a.stableId < b.stableId) return -1;
  if (a.stableId > b.stableId) return 1;
  return 0;
}

/** Return a new sorted array of draw items without mutating the input. */
export function sortDrawItems<T extends SortableDrawItem>(items: readonly T[]): T[] {
  'worklet';
  const copy = items.slice();
  copy.sort(compareDrawItems);
  return copy;
}

/**
 * Verification helper used in tests to confirm a table's seating group strictly obeys:
 * backChair -> backGuest -> table -> plate -> frontGuest -> frontChair.
 */
export function verifySeatingOrder(
  sortedIds: readonly string[],
  tableIndex: number,
): { ok: boolean; indices: Record<string, number> } {
  const keys = [
    `chair_back_${tableIndex}`,
    `guest_back_${tableIndex}`,
    `table_${tableIndex}`,
    `plate_back_${tableIndex}`,
    `plate_front_${tableIndex}`,
    `guest_front_${tableIndex}`,
    `chair_front_${tableIndex}`,
  ];
  const indices: Record<string, number> = {};
  for (const k of keys) {
    indices[k] = sortedIds.indexOf(k);
  }
  const backChair = indices[`chair_back_${tableIndex}`];
  const backGuest = indices[`guest_back_${tableIndex}`];
  const table = indices[`table_${tableIndex}`];
  const plateBack = indices[`plate_back_${tableIndex}`];
  const plateFront = indices[`plate_front_${tableIndex}`];
  const frontGuest = indices[`guest_front_${tableIndex}`];
  const frontChair = indices[`chair_front_${tableIndex}`];

  const orderedPairs: [number, number][] = [];
  if (backChair >= 0 && backGuest >= 0) orderedPairs.push([backChair, backGuest]);
  if (backGuest >= 0 && table >= 0) orderedPairs.push([backGuest, table]);
  if (backChair >= 0 && table >= 0) orderedPairs.push([backChair, table]);
  if (table >= 0 && plateBack >= 0) orderedPairs.push([table, plateBack]);
  if (table >= 0 && plateFront >= 0) orderedPairs.push([table, plateFront]);
  if (plateBack >= 0 && frontGuest >= 0) orderedPairs.push([plateBack, frontGuest]);
  if (plateFront >= 0 && frontGuest >= 0) orderedPairs.push([plateFront, frontGuest]);
  if (table >= 0 && frontGuest >= 0) orderedPairs.push([table, frontGuest]);
  if (frontGuest >= 0 && frontChair >= 0) orderedPairs.push([frontGuest, frontChair]);
  if (table >= 0 && frontChair >= 0) orderedPairs.push([table, frontChair]);

  const ok = orderedPairs.every(([a, b]) => a < b);
  return { ok, indices };
}
