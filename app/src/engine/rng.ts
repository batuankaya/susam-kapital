/**
 * Pure deterministic PRNG (Mulberry32) stored inside `GameState.rngState`.
 * Ensures perfect-plate rolls, crate draws, and 1,000-seed balance simulations
 * are 100% reproducible, serializable, and side-effect-free.
 */

export const DEFAULT_RNG_SEED = 0x51a9_c3f1;

/** Normalizes any numeric value into a valid non-zero uint32 PRNG state. */
export function normalizeRngSeed(seed: number): number {
  if (!Number.isFinite(seed)) {
    return DEFAULT_RNG_SEED;
  }
  const u = Math.floor(Math.abs(seed)) >>> 0;
  return u === 0 ? DEFAULT_RNG_SEED : u;
}

/**
 * Advances the PRNG state by one step and returns a uniform float in `[0, 1)`
 * along with the next uint32 state.
 */
export function nextRandom(state: number): { value: number; nextState: number } {
  const nextState = ((state >>> 0) + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  return {
    value,
    nextState: nextState === 0 ? DEFAULT_RNG_SEED : nextState,
  };
}
