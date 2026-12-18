import {
  STARTER_PACK_DURATION_SEC,
  STARTER_PACK_MIN_PLAY_SEC,
  STARTER_PACK_STALL_SEC,
} from '../config/shop';
import type { GameState } from '../store/types';
import { canAffordAnyAction, isTimeWarpUnlocked } from './economy';
import { recordReachedQuest } from './quests';
import { stepService, type StepOptions } from './service';

/** Maximum delta processed in a single active tick (5s). */
export const MAX_ACTIVE_TICK_MS = 5_000;

/** Backwards wall-clock tolerance (5s) before flagging a clock anomaly. */
export const CLOCK_BACKWARD_TOLERANCE_MS = 5_000;

/** Extreme forward jump threshold (30 days) flagged as suspicious clock anomaly. */
export const CLOCK_EXTREME_FORWARD_MS = 30 * 86_400 * 1_000;

/**
 * Checks whether the limited-time Starter Pack should trigger automatically:
 * - Never offered or purchased before
 * - No pending offline modal
 * - Time-warp / expansion milestone unlocked (`tablesOwned >= 2 || totalTravels >= 1`)
 * - Active play time >= 150s
 * - AND (>= 3 unlocked recipes OR stalled >= 45s with recent player interaction)
 */
export function shouldTriggerStarterPack(
  state: GameState,
  _nowMs: number,
): boolean {
  if (state.starterPack.offered || state.starterPack.purchased) {
    return false;
  }
  if (state.pendingOffline !== null) {
    return false;
  }
  if (!isTimeWarpUnlocked(state)) {
    return false;
  }
  if (state.totalPlayTimeSec < STARTER_PACK_MIN_PLAY_SEC) {
    return false;
  }

  let unlockedCount = 0;
  for (const r of state.recipes) {
    if (r.level > 0) unlockedCount += 1;
  }
  if (unlockedCount >= 3) {
    return true;
  }

  const hasRecentInteraction =
    state.lastInteractionAtSec !== null &&
    state.totalPlayTimeSec - state.lastInteractionAtSec <= STARTER_PACK_STALL_SEC;

  return state.stalledSec >= STARTER_PACK_STALL_SEC && hasRecentInteraction;
}

/**
 * Pure active simulation step (`dtMs` clamped to `MAX_ACTIVE_TICK_MS = 5000ms`):
 * - Checks wall-clock anomalies while keeping `lastActiveAt` monotonic.
 * - Advances event-driven service simulation (orders, chefs, waiters, deliveries, tips, Offer Man).
 * - Updates active play time, stall counter, reached quests, and Starter Pack trigger.
 */
export function stepGameState(
  state: GameState,
  dtMs: number,
  nowMs: number,
  options?: StepOptions,
): GameState {
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return state;
  }

  const clampedDtMs = Math.min(dtMs, MAX_ACTIVE_TICK_MS);
  const dtSec = clampedDtMs / 1_000;

  let nextClockAnomalyCount = state.clockAnomalyCount;
  const rawNow = Number.isFinite(nowMs)
    ? nowMs
    : state.lastActiveAt + clampedDtMs;

  if (rawNow < state.lastWallClockAt - CLOCK_BACKWARD_TOLERANCE_MS) {
    nextClockAnomalyCount += 1;
  } else if (rawNow - state.lastWallClockAt > CLOCK_EXTREME_FORWARD_MS) {
    nextClockAnomalyCount += 1;
  }

  const startWallMs = state.lastActiveAt;
  // Safe clock: never goes back. If the device clock fell behind `lastActiveAt`, the safe clock
  // keeps advancing by the active dt (does not freeze, does not extend boosts, never rewinds).
  const monotonicNow =
    rawNow >= state.lastActiveAt
      ? rawNow
      : state.lastActiveAt + clampedDtMs;

  // Step discrete service simulation
  const afterService = stepService(
    state,
    dtSec,
    startWallMs,
    monotonicNow,
    options,
  );

  const nextTotalPlayTimeSec = state.service.serviceStarted
    ? state.totalPlayTimeSec + dtSec
    : state.totalPlayTimeSec;

  const tentative: GameState = {
    ...afterService,
    totalPlayTimeSec: nextTotalPlayTimeSec,
    lastActiveAt: monotonicNow,
    lastWallClockAt: rawNow,
    clockAnomalyCount: nextClockAnomalyCount,
  };

  const affordable = canAffordAnyAction(tentative);
  const nextStalledSec =
    !state.service.serviceStarted || affordable
      ? 0
      : state.stalledSec + dtSec;
  const nextQuests = recordReachedQuest(tentative);

  const stateWithProgress: GameState = {
    ...tentative,
    stalledSec: nextStalledSec,
    quests: nextQuests,
  };

  if (shouldTriggerStarterPack(stateWithProgress, monotonicNow)) {
    return {
      ...stateWithProgress,
      starterPack: {
        offered: true,
        offeredAt: monotonicNow,
        expiresAt: monotonicNow + STARTER_PACK_DURATION_SEC * 1_000,
        purchased: false,
        modalVisible: true,
      },
    };
  }

  return stateWithProgress;
}
