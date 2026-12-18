/**
 * Decoded sprite & atlas image memory budget tracker (79_astra_3d_karar.md).
 *
 * Rules from Astra 79:
 *  - Max PNG dimensions: 2048 x 2048 px
 *  - Memory accounting: width * height * 4 bytes (RGBA8888)
 *  - Total decoded ceiling: 64 MiB
 *    - crew_gear:          36 MiB
 *    - customer_offer_pet: 10 MiB
 *    - room_props:         12 MiB
 *    - ui:                  6 MiB
 */

import type { AtlasEntry, MemoryCategory } from '../room/atlasContract';

export type ImageBudgetCategory =
  | 'crew_gear'
  | 'customer_offer_pet'
  | 'room_props'
  | 'ui';

export type MemoryReportScope = 'room_partial_rgba_estimate' | 'tracked_rgba_estimate';

export const MAX_PNG_DIMENSION_PX = 2048;
export const BYTES_PER_MIB = 1024 * 1024;
export const TOTAL_IMAGE_BUDGET_MIB = 64;
export const TOTAL_IMAGE_BUDGET_BYTES = TOTAL_IMAGE_BUDGET_MIB * BYTES_PER_MIB;

export const CATEGORY_BUDGET_MIB: Readonly<Record<ImageBudgetCategory, number>> = {
  crew_gear: 36,
  customer_offer_pet: 10,
  room_props: 12,
  ui: 6,
};

export interface TrackedImageResource {
  key: string;
  category: ImageBudgetCategory;
  width: number;
  height: number;
  bytes: number;
}

export interface MemoryBudgetSnapshot {
  scope: MemoryReportScope;
  isPartialRoomEstimate: boolean;
  isDevicePeakMeasurement: false;
  includesUiTextures: boolean;
  totalBytes: number;
  totalMiB: number;
  peakBytes: number;
  peakMiB: number;
  budgetBytes: number;
  budgetMiB: number;
  withinTotalBudget: boolean;
  withinCategoryBudgets: boolean;
  withinAllBudgets: boolean;
  byCategoryBytes: Record<ImageBudgetCategory, number>;
  byCategoryMiB: Record<ImageBudgetCategory, number>;
  categoryBudgetsMiB: Readonly<Record<ImageBudgetCategory, number>>;
  overBudgetCategories: ImageBudgetCategory[];
  oversizedKeys: string[];
  activeKeys: string[];
  activeCount: number;
}

/** Classifies an atlas key into its memory budget category matching `araclar/render3d/verify.mjs` 1:1. */
export function classifyAtlasMemoryCategory(atlasKey: string): ImageBudgetCategory {
  if (/^(waiter|chef)(\.|$)/.test(atlasKey)) {
    return 'crew_gear';
  }
  if (/^(customer|customer_2|offerer|pet\.)/.test(atlasKey)) {
    return 'customer_offer_pet';
  }
  if (/^(room\.|prop\.|equip\.|dish\.|icon\.)/.test(atlasKey)) {
    return 'room_props';
  }
  if (/^(crate\.|key\.|item_)/.test(atlasKey)) {
    return 'ui';
  }
  return 'room_props';
}

export function toAtlasMemoryCategory(cat: ImageBudgetCategory): MemoryCategory {
  switch (cat) {
    case 'crew_gear':
      return 'staffAndGear';
    case 'customer_offer_pet':
      return 'guestsOffererPet';
    case 'room_props':
      return 'roomAndProps';
    case 'ui':
      return 'ui';
  }
}

export function fromAtlasMemoryCategory(cat: MemoryCategory): ImageBudgetCategory {
  switch (cat) {
    case 'staffAndGear':
      return 'crew_gear';
    case 'guestsOffererPet':
      return 'customer_offer_pet';
    case 'roomAndProps':
      return 'room_props';
    case 'ui':
      return 'ui';
  }
}

/** Computes decoded RGBA8888 memory footprint in bytes (`width * height * 4`). */
export function computeImageMemoryBytes(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 0;
  }
  return Math.floor(width) * Math.floor(height) * 4;
}

export function bytesToMiB(bytes: number): number {
  return Math.round((bytes / BYTES_PER_MIB) * 100) / 100;
}

function buildMemoryBudgetSnapshot(
  resources: Iterable<TrackedImageResource>,
  scope: MemoryReportScope,
  peakBytesOverride?: number,
): MemoryBudgetSnapshot {
  const byCategoryBytes: Record<ImageBudgetCategory, number> = {
    crew_gear: 0,
    customer_offer_pet: 0,
    room_props: 0,
    ui: 0,
  };
  const oversizedKeys: string[] = [];
  const activeKeys: string[] = [];

  for (const res of resources) {
    byCategoryBytes[res.category] += res.bytes;
    activeKeys.push(res.key);
    if (res.width > MAX_PNG_DIMENSION_PX || res.height > MAX_PNG_DIMENSION_PX) {
      oversizedKeys.push(res.key);
    }
  }

  const totalBytes =
    byCategoryBytes.crew_gear +
    byCategoryBytes.customer_offer_pet +
    byCategoryBytes.room_props +
    byCategoryBytes.ui;
  const peakBytes =
    peakBytesOverride !== undefined ? Math.max(peakBytesOverride, totalBytes) : totalBytes;

  const byCategoryMiB: Record<ImageBudgetCategory, number> = {
    crew_gear: bytesToMiB(byCategoryBytes.crew_gear),
    customer_offer_pet: bytesToMiB(byCategoryBytes.customer_offer_pet),
    room_props: bytesToMiB(byCategoryBytes.room_props),
    ui: bytesToMiB(byCategoryBytes.ui),
  };

  const overBudgetCategories = (
    Object.keys(CATEGORY_BUDGET_MIB) as ImageBudgetCategory[]
  ).filter((cat) => byCategoryBytes[cat] > CATEGORY_BUDGET_MIB[cat] * BYTES_PER_MIB);

  const withinTotalBudget = totalBytes <= TOTAL_IMAGE_BUDGET_BYTES && oversizedKeys.length === 0;
  const withinCategoryBudgets = overBudgetCategories.length === 0;

  return {
    scope,
    isPartialRoomEstimate: scope === 'room_partial_rgba_estimate',
    isDevicePeakMeasurement: false,
    includesUiTextures: byCategoryBytes.ui > 0,
    totalBytes,
    totalMiB: bytesToMiB(totalBytes),
    peakBytes,
    peakMiB: bytesToMiB(peakBytes),
    budgetBytes: TOTAL_IMAGE_BUDGET_BYTES,
    budgetMiB: TOTAL_IMAGE_BUDGET_MIB,
    withinTotalBudget,
    withinCategoryBudgets,
    withinAllBudgets: withinTotalBudget && withinCategoryBudgets,
    byCategoryBytes,
    byCategoryMiB,
    categoryBudgetsMiB: CATEGORY_BUDGET_MIB,
    overBudgetCategories,
    oversizedKeys,
    activeKeys,
    activeCount: activeKeys.length,
  };
}

/** Pure RGBA8888 budget evaluator for a point-in-time set of decoded textures. */
export function evaluateDecodedTextureBudget(
  resources: readonly Omit<TrackedImageResource, 'bytes'>[],
  scope: MemoryReportScope = 'room_partial_rgba_estimate',
): MemoryBudgetSnapshot {
  const entries: TrackedImageResource[] = resources.map((res) => ({
    key: res.key,
    category: res.category,
    width: res.width,
    height: res.height,
    bytes: computeImageMemoryBytes(res.width, res.height),
  }));
  return buildMemoryBudgetSnapshot(entries, scope);
}

export class ImageMemoryBudgetTracker {
  private resources = new Map<string, TrackedImageResource>();
  private peakBytes = 0;

  constructor(private readonly scope: MemoryReportScope = 'tracked_rgba_estimate') {}

  register(key: string, category: ImageBudgetCategory, width: number, height: number): TrackedImageResource {
    const entry: TrackedImageResource = {
      key,
      category,
      width,
      height,
      bytes: computeImageMemoryBytes(width, height),
    };
    this.resources.set(key, entry);
    const total = this.currentTotalBytes();
    if (total > this.peakBytes) {
      this.peakBytes = total;
    }
    return entry;
  }

  release(key: string): void {
    this.resources.delete(key);
  }

  clear(): void {
    this.resources.clear();
    this.peakBytes = 0;
  }

  private currentTotalBytes(): number {
    let sum = 0;
    for (const res of this.resources.values()) {
      sum += res.bytes;
    }
    return sum;
  }

  getSnapshot(): MemoryBudgetSnapshot {
    const snapshot = buildMemoryBudgetSnapshot(
      this.resources.values(),
      this.scope,
      this.peakBytes,
    );
    this.peakBytes = snapshot.peakBytes;
    return snapshot;
  }
}

export function createImageMemoryBudgetTracker(
  scope: MemoryReportScope = 'tracked_rgba_estimate',
): ImageMemoryBudgetTracker {
  return new ImageMemoryBudgetTracker(scope);
}

export const imageMemoryBudget = createImageMemoryBudgetTracker('tracked_rgba_estimate');

// ---------------------------------------------------------------------------
// Pre-decode estimation, shared constants and reservation ledger (Sonnet-5, tur 100)
// ---------------------------------------------------------------------------

/** One extra waiter clothing layer (14x8 cells of 128 px) and one extra chef layer. */
export const EXTRA_WAITER_LAYER_BYTES = 7 * BYTES_PER_MIB;
export const EXTRA_CHEF_LAYER_BYTES = 1.5 * BYTES_PER_MIB;
/** Two walking sheets: 2 x (4 dirs x 4 frames x 80 x 80 x 4 bytes). */
export const GUEST_WALK_SHEETS_BYTES = 2 * 4 * 4 * 80 * 80 * 4;
/** customer 0.5 + customer_2 0.5 + offerer 4 + one pet 4 + walk sheets 0.78125 MiB. */
export const GUEST_TARGET_BYTES = (0.5 + 0.5 + 4 + 4) * BYTES_PER_MIB + GUEST_WALK_SHEETS_BYTES;

/** Decoded RGBA size from manifest cell x columns x (clip rows + directions); matches real PNG headers. */
export function estimateAtlasEntryBytes(entry: AtlasEntry): number {
  let cols = entry.cols !== undefined && entry.cols > 0 ? Math.floor(entry.cols) : 0;
  let maxRow = 0;
  for (const clip of Object.values(entry.clips)) {
    const start = clip.colStart !== undefined && clip.colStart > 0 ? Math.floor(clip.colStart) : 0;
    if (cols === 0 || (entry.cols === undefined && start + clip.frames > cols)) {
      cols = Math.max(cols, start + clip.frames);
    }
    if (clip.row > maxRow) maxRow = clip.row;
  }
  const rows = maxRow + Math.max(1, entry.dirs.length);
  return computeImageMemoryBytes(entry.cell[0] * Math.max(1, cols), entry.cell[1] * rows);
}

export type BudgetDenyReason = 'category' | 'total' | 'oversize';

export interface LedgerLimits {
  totalBytes: number;
  categoryBytes: Readonly<Record<ImageBudgetCategory, number>>;
}

export const DEFAULT_LEDGER_LIMITS: LedgerLimits = {
  totalBytes: TOTAL_IMAGE_BUDGET_BYTES,
  categoryBytes: {
    crew_gear: CATEGORY_BUDGET_MIB.crew_gear * BYTES_PER_MIB,
    customer_offer_pet: CATEGORY_BUDGET_MIB.customer_offer_pet * BYTES_PER_MIB,
    room_props: CATEGORY_BUDGET_MIB.room_props * BYTES_PER_MIB,
    ui: CATEGORY_BUDGET_MIB.ui * BYTES_PER_MIB,
  },
};

interface LedgerEntry {
  category: ImageBudgetCategory;
  bytes: number;
  committed: boolean;
}

/** Keyed reservation ledger: reserve before decode, commit actual bytes, release at end of use. */
export class ImageBudgetLedger {
  private entries = new Map<string, LedgerEntry>();
  private peak = 0;

  constructor(private readonly limits: LedgerLimits = DEFAULT_LEDGER_LIMITS) {}

  private sum(category?: ImageBudgetCategory, committedOnly?: boolean, skip?: string): number {
    let n = 0;
    for (const [k, e] of this.entries) {
      if (k === skip) continue;
      if (category && e.category !== category) continue;
      if (committedOnly !== undefined && e.committed !== committedOnly) continue;
      n += e.bytes;
    }
    return n;
  }

  canFit(category: ImageBudgetCategory, bytes: number, replaceKey?: string): BudgetDenyReason | null {
    if (bytes > MAX_PNG_DIMENSION_PX * MAX_PNG_DIMENSION_PX * 4) return 'oversize';
    if (this.sum(category, undefined, replaceKey) + bytes > this.limits.categoryBytes[category]) {
      return 'category';
    }
    if (this.sum(undefined, undefined, replaceKey) + bytes > this.limits.totalBytes) return 'total';
    return null;
  }

  /** True when the request exceeds the limits even with an empty ledger (waiting can never help). */
  neverFits(category: ImageBudgetCategory, bytes: number): boolean {
    return (
      bytes > MAX_PNG_DIMENSION_PX * MAX_PNG_DIMENSION_PX * 4 ||
      bytes > this.limits.categoryBytes[category] ||
      bytes > this.limits.totalBytes
    );
  }

  reserve(key: string, category: ImageBudgetCategory, bytes: number): BudgetDenyReason | null {
    const deny = this.canFit(category, bytes, key);
    if (deny) return deny;
    this.entries.set(key, { category, bytes, committed: false });
    this.bumpPeak();
    return null;
  }

  /** Replace a reservation (or nothing) by a committed decoded size. */
  commit(
    key: string,
    category: ImageBudgetCategory,
    bytes: number,
    reservedKey?: string,
  ): BudgetDenyReason | null {
    if (reservedKey) this.entries.delete(reservedKey);
    const deny = this.canFit(category, bytes, key);
    if (deny) return deny;
    this.entries.set(key, { category, bytes, committed: true });
    this.bumpPeak();
    return null;
  }

  release(key: string): void {
    this.entries.delete(key);
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  private bumpPeak(): void {
    const t = this.sum();
    if (t > this.peak) this.peak = t;
  }

  snapshot(): {
    totalBytes: number;
    committedBytes: number;
    reservedBytes: number;
    peakBytes: number;
    byCategory: Record<ImageBudgetCategory, number>;
  } {
    const byCategory: Record<ImageBudgetCategory, number> = {
      crew_gear: this.sum('crew_gear'),
      customer_offer_pet: this.sum('customer_offer_pet'),
      room_props: this.sum('room_props'),
      ui: this.sum('ui'),
    };
    return {
      totalBytes: this.sum(),
      committedBytes: this.sum(undefined, true),
      reservedBytes: this.sum(undefined, false),
      peakBytes: this.peak,
      byCategory,
    };
  }
}
