/**
 * Remote region & age compliance service for paid (diamond) crates (74, 75, 79).
 *
 * Aligned directly to Neon-1's canonical `RegionComplianceDecision` and
 * `PaidCrateBlockReason` types in `src/store/types.ts`.
 *
 * Binding rules (75 §Kasa kararı & 79 Kabul):
 *  - `paidCratesEnabled` defaults to `false` (strict fail-closed).
 *  - Enabled ONLY when `paidCratesEnabled === true`, `source === 'remote'`,
 *    store region is verified and not restricted (BE/NL), age eligibility is
 *    verified, and `nowMs < expiresAtMs`.
 *  - Unknown, offline, restricted, unverified age, or expired decisions MUST
 *    close paid crates immediately.
 *  - In-game city (`cityIndex`) NEVER determines storefront region.
 *  - Re-checked synchronously at confirmation time; if the flag closes during
 *    confirmation, ZERO diamonds are deducted.
 *  - Free key path ALWAYS stays open.
 *  - Privacy: NEVER collects, stores, or emits exact age or exact geolocation.
 */
import type {
  PaidCrateBlockReason,
  PaidCrateEligibility,
  RegionComplianceDecision,
} from '../store/types';
import { useGameStore } from '../store/useGameStore';

export type { PaidCrateBlockReason, PaidCrateEligibility, RegionComplianceDecision };

export interface RemotePolicyPayload {
  /** Remote kill-switch / feature flag for diamond-paid crates. */
  paidCratesEnabled: boolean;
  /** Storefront ISO-3166-1 alpha-2 country code (e.g. 'TR', 'US', 'BE', 'NL'). Never in-game city. */
  storeRegionCode: string | null;
  /** True only when storefront country was verified by the platform store. */
  storeRegionVerified: boolean;
  /** Coarse boolean age eligibility flag. NEVER exact age or birthdate. */
  ageVerified: boolean;
  /** Decision TTL in milliseconds from `fetchedAtMs` (if `expiresAtMs` omitted). */
  ttlMs?: number;
  /** Explicit expiration epoch ms. Takes precedence over `ttlMs`. */
  expiresAtMs?: number;
  /** Optional explicit fetch timestamp (defaults to `nowMs`). */
  fetchedAtMs?: number;
}

export interface RegionPolicySnapshot {
  decision: RegionComplianceDecision;
  eligibility: PaidCrateEligibility;
  /** Convenience boolean equal to `eligibility.allowed`. */
  paidCratesEnabled: boolean;
  /** Machine-readable block reason when `paidCratesEnabled` is false, else `null`. */
  blockReason: PaidCrateBlockReason | null;
}

export type RemotePolicyFetcher = () => Promise<RemotePolicyPayload>;

/**
 * Hard safety floor for jurisdictions prohibiting or restricting paid loot boxes
 * (Belgium, Netherlands). Legal & publishing teams confirm the final list pre-launch.
 */
export const RESTRICTED_PAID_CRATE_REGIONS: ReadonlySet<string> = new Set([
  'BE',
  'NL',
]);

export const DEFAULT_REGION_DECISION: RegionComplianceDecision = {
  paidCratesEnabled: false,
  storeRegionCode: null,
  storeRegionVerified: false,
  ageVerified: false,
  source: 'default_closed',
  fetchedAtMs: null,
  expiresAtMs: null,
};

const DEFAULT_DECISION_TTL_MS = 6 * 60 * 60 * 1_000; // 6 hours
const ISO2_REGION_RE = /^[A-Z]{2}$/;

function normalizeStoreRegion(region: string | null | undefined): string | null {
  if (typeof region !== 'string') return null;
  const trimmed = region.trim().toUpperCase();
  return ISO2_REGION_RE.test(trimmed) ? trimmed : null;
}

/** Pure fail-closed compliance evaluator matching Neon-1 API.md §5. */
export function evaluatePaidCrateCompliance(
  decision: RegionComplianceDecision,
  nowMs: number = Date.now(),
): PaidCrateEligibility {
  if (decision.paidCratesEnabled !== true) {
    return { allowed: false, reason: 'flag_disabled' };
  }
  if (decision.source !== 'remote') {
    return { allowed: false, reason: 'source_not_remote' };
  }
  if (
    decision.expiresAtMs === null ||
    !Number.isFinite(decision.expiresAtMs) ||
    nowMs >= decision.expiresAtMs
  ) {
    return { allowed: false, reason: 'decision_expired' };
  }
  if (!decision.storeRegionVerified || !decision.storeRegionCode) {
    return { allowed: false, reason: 'region_unverified' };
  }
  const normalized = normalizeStoreRegion(decision.storeRegionCode);
  if (!normalized) {
    return { allowed: false, reason: 'region_unverified' };
  }
  if (RESTRICTED_PAID_CRATE_REGIONS.has(normalized)) {
    return { allowed: false, reason: 'region_restricted' };
  }
  if (!decision.ageVerified) {
    return { allowed: false, reason: 'age_unverified' };
  }
  return { allowed: true };
}

type Listener = (snapshot: RegionPolicySnapshot) => void;

function syncDecisionToStore(decision: RegionComplianceDecision): void {
  const state = useGameStore.getState() as unknown as {
    setRegionDecision?: (d: RegionComplianceDecision) => void;
  };
  if (typeof state?.setRegionDecision === 'function') {
    state.setRegionDecision(decision);
  }
}

export class RegionPolicyService {
  private decision: RegionComplianceDecision = { ...DEFAULT_REGION_DECISION };
  private listeners = new Set<Listener>();
  private fetcher: RemotePolicyFetcher | null = null;
  private cachedSnapshot: RegionPolicySnapshot | null = null;

  /** Registers a remote policy provider; absent provider stays strictly closed. */
  setFetcher(fetcher: RemotePolicyFetcher | null): void {
    this.fetcher = fetcher;
  }

  /** Returns the raw `RegionComplianceDecision` to pass into store selectors/actions. */
  getDecision(): RegionComplianceDecision {
    return { ...this.decision };
  }

  /** Evaluates the current compliance decision strictly fail-closed at `nowMs`. */
  evaluate(nowMs: number = Date.now()): RegionPolicySnapshot {
    const decision = this.getDecision();
    const eligibility = evaluatePaidCrateCompliance(decision, nowMs);
    return {
      decision,
      eligibility,
      paidCratesEnabled: eligibility.allowed,
      blockReason: eligibility.allowed ? null : (eligibility.reason ?? 'flag_disabled'),
    };
  }

  /** Stable snapshot getter for `useSyncExternalStore`. */
  getSnapshot = (): RegionPolicySnapshot => {
    const fresh = this.evaluate(Date.now());
    const prev = this.cachedSnapshot;
    if (
      prev !== null &&
      prev.paidCratesEnabled === fresh.paidCratesEnabled &&
      prev.blockReason === fresh.blockReason &&
      prev.decision.paidCratesEnabled === fresh.decision.paidCratesEnabled &&
      prev.decision.storeRegionCode === fresh.decision.storeRegionCode &&
      prev.decision.storeRegionVerified === fresh.decision.storeRegionVerified &&
      prev.decision.ageVerified === fresh.decision.ageVerified &&
      prev.decision.source === fresh.decision.source &&
      prev.decision.fetchedAtMs === fresh.decision.fetchedAtMs &&
      prev.decision.expiresAtMs === fresh.decision.expiresAtMs
    ) {
      return prev;
    }
    this.cachedSnapshot = fresh;
    return fresh;
  };

  /** Live check for diamond-paid crate opens. */
  canOpenPaidCrate(nowMs: number = Date.now()): {
    allowed: boolean;
    reason: PaidCrateBlockReason | null;
    decision: RegionComplianceDecision;
  } {
    const snap = this.evaluate(nowMs);
    return {
      allowed: snap.paidCratesEnabled,
      reason: snap.blockReason,
      decision: snap.decision,
    };
  }

  /** Key-based crate opens ALWAYS remain open regardless of regional paid-crate rules. */
  canOpenKeyCrate(nowMs: number = Date.now()): {
    allowed: true;
    reason: null;
    decision: RegionComplianceDecision;
  } {
    return {
      allowed: true,
      reason: null,
      decision: this.evaluate(nowMs).decision,
    };
  }

  /** Applies a remote policy decision, pushes it to the store, and notifies UI subscribers. */
  applyRemoteDecision(
    payload: RemotePolicyPayload,
    nowMs: number = Date.now(),
  ): RegionPolicySnapshot {
    const fetchedAtMs =
      typeof payload.fetchedAtMs === 'number' && Number.isFinite(payload.fetchedAtMs)
        ? payload.fetchedAtMs
        : nowMs;
    const ttlMs =
      typeof payload.ttlMs === 'number' && Number.isFinite(payload.ttlMs) && payload.ttlMs > 0
        ? payload.ttlMs
        : DEFAULT_DECISION_TTL_MS;
    const expiresAtMs =
      typeof payload.expiresAtMs === 'number' && Number.isFinite(payload.expiresAtMs)
        ? payload.expiresAtMs
        : fetchedAtMs + ttlMs;

    const normalizedRegion = normalizeStoreRegion(payload.storeRegionCode);
    this.decision = {
      paidCratesEnabled: Boolean(payload.paidCratesEnabled),
      storeRegionCode: normalizedRegion,
      storeRegionVerified: Boolean(payload.storeRegionVerified && normalizedRegion !== null),
      ageVerified: Boolean(payload.ageVerified),
      source: 'remote',
      fetchedAtMs,
      expiresAtMs,
    };
    return this.commitAndEmit(nowMs);
  }

  /** Marks device offline -> switches source to `offline_fallback` and closes paid crates. */
  setOffline(nowMs: number = Date.now()): RegionPolicySnapshot {
    this.decision = {
      ...this.decision,
      paidCratesEnabled: false,
      source: 'offline_fallback',
    };
    return this.commitAndEmit(nowMs);
  }

  /** Immediately kills paid crates (e.g. remote kill-switch toggle mid-confirmation). */
  disablePaidCrates(nowMs: number = Date.now()): RegionPolicySnapshot {
    this.decision = {
      ...this.decision,
      paidCratesEnabled: false,
    };
    return this.commitAndEmit(nowMs);
  }

  /** Refreshes policy from remote provider; network/parse errors fail closed as offline. */
  async refresh(
    fetcherOverride?: RemotePolicyFetcher,
    nowMs: number = Date.now(),
  ): Promise<RegionPolicySnapshot> {
    const run = fetcherOverride ?? this.fetcher;
    if (!run) {
      return this.evaluate(nowMs);
    }
    try {
      const payload = await run();
      return this.applyRemoteDecision(payload, nowMs);
    } catch {
      return this.setOffline(nowMs);
    }
  }

  /** Resets back to default fail-closed state. */
  reset(): RegionPolicySnapshot {
    this.decision = { ...DEFAULT_REGION_DECISION };
    this.fetcher = null;
    return this.commitAndEmit(Date.now());
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private commitAndEmit(nowMs: number): RegionPolicySnapshot {
    const snap = this.evaluate(nowMs);
    this.cachedSnapshot = snap;
    syncDecisionToStore(snap.decision);
    for (const listener of this.listeners) {
      listener(snap);
    }
    return snap;
  }
}

export const regionPolicy = new RegionPolicyService();
