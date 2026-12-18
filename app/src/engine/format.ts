import type { QuestType } from '../store/types';

const NUMBER_SUFFIXES = [
  '',
  'B',
  'M',
  'Mr',
  'T',
  'Kt',
  'Kn',
  'Sk',
  'Sp',
  'Ok',
  'Nn',
  'Ds',
] as const;

/**
 * Sonlu ve `abs >= 1_000` büyüklükleri sıfıra doğru keserek Türkçe kısa biçime çevirir.
 */
function formatCompactMagnitude(abs: number): string {
  const [mantissa, expPart] = abs.toExponential().split('e');
  const exp = Number(expPart);
  const digits = mantissa.replace('.', '');
  const tier = Math.floor(exp / 3);

  if (tier >= NUMBER_SUFFIXES.length) {
    const frac = digits[1] && digits[1] !== '0' ? `,${digits[1]}` : '';
    return `${digits[0]}${frac}e+${exp}`;
  }

  const intCount = (exp % 3) + 1;
  const padded = digits.length < intCount ? digits.padEnd(intCount, '0') : digits;
  const intPart = padded.slice(0, intCount);
  const decDigit = padded[intCount];
  const fracPart = decDigit && decDigit !== '0' ? `,${decDigit}` : '';
  return `${intPart}${fracPart}${NUMBER_SUFFIXES[tier]}`;
}

/**
 * Büyük sayıları kısa Türkçe eklerle biçimlendirir (örn. "12,4B", "3,5M").
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (abs < 1_000) {
    if (abs === 0) return '0';
    if (abs < 10 && !Number.isInteger(abs)) {
      return `${sign}${abs.toFixed(1).replace('.', ',')}`;
    }
    return `${sign}${Math.floor(abs).toString()}`;
  }

  return `${sign}${formatCompactMagnitude(abs)}`;
}

/**
 * Nakit miktarını okunabilir Türk Lirası kısaltmasıyla biçimlendirir (örn. "₺1,2M").
 */
export function formatCurrency(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '₺0';
  }
  if (amount < 0) {
    return `-₺${formatNumber(Math.abs(amount))}`;
  }
  return `₺${formatNumber(amount)}`;
}

/**
 * Saniye cinsinden süreyi kompakt okunabilir formata çevirir (örn. "1sa 24dk", "45sn").
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0sn';
  }
  const totalSec = Math.floor(seconds);
  if (totalSec < 60) {
    return `${totalSec}sn`;
  }

  const hours = Math.floor(totalSec / 3_600);
  const mins = Math.floor((totalSec % 3_600) / 60);
  const secs = totalSec % 60;

  if (hours > 0) {
    return mins > 0 ? `${hours}sa ${mins}dk` : `${hours}sa`;
  }
  return secs > 0 ? `${mins}dk ${secs}sn` : `${mins}dk`;
}

/**
 * Gelir çarpanını okunabilir biçimde döndürür (örn. "x2,5", "x12").
 */
export function formatMultiplier(multiplier: number): string {
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    return 'x1';
  }
  if (Number.isInteger(multiplier) || multiplier >= 100) {
    return `x${Math.round(multiplier)}`;
  }
  const rounded = Math.round(multiplier * 100) / 100;
  if (Number.isInteger(rounded)) {
    return `x${rounded}`;
  }
  const str =
    Math.round(rounded * 10) / 10 === rounded
      ? rounded.toFixed(1)
      : rounded.toFixed(2);
  return `x${str.replace('.', ',')}`;
}

/** Elmas bakiyesini kısa gösterirken harcanabilir miktarı yukarı yuvarlama. */
export function formatDiamonds(value: number, exact = true): string {
  const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (exact || count < 1_000) {
    const raw = String(count);
    if (raw.includes('e')) return formatCompactMagnitude(count);
    return raw.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  return formatCompactMagnitude(count);
}

export function formatCountdown(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours ? `${hours}sa ${minutes % 60}dk` : `${minutes}:${pad(total % 60)}`;
}

/**
 * Anahtarlar, teslimler, seviyeler, masa/ekip ve sayılan görevler için
 * asla B/M'ye kısaltmayan, sıfıra kesilen Türkçe binlik noktalı tam sayı.
 * Örnek: 0 -> "0", 999 -> "999", 1000 -> "1.000", 1250 -> "1.250", 3510 -> "3.510".
 * Negatif veya sonlu olmayan girdiler "0" döner.
 */
export function formatExactCount(value: number): string {
  const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  if (count === 0) {
    return '0';
  }
  const raw = String(count);
  if (raw.includes('e')) {
    return formatCompactMagnitude(count);
  }
  return raw.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Erişilebilirlik / tam bedel ekranları için tam gruplu TL biçimi.
 * Örnek: 1250 -> "₺1.250", 500000 -> "₺500.000", -40 -> "-₺40".
 */
export function formatExactCurrency(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '₺0';
  }
  const truncated = Math.trunc(amount);
  if (truncated === 0) {
    return '₺0';
  }
  if (truncated < 0) {
    return `-₺${formatExactCount(Math.abs(truncated))}`;
  }
  return `₺${formatExactCount(truncated)}`;
}

/**
 * Gelir/sn (R/sn) ve gelir farkı (+ΔR/sn) biçimlendiricisi.
 * - 0 <= abs < 1 için iki ondalık ("₺0,95/sn", "+₺0,14/sn", "+₺0,71/sn"),
 *   0 < abs < 0,01 için "<₺0,01/sn" (signed: "+<₺0,01/sn").
 * - abs >= 1 için `formatCurrency(abs) + "/sn"` ("₺1,7/sn", "+₺6,7B/sn").
 * - signed=true ve value > 0 iken öne "+" ekler.
 */
export function formatRate(amountPerSec: number, signed = false): string {
  if (!Number.isFinite(amountPerSec) || amountPerSec === 0) {
    return '₺0/sn';
  }
  const abs = Math.abs(amountPerSec);
  if (abs < 0.01) {
    const prefix = amountPerSec < 0 ? '-' : signed ? '+' : '';
    return `${prefix}<₺0,01/sn`;
  }
  const prefix = amountPerSec < 0 ? '-' : signed && amountPerSec > 0 ? '+' : '';
  if (abs < 1) {
    return `${prefix}₺${abs.toFixed(2).replace('.', ',')}/sn`;
  }
  return `${prefix}${formatCurrency(abs)}/sn`;
}

/** Para tabanlı görev türünü ayırır (`earn_cash` -> true, diğerleri -> false). */
export function isCurrencyQuestType(questType: QuestType): boolean {
  return questType === 'earn_cash';
}

/**
 * Görev değerini türüne göre biçimlendirir:
 * - `earn_cash`: kısa para, boşluksuz (`₺500B`, `₺6,7B`, `₺999,9B`).
 * - Diğer tüm sayılan görevler: gruplu tam sayı (`999`, `1.000`, `1.250`).
 */
export function formatQuestValue(questType: QuestType, value: number): string {
  if (isCurrencyQuestType(questType)) {
    const safe = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    return formatCurrency(safe);
  }
  return formatExactCount(value);
}

/** Görev ilerleme sayacı: `formatQuestValue(type, current) + " / " + formatQuestValue(type, target)`. */
export function formatQuestCounter(
  questType: QuestType,
  current: number,
  target: number,
): string {
  return `${formatQuestValue(questType, current)} / ${formatQuestValue(questType, target)}`;
}

/**
 * Elmas ödeme onayı için tam gruplu önce -> sonra farkı (ör. 3.510 -> 3.490).
 * Bakiye şeridi kısa (`formatDiamonds(balance, false)`), ödeme ve önce/sonra tam (`formatDiamonds(x, true)`).
 */
export interface DiamondPaymentDisplay {
  before: string; // ör. "3.510"
  after: string; // ör. "3.490"
  cost: string; // ör. "20"
  compactBefore: string; // ör. "3,5B"
  compactAfter: string; // ör. "3,4B"
  transition: string; // ör. "3.510 → 3.490"
}

export function formatDiamondPayment(
  balance: number,
  cost: number,
): DiamondPaymentDisplay {
  const safeBalance = Number.isFinite(balance)
    ? Math.max(0, Math.floor(balance))
    : 0;
  const safeCost = Number.isFinite(cost)
    ? Math.max(0, Math.floor(cost))
    : 0;
  const afterVal = Math.max(0, safeBalance - safeCost);
  const before = formatDiamonds(safeBalance, true);
  const after = formatDiamonds(afterVal, true);
  return {
    before,
    after,
    cost: formatDiamonds(safeCost, true),
    compactBefore: formatDiamonds(safeBalance, false),
    compactAfter: formatDiamonds(afterVal, false),
    transition: `${before} → ${after}`,
  };
}
