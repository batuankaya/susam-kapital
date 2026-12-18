/**
 * Runtime-safe bridge between Neon-4 services and Neon-1's v3 `useGameStore`.
 *
 * Uses the exact canonical v3 types from `src/store/types.ts` (API.md v3).
 * While Neon-1 finishes updating `src/store/useGameStore.ts` in parallel, this
 * bridge binds directly to live store methods when present and allows injecting
 * a full v3 test store in integration tests.
 */
import type {
  ContentWaveConfig,
  CrateOpenResult,
  CratePaymentMethod,
  CrateType,
  DiamondItemId,
  DiamondSpendResult,
  MasteryNodeId,
  MasteryResetResult,
  MasteryUpgradeResult,
  OfferActionResult,
  PendingAnalyticsEvent,
  RegionComplianceDecision,
  TravelResult,
} from '../store/types';
import { useGameStore } from '../store/useGameStore';

export const CRATE_DIAMOND_COST: Readonly<Record<CrateType, number>> = {
  copper: 20,
  cini: 60,
};

export interface V3StoreBridge {
  openCrate?(
    crateType: CrateType,
    payment: CratePaymentMethod,
    options?: {
      transactionId?: string;
      nowMs?: number;
      regionDecision?: RegionComplianceDecision;
    },
  ): CrateOpenResult;
  recordCrateRatesViewed?(crateType: CrateType): void;
  beginOfferAd?(offerId: string): OfferActionResult;
  cancelOfferAd?(offerId: string): OfferActionResult;
  dismissOffer?(offerId: string): OfferActionResult;
  claimOffer?(offerId: string): OfferActionResult;
  upgradeMastery?(nodeId: MasteryNodeId): MasteryUpgradeResult;
  resetMastery?(): MasteryResetResult;
  travelToNextCity?(
    nowMs?: number,
    contentConfig?: ContentWaveConfig,
  ): TravelResult;
  startSecondTour?(
    nowMs?: number,
    contentConfig?: ContentWaveConfig,
  ): TravelResult;
  diamondSpend?(itemId: DiamondItemId, nowMs?: number): DiamondSpendResult;
  setRegionDecision?(decision: RegionComplianceDecision): void;
  setOfferAdReady?(ready: boolean): void;
  startNewSession?(): void;
  hasPendingOffline(): boolean;
  getPendingAnalytics(): PendingAnalyticsEvent[];
}

let testBridgeOverride: V3StoreBridge | null = null;

/** Injects a v3 store bridge in unit & integration tests. Pass `null` to clear. */
export function setV3StoreBridgeForTests(bridge: V3StoreBridge | null): void {
  testBridgeOverride = bridge;
}

/** Resolves the active v3 store bridge (test override or live `useGameStore`). */
export function resolveV3StoreBridge(): V3StoreBridge {
  if (testBridgeOverride !== null) {
    return testBridgeOverride;
  }

  const raw = useGameStore.getState() as unknown as Record<string, unknown>;

  return {
    openCrate:
      typeof raw.openCrate === 'function'
        ? (raw.openCrate as NonNullable<V3StoreBridge['openCrate']>)
        : undefined,
    recordCrateRatesViewed:
      typeof raw.recordCrateRatesViewed === 'function'
        ? (raw.recordCrateRatesViewed as NonNullable<
            V3StoreBridge['recordCrateRatesViewed']
          >)
        : undefined,
    beginOfferAd:
      typeof raw.beginOfferAd === 'function'
        ? (raw.beginOfferAd as NonNullable<V3StoreBridge['beginOfferAd']>)
        : undefined,
    cancelOfferAd:
      typeof raw.cancelOfferAd === 'function'
        ? (raw.cancelOfferAd as NonNullable<V3StoreBridge['cancelOfferAd']>)
        : undefined,
    dismissOffer:
      typeof raw.dismissOffer === 'function'
        ? (raw.dismissOffer as NonNullable<V3StoreBridge['dismissOffer']>)
        : undefined,
    claimOffer:
      typeof raw.claimOffer === 'function'
        ? (raw.claimOffer as NonNullable<V3StoreBridge['claimOffer']>)
        : undefined,
    upgradeMastery:
      typeof raw.upgradeMastery === 'function'
        ? (raw.upgradeMastery as NonNullable<V3StoreBridge['upgradeMastery']>)
        : undefined,
    resetMastery:
      typeof raw.resetMastery === 'function'
        ? (raw.resetMastery as NonNullable<V3StoreBridge['resetMastery']>)
        : undefined,
    travelToNextCity:
      typeof raw.travelToNextCity === 'function'
        ? (raw.travelToNextCity as NonNullable<
            V3StoreBridge['travelToNextCity']
          >)
        : undefined,
    startSecondTour:
      typeof raw.startSecondTour === 'function'
        ? (raw.startSecondTour as NonNullable<V3StoreBridge['startSecondTour']>)
        : undefined,
    diamondSpend:
      typeof raw.diamondSpend === 'function'
        ? (raw.diamondSpend as NonNullable<V3StoreBridge['diamondSpend']>)
        : undefined,
    setRegionDecision:
      typeof raw.setRegionDecision === 'function'
        ? (raw.setRegionDecision as NonNullable<
            V3StoreBridge['setRegionDecision']
          >)
        : undefined,
    setOfferAdReady:
      typeof raw.setOfferAdReady === 'function'
        ? (raw.setOfferAdReady as NonNullable<V3StoreBridge['setOfferAdReady']>)
        : undefined,
    startNewSession:
      typeof raw.startNewSession === 'function'
        ? (raw.startNewSession as NonNullable<V3StoreBridge['startNewSession']>)
        : undefined,
    hasPendingOffline: () => useGameStore.getState().pendingOffline !== null,
    getPendingAnalytics: () => useGameStore.getState().pendingAnalytics ?? [],
  };
}
