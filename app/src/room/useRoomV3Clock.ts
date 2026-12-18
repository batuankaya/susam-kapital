/**
 * Motor-Anchored Visual Display Clock for Tur 3 Room (79_astra_3d_karar.md).
 *
 * - Authoritative time ALWAYS comes from the engine's `snapshotActiveSec`.
 * - Between engine snapshots, smoothly interpolates up to `MAX_INTERPOLATION_LEAD_SEC`
 *   (0.25s) while visible and active.
 * - On any frame skip (> 100ms), app foreground resume, or new motor snapshot,
 *   immediately snaps back to `snapshotActiveSec` (zero drift, zero animation payout).
 */

import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { clampDisplayActiveSec } from './roomEngine';

const FRAME_SKIP_MS = 100;
const REDUCED_MOTION_INTERVAL_MS = 250;

export function useRoomV3Clock(
  snapshotActiveSec: number,
  visible: boolean,
  reducedMotion = false,
): number {
  // Display time = engine base + bounded visual lead. Keyed by the base so a new engine snapshot
  // (or any reset) instantly discards the lead without a setState-in-effect.
  const [display, setDisplay] = useState({ base: snapshotActiveSec, sec: snapshotActiveSec });
  const anchorSecRef = useRef(snapshotActiveSec);
  const anchorPerfMsRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number | null>(null);
  const appActiveRef = useRef(AppState.currentState === 'active');
  const setDisplaySec = (sec: number): void => setDisplay({ base: anchorSecRef.current, sec });
  const displaySec = display.base === snapshotActiveSec ? display.sec : snapshotActiveSec;

  // Re-anchor immediately whenever motor time advances or resets (city move / load / tick)
  useEffect(() => {
    anchorSecRef.current = snapshotActiveSec;
    anchorPerfMsRef.current = null;
    lastFrameMsRef.current = null;
  }, [snapshotActiveSec]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appActiveRef.current = state === 'active';
      // Snap back to motor time on resume
      anchorPerfMsRef.current = null;
      lastFrameMsRef.current = null;
      setDisplaySec(anchorSecRef.current);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;
    let cancelled = false;
    let lastEmitMs = 0;

    const tick = (nowMs: number) => {
      if (cancelled) return;
      if (!appActiveRef.current) {
        anchorPerfMsRef.current = null;
        lastFrameMsRef.current = null;
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (anchorPerfMsRef.current === null || lastFrameMsRef.current === null) {
        anchorPerfMsRef.current = nowMs;
        lastFrameMsRef.current = nowMs;
      } else {
        const dtMs = nowMs - lastFrameMsRef.current;
        lastFrameMsRef.current = nowMs;
        // Frame skip guard: snap right back to authoritative motor timestamp
        if (dtMs > FRAME_SKIP_MS || dtMs < 0) {
          anchorPerfMsRef.current = nowMs;
          setDisplaySec(anchorSecRef.current);
          rafId = requestAnimationFrame(tick);
          return;
        }
      }

      const elapsedSec = (nowMs - anchorPerfMsRef.current) / 1000;
      const nextSec = clampDisplayActiveSec(anchorSecRef.current, elapsedSec);

      if (nowMs - lastEmitMs >= (reducedMotion ? REDUCED_MOTION_INTERVAL_MS : 1000 / 30 - 0.5)) {
        lastEmitMs = nowMs;
        setDisplay((prev) =>
          prev.base === anchorSecRef.current && Math.abs(prev.sec - nextSec) < 0.008
            ? prev
            : { base: anchorSecRef.current, sec: nextSec },
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [visible, reducedMotion]);

  return displaySec;
}
