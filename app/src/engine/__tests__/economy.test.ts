import { RECIPE_LEVEL_COST_GROWTH } from '../../config/world';
import {
  canAffordAnyAction,
  getAveragePlateValue,
  getChefCost,
  getCityTourPriceMultiplier,
  getRecipeBulkCost,
  getRecipeBuyPreview,
  getRecipeEffectiveValue,
  getRecipeFormulaValue,
  getRecipeLevelCost,
  getRecipeUnlockCost,
  getRevenueEstimate,
  getTableCost,
  getTabBadges,
  getTimeWarpRewardCash,
  getWaiterCost,
  getEffectiveDurations,
  creditCashLedger,
} from '../economy';
import { createInitialGameState } from '../initialState';

const NOW = 1_700_000_000_000;

function setLevel(s: ReturnType<typeof createInitialGameState>, slot: number, level: number): void {
  s.recipes = s.recipes.map((r, i) => (i === slot ? { ...r, level } : r)) as unknown as typeof s.recipes;
}

describe('v3 economy', () => {
  test('city/tour price multiplier: 1.25^c, x2 in tour 2, rounded up once', () => {
    expect(getCityTourPriceMultiplier(0, 1)).toBe(1);
    expect(getCityTourPriceMultiplier(2, 1)).toBeCloseTo(1.5625, 10);
    expect(getCityTourPriceMultiplier(2, 2)).toBeCloseTo(3.125, 10);
    expect(getRecipeUnlockCost(1, 0, 1)).toBe(300);
    expect(getRecipeUnlockCost(5, 0, 1)).toBe(76_800);
    expect(getRecipeUnlockCost(1, 1, 1)).toBe(375);
    expect(getRecipeUnlockCost(1, 1, 2)).toBe(750);
    expect(getRecipeUnlockCost(0, 3, 2)).toBe(0);
    expect(getTableCost(1, 0, 1)).toBe(40);
    expect(getTableCost(3, 0, 1)).toBe(6000);
    expect(getChefCost(1, 0, 1)).toBe(180);
    expect(getChefCost(3, 0, 1)).toBe(18_000);
    expect(getWaiterCost(1, 0, 1)).toBe(100);
    expect(getWaiterCost(2, 0, 1)).toBe(1500);
    expect(getTableCost(4, 0, 1)).toBe(Infinity);
  });

  test('level cost 6B*G^(L-1) and cap at 25', () => {
    expect(getRecipeLevelCost(0, 1, 0, 1)).toBe(30);
    expect(getRecipeLevelCost(0, 2, 0, 1)).toBe(Math.ceil(30 * RECIPE_LEVEL_COST_GROWTH));
    expect(getRecipeLevelCost(0, 25, 0, 1)).toBe(Infinity);
    expect(getRecipeBulkCost(0, 20, 10, 0, 1)).toBe(getRecipeBulkCost(0, 20, 5, 0, 1));
  });

  test('plate value V = B*(1+0.15(L-1))*threshold (1/2/3)', () => {
    expect(getRecipeFormulaValue(0, 1)).toBe(5);
    expect(getRecipeFormulaValue(0, 9)).toBeCloseTo(5 * 2.2, 10);
    expect(getRecipeFormulaValue(0, 10)).toBeCloseTo(5 * 2.35 * 2, 10);
    expect(getRecipeFormulaValue(0, 25)).toBeCloseTo(5 * 4.6 * 3, 10);
  });

  test('unlock floor keeps the average from dropping; buy/x10/max never exceed level 25', () => {
    const s = createInitialGameState(NOW);
    setLevel(s, 0, 10);
    s.cash = 1_000_000;
    const p = getRecipeBuyPreview(s, 1, 'x1');
    expect(p.isUnlock).toBe(true);
    expect(p.prerequisiteMet).toBe(true);
    expect(p.nextV).toBeGreaterThanOrEqual(getAveragePlateValue(s.recipes));
    const locked = getRecipeBuyPreview(s, 2, 'x1');
    expect(locked.prerequisiteMet).toBe(false);
    expect(locked.canAfford).toBe(false);
    setLevel(s, 0, 23);
    expect(getRecipeBuyPreview(s, 0, 'x10').nextLevel).toBe(25);
    expect(getRecipeBuyPreview(s, 0, 'max').nextLevel).toBe(25);
    setLevel(s, 0, 25);
    expect(getRecipeBuyPreview(s, 0, 'max').isMaxed).toBe(true);
  });

  test('initial Q ~ 0.19 and R ~ 0.95, tour 2 slows work by 1.15', () => {
    const s = createInitialGameState(NOW);
    const e = getRevenueEstimate(s);
    expect(e.qPlatesPerSec).toBeCloseTo(0.19, 2);
    expect(e.permanentR).toBeCloseTo(0.95, 1);
    const d1 = getEffectiveDurations(1, { chefSpeedBonus: 0, waiterSpeedBonus: 0, turnoverSpeedBonus: 0 });
    const d2 = getEffectiveDurations(2, { chefSpeedBonus: 0, waiterSpeedBonus: 0, turnoverSpeedBonus: 0 });
    expect(d2.cookSec).toBeCloseTo(d1.cookSec * 1.15, 10);
    expect(d2.turnoverSec).toBe(d1.turnoverSec);
    expect(getRecipeEffectiveValue(s.recipes[0])).toBe(5);
  });

  test('time warp pays floor(R * seconds) and cash ledger keeps the remainder', () => {
    const s = createInitialGameState(NOW);
    const r = getRevenueEstimate(s).permanentR;
    expect(getTimeWarpRewardCash(s, 600)).toBe(Math.floor(r * 600));
    const c = creditCashLedger(10, 0.6, 0.7);
    expect(c.cash).toBe(11);
    expect(c.remainder).toBeCloseTo(0.3, 9);
  });

  test('canAffordAnyAction and tab badges', () => {
    const s = createInitialGameState(NOW);
    expect(canAffordAnyAction(s)).toBe(false);
    s.cash = 40;
    expect(canAffordAnyAction(s)).toBe(true);
    expect(getTabBadges(s).world).toBe(false);
    s.mastery.availablePoints = 2;
    s.collection.copperKeys = 1;
    const b = getTabBadges(s);
    expect(b.world).toBe(true);
    expect(b.worldCount).toBe(2);
    expect(b.collection).toBe(true);
    expect(b.collectionCount).toBe(1);
  });
});
