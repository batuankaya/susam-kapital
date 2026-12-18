import { QUESTS } from '../../config/quests';
import {
  formatCountdown,
  formatCurrency,
  formatDiamondPayment,
  formatDiamonds,
  formatExactCount,
  formatExactCurrency,
  formatQuestCounter,
  formatQuestValue,
  formatRate,
  isCurrencyQuestType,
} from '../format';

describe('formatCurrency', () => {
  it.each([
    [999, '₺999'],
    [1_000, '₺1B'],
    [6_760, '₺6,7B'],
    [25_000, '₺25B'],
    [203_000, '₺203B'],
    [500_000, '₺500B'],
    [999_500, '₺999,5B'],
    [999_999, '₺999,9B'],
    [999_999.99, '₺999,9B'],
    [1_000_000, '₺1M'],
    [-1_200_000, '-₺1,2M'],
    [-1_299_999, '-₺1,2M'],
    [1_000_000_000, '₺1Mr'],
    [166_000_000_000, '₺166Mr'],
    [1_000_000_000_000, '₺1T'],
  ] as const)('formats acceptance example %s as %s', (amount, expected) => {
    expect(formatCurrency(amount)).toBe(expected);
  });

  it.each([
    [1e3, '₺1B'],
    [1e6, '₺1M'],
    [1e9, '₺1Mr'],
    [1e12, '₺1T'],
    [1e15, '₺1Kt'],
    [1e18, '₺1Kn'],
    [1e21, '₺1Sk'],
    [1.05e22, '₺10,5Sk'],
    [1e24, '₺1Sp'],
    [1e27, '₺1Ok'],
    [1e30, '₺1Nn'],
    [1e33, '₺1Ds'],
    [9.999e35, '₺999,9Ds'],
  ] as const)('formats all Turkish thousand suffixes (%s -> %s)', (amount, expected) => {
    expect(formatCurrency(amount)).toBe(expected);
  });

  it.each([
    [0, '₺0'],
    [-0, '₺0'],
    [0.5, '₺0,5'],
    [2.5, '₺2,5'],
    [9.5, '₺9,5'],
    [10.9, '₺10'],
    [999.9, '₺999'],
    [-5, '-₺5'],
    [-2.5, '-₺2,5'],
  ] as const)('preserves small values below 1.000 (%s -> %s)', (amount, expected) => {
    expect(formatCurrency(amount)).toBe(expected);
  });

  it.each([
    [1_099, '₺1B'],
    [1_100, '₺1,1B'],
    [6_680, '₺6,6B'],
    [999_999_999, '₺999,9M'],
    [1_250_340, '₺1,2M'],
  ] as const)('truncates toward zero at thresholds (%s -> %s)', (amount, expected) => {
    expect(formatCurrency(amount)).toBe(expected);
  });

  it.each([
    [1e36, '₺1e+36'],
    [1.29e36, '₺1,2e+36'],
    [Number.MAX_VALUE, '₺1,7e+308'],
    [NaN, '₺0'],
    [Infinity, '₺0'],
    [-Infinity, '₺0'],
  ] as const)('handles overflow and non-finite inputs (%s -> %s)', (amount, expected) => {
    expect(formatCurrency(amount)).toBe(expected);
  });
});

describe('formatDiamonds', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [999.9, '999'],
    [1_000, '1B'],
    [3_510, '3,5B'],
    [3_510.9, '3,5B'],
    [99_999, '99,9B'],
    [100_000, '100B'],
    [999_999, '999,9B'],
    [1_000_000, '1M'],
    [1_250_340, '1,2M'],
    [-10, '0'],
    [NaN, '0'],
    [Infinity, '0'],
    [Number.MAX_VALUE, '1,7e+308'],
  ] as const)('formats compact diamond balance (%s -> %s)', (value, expected) => {
    expect(formatDiamonds(value, false)).toBe(expected);
  });

  it.each([
    [0, '0'],
    [999, '999'],
    [3_510, '3.510'],
    [1_250_340, '1.250.340'],
    [-10, '0'],
    [NaN, '0'],
    [Infinity, '0'],
    [Number.MAX_VALUE, '1,7e+308'],
  ] as const)('keeps full dotted format when exact (%s -> %s)', (value, expected) => {
    expect(formatDiamonds(value, true)).toBe(expected);
    expect(formatDiamonds(value)).toBe(expected);
  });
});

describe('formatCountdown', () => {
  it.each([
    [0, '0:00'],
    [59.5, '1:00'],
    [393, '6:33'],
    [600, '10:00'],
    [3600, '1sa 0dk'],
    [NaN, '0:00'],
    [-5, '0:00'],
  ] as const)('keeps short boost times legible (%s -> %s)', (seconds, expected) => {
    expect(formatCountdown(seconds)).toBe(expected);
  });
});

describe('formatExactCount & formatExactCurrency', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1_000, '1.000'],
    [1_250, '1.250'],
    [3_510, '3.510'],
    [3_490, '3.490'],
    [1_000_000, '1.000.000'],
    [1_250_340, '1.250.340'],
    [1_250.9, '1.250'],
    [-1, '0'],
    [-1_000, '0'],
    [NaN, '0'],
    [Infinity, '0'],
    [-Infinity, '0'],
  ] as const)('formats exact grouped counts without compacting (%s -> %s)', (value, expected) => {
    expect(formatExactCount(value)).toBe(expected);
  });

  it.each([
    [0, '₺0'],
    [-0, '₺0'],
    [-0.4, '₺0'],
    [999, '₺999'],
    [1_250, '₺1.250'],
    [500_000, '₺500.000'],
    [-40, '-₺40'],
    [-1_250.9, '-₺1.250'],
    [NaN, '₺0'],
    [Infinity, '₺0'],
  ] as const)('formats exact grouped currency (%s -> %s)', (amount, expected) => {
    expect(formatExactCurrency(amount)).toBe(expected);
  });
});

describe('formatRate', () => {
  it.each([
    [0, false, '₺0/sn'],
    [0, true, '₺0/sn'],
    [-0, true, '₺0/sn'],
    [NaN, true, '₺0/sn'],
    [Infinity, false, '₺0/sn'],
    [0.005, false, '<₺0,01/sn'],
    [0.005, true, '+<₺0,01/sn'],
    [-0.005, false, '-<₺0,01/sn'],
    [0.1428, false, '₺0,14/sn'],
    [0.1428, true, '+₺0,14/sn'],
    [0.7142, false, '₺0,71/sn'],
    [0.7142, true, '+₺0,71/sn'],
    [0.9523, false, '₺0,95/sn'],
    [1.6667, false, '₺1,7/sn'],
    [1.6667, true, '+₺1,7/sn'],
    [6_760, false, '₺6,7B/sn'],
    [6_760, true, '+₺6,7B/sn'],
    [-6_760, false, '-₺6,7B/sn'],
    [-6_760, true, '-₺6,7B/sn'],
  ] as const)('formats rate %s (signed=%s) -> %s', (rate, signed, expected) => {
    expect(formatRate(rate, signed)).toBe(expected);
  });
});

describe('quest value & counter formatting', () => {
  test('distinguishes currency quests from counted quests', () => {
    expect(isCurrencyQuestType('earn_cash')).toBe(true);
    expect(isCurrencyQuestType('total_deliveries')).toBe(false);
    expect(isCurrencyQuestType('recipe_level')).toBe(false);
    expect(isCurrencyQuestType('tables_owned')).toBe(false);
    expect(isCurrencyQuestType('team_count')).toBe(false);
    expect(isCurrencyQuestType('travel_count')).toBe(false);
  });

  test('formats earn_cash compactly without spaces and counted quests with exact dots', () => {
    expect(formatQuestValue('earn_cash', 500_000)).toBe('₺500B');
    expect(formatQuestValue('earn_cash', 6_760)).toBe('₺6,7B');
    expect(formatQuestValue('earn_cash', 999_999)).toBe('₺999,9B');
    expect(formatQuestCounter('earn_cash', 125_000, 500_000)).toBe('₺125B / ₺500B');

    expect(formatQuestValue('total_deliveries', 999)).toBe('999');
    expect(formatQuestValue('total_deliveries', 1_000)).toBe('1.000');
    expect(formatQuestValue('total_deliveries', 1_250)).toBe('1.250');
    expect(formatQuestCounter('total_deliveries', 1_250, 1_500)).toBe('1.250 / 1.500');
    expect(formatQuestCounter('recipe_level', 10, 25)).toBe('10 / 25');
    expect(formatQuestCounter('tables_owned', 2, 4)).toBe('2 / 4');
    expect(formatQuestCounter('team_count', 3, 5)).toBe('3 / 5');
  });

  test('q_earn_500k quest title uses ₺500B with no space', () => {
    const q = QUESTS.find((item) => item.id === 'q_earn_500k');
    expect(q).toBeDefined();
    expect(q?.title).toContain('₺500B');
    expect(q?.title.includes('₺500 B')).toBe(false);
  });
});

describe('formatDiamondPayment', () => {
  test('formats full before -> after transitions alongside compact balances', () => {
    expect(formatDiamondPayment(3_510, 20)).toEqual({
      before: '3.510',
      after: '3.490',
      cost: '20',
      compactBefore: '3,5B',
      compactAfter: '3,4B',
      transition: '3.510 → 3.490',
    });

    expect(formatDiamondPayment(3_510, 60)).toEqual({
      before: '3.510',
      after: '3.450',
      cost: '60',
      compactBefore: '3,5B',
      compactAfter: '3,4B',
      transition: '3.510 → 3.450',
    });

    expect(formatDiamondPayment(15, 20)).toEqual({
      before: '15',
      after: '0',
      cost: '20',
      compactBefore: '15',
      compactAfter: '0',
      transition: '15 → 0',
    });
  });
});
