import {
  AD_BOOST_ADD_SEC,
  AD_BOOST_MAX_SEC,
  BASE_OFFLINE_CAP_SEC,
  MAX_OFFLINE_CAP_SEC,
  MIN_OFFLINE_MODAL_SEC,
  OFFLINE_BASE_EFFICIENCY,
  OFFLINE_CAP_STEP_SEC,
} from '../config/shop';
import type { GameState, OfflineSummary } from '../store/types';
import { getAggregateBonuses, getRevenueEstimate } from './economy';

/** Breakdown of base offline cash and return-ad bonus cash for an offline interval. */
export interface OfflineCashBreakdown {
  /** Base cash earned (`floor(R * 0.20 * (1 + offlineBonus) * (2 * boostedSec + normalSec))`). */
  baseEarned: number;
  /**
   * Net extra cash granted if the player watches the return ad (or bypasses via Remove Ads).
   * Equals `floor(offlineRate * creditedSec)`, so total payout is 3× on boost-overlapping
   * seconds and 2× on remaining seconds.
   */
  adBonusCash: number;
}

/**
 * Effective offline earnings cap in seconds (73 §Ortak gelir):
 * `2h base + 2h first travel + up to 2 × 2h diamond upgrades = 8h max (28,800s)`.
 */
export function getEffectiveOfflineCapSec(
  state: Pick<GameState, 'diamondOfflineCapUpgrades' | 'firstTravelCapGranted'>,
): number {
  const diamondBonus =
    Math.max(0, state.diamondOfflineCapUpgrades) * OFFLINE_CAP_STEP_SEC;
  const firstTravelBonus = state.firstTravelCapGranted
    ? OFFLINE_CAP_STEP_SEC
    : 0;
  return Math.min(
    MAX_OFFLINE_CAP_SEC,
    BASE_OFFLINE_CAP_SEC + diamondBonus + firstTravelBonus,
  );
}

/**
 * Computes v3 offline cash breakdown using departure permanent `R`, 20% base efficiency,
 * Trade mastery offline bonus, and exact overlap with temporary 2× ad boost (73 §Ortak gelir).
 */
export function computeOfflineCashBreakdown(
  state: GameState,
  startMs: number,
  creditedSec: number,
): OfflineCashBreakdown {
  if (!Number.isFinite(creditedSec) || creditedSec <= 0) {
    return { baseEarned: 0, adBonusCash: 0 };
  }
  if (!state.service.serviceStarted) {
    return { baseEarned: 0, adBonusCash: 0 };
  }

  const bonuses = getAggregateBonuses(state);
  const permanentR = getRevenueEstimate(state, startMs).permanentR;
  if (permanentR <= 0) {
    return { baseEarned: 0, adBonusCash: 0 };
  }

  const offlineRate =
    permanentR * OFFLINE_BASE_EFFICIENCY * (1 + bonuses.offlineBonus);

  const endMs = startMs + creditedSec * 1_000;
  const boostedMs =
    state.adBoostEndsAt > startMs
      ? Math.max(0, Math.min(state.adBoostEndsAt, endMs) - startMs)
      : 0;
  const boostedSec = boostedMs / 1_000;
  const normalSec = Math.max(0, creditedSec - boostedSec);

  const baseEarned = Math.floor(offlineRate * (2 * boostedSec + normalSec));
  const adBonusCash = Math.floor(offlineRate * creditedSec);

  return {
    baseEarned: Number.isFinite(baseEarned) && baseEarned > 0 ? baseEarned : 0,
    adBonusCash:
      Number.isFinite(adBonusCash) && adBonusCash > 0 ? adBonusCash : 0,
  };
}

/** Convenience wrapper returning only base offline cash for an interval. */
export function computeOfflineCashForInterval(
  state: GameState,
  startMs: number,
  creditedSec: number,
): number {
  return computeOfflineCashBreakdown(state, startMs, creditedSec).baseEarned;
}

/**
 * Computes a new `OfflineSummary` for `[lastActiveAt, nowMs]`.
 * Returns `null` if `< 60s`, clock moved backwards, service not started, or earned <= 0.
 */
export function calculateOfflineEarnings(
  state: GameState,
  nowMs: number,
): OfflineSummary | null {
  if (!Number.isFinite(nowMs) || nowMs <= state.lastActiveAt) {
    return null;
  }

  const elapsedSec = (nowMs - state.lastActiveAt) / 1_000;
  if (elapsedSec < MIN_OFFLINE_MODAL_SEC) {
    return null;
  }

  const capSec = getEffectiveOfflineCapSec(state);
  const creditedSec = Math.min(elapsedSec, capSec);
  const wasCapped = elapsedSec >= capSec;

  const { baseEarned, adBonusCash } = computeOfflineCashBreakdown(
    state,
    state.lastActiveAt,
    creditedSec,
  );
  if (baseEarned <= 0) {
    return null;
  }

  return {
    claimId: `offline_${Math.floor(state.lastActiveAt)}_${Math.floor(nowMs)}`,
    elapsedSec,
    creditedSec,
    capSec,
    wasCapped,
    baseEarned,
    adBonusCash,
    calculatedAt: nowMs,
    adDoubledAvailable: true,
  };
}

/**
 * Accumulates an additional offline gap into an existing uncollected `pendingOffline`
 * while strictly respecting `creditedSec <= capSec` and keeping the original `claimId`.
 */
export function accumulateOfflineSummary(
  state: GameState,
  existing: OfflineSummary,
  nowMs: number,
): OfflineSummary {
  if (!Number.isFinite(nowMs) || nowMs <= state.lastActiveAt) {
    return existing;
  }

  const capSec = Math.max(existing.capSec, getEffectiveOfflineCapSec(state));
  const deltaElapsedSec = (nowMs - state.lastActiveAt) / 1_000;
  const remainingCapSec = Math.max(0, capSec - existing.creditedSec);
  const addedCreditedSec = Math.min(deltaElapsedSec, remainingCapSec);
  const added =
    addedCreditedSec > 0
      ? computeOfflineCashBreakdown(state, state.lastActiveAt, addedCreditedSec)
      : { baseEarned: 0, adBonusCash: 0 };

  const totalElapsedSec = existing.elapsedSec + deltaElapsedSec;
  const totalCreditedSec = Math.min(
    capSec,
    existing.creditedSec + addedCreditedSec,
  );

  return {
    ...existing,
    elapsedSec: totalElapsedSec,
    creditedSec: totalCreditedSec,
    capSec,
    wasCapped: existing.wasCapped || totalElapsedSec >= capSec,
    baseEarned: existing.baseEarned + added.baseEarned,
    adBonusCash: existing.adBonusCash + added.adBonusCash,
    calculatedAt: nowMs,
  };
}

/** Safe wall clock shared by HUD, estimates and payouts: never earlier than `lastActiveAt`. */
export function getSafeNowMs(
  state: Partial<Pick<GameState, 'lastActiveAt'>>,
  rawNowMs: number,
): number {
  const raw = Number.isFinite(rawNowMs) ? rawNowMs : 0;
  return Math.max(raw, state.lastActiveAt ?? 0);
}

type BoostClockState = Pick<GameState, 'adBoostEndsAt'> &
  Partial<Pick<GameState, 'lastActiveAt'>>;

/** Remaining seconds on temporary 2× ad income boost. */
export function getAdBoostRemainingSec(
  state: BoostClockState,
  rawNowMs: number,
): number {
  const nowMs = getSafeNowMs(state, rawNowMs);
  if (!Number.isFinite(nowMs) || state.adBoostEndsAt <= nowMs) {
    return 0;
  }
  return (state.adBoostEndsAt - nowMs) / 1_000;
}

/** Actual seconds that watching a 2× income boost ad would add under the 8h cap. */
export function getBoostAddableSec(
  state: BoostClockState,
  nowMs: number,
): number {
  const remainingSec = getAdBoostRemainingSec(state, nowMs);
  const headroomSec = Math.max(0, AD_BOOST_MAX_SEC - remainingSec);
  return Math.min(AD_BOOST_ADD_SEC, headroomSec);
}

/** Remaining seconds on the limited-time Starter Pack offer. */
export function getStarterPackRemainingSec(
  state: Pick<GameState, 'starterPack'>,
  nowMs: number,
): number {
  if (
    !state.starterPack.offered ||
    state.starterPack.purchased ||
    state.starterPack.expiresAt === null ||
    !Number.isFinite(nowMs)
  ) {
    return 0;
  }
  return Math.max(0, (state.starterPack.expiresAt - nowMs) / 1_000);
}

/** True if the Starter Pack is currently active and purchasable. */
export function isStarterPackActive(
  state: Pick<GameState, 'starterPack'>,
  nowMs: number,
): boolean {
  return getStarterPackRemainingSec(state, nowMs) > 0;
}
