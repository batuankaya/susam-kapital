/**
 * Lightweight UI-only feedback bus (zero store/engine mutation).
 * Bridges:
 *  - Station level-up floating "+N Sv." badges (RoomPanel/useBusinessActions -> RoomTouchLayer)
 *  - Quest diamond flight coordinates (QuestBanner -> DiamondFlightLayer -> HeaderBar)
 */
import type { BusinessId } from '../store/types';

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StationLevelUpEvent {
  id: BusinessId;
  levelsGained: number;
  unlocked: boolean;
}

export interface DiamondFlightEvent {
  from: ScreenRect;
  to: ScreenRect;
}

type LevelUpListener = (ev: StationLevelUpEvent) => void;
type DiamondFlightListener = (ev: DiamondFlightEvent) => void;

const levelUpListeners = new Set<LevelUpListener>();
const diamondFlightListeners = new Set<DiamondFlightListener>();

let diamondTargetRect: ScreenRect | null = null;

export function emitStationLevelUp(id: BusinessId, levelsGained: number, unlocked = false): void {
  if (levelsGained <= 0) return;
  const ev: StationLevelUpEvent = { id, levelsGained, unlocked };
  for (const fn of levelUpListeners) fn(ev);
}

export function subscribeStationLevelUp(fn: LevelUpListener): () => void {
  levelUpListeners.add(fn);
  return () => {
    levelUpListeners.delete(fn);
  };
}

export function setDiamondTargetRect(rect: ScreenRect | null): void {
  diamondTargetRect = rect;
}

export function getDiamondTargetRect(): ScreenRect | null {
  return diamondTargetRect;
}

export function emitDiamondFlight(from: ScreenRect): void {
  if (!diamondTargetRect) return;
  const ev: DiamondFlightEvent = { from, to: diamondTargetRect };
  for (const fn of diamondFlightListeners) fn(ev);
}

export function subscribeDiamondFlight(fn: DiamondFlightListener): () => void {
  diamondFlightListeners.add(fn);
  return () => {
    diamondFlightListeners.delete(fn);
  };
}
