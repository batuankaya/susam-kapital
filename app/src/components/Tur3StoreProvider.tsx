/**
 * Gerçek v3 store'a bağlı Tur3 sağlayıcısı. App.tsx (Neon-4) kökte bir kez sarar:
 *   <Tur3StoreProvider> ... ekranlar ... </Tur3StoreProvider>
 * Ekranlar `useTur3Snapshot()` / `useTur3Actions()` ile okur; para yalnız store aksiyonlarında değişir.
 * Kasa, taşınma, ustalık sıfırlama, zaman atlama ve teklifçi, services/rewardFlow dayanıklı akışlarına
 * devredilir (tek uçuş kilidi + canlı bölge denetimi + flushSave sonrası başarı).
 */
import { FULL_CONTENT_CONFIG } from '../config/content';
import React, { useMemo } from 'react';
import { findUnpresentedCrate, markCratePresented } from '../services/crateFlow';
import {
  openCrateDurable,
  resetMasteryDurable,
  spendDiamondsDurable,
  travelDurable,
  watchAdForOfferManDetailed,
} from '../services/rewardFlow';
import { flushSave, upgradeMasteryDurable as storeUpgradeMasteryDurable, useGameStore } from '../store/useGameStore';
import { Tur3Provider } from './tur3Contract';
import { MASTERY_TO_STORE, crateOutcomeFromFlow, crateSuccessFromRecord, createStoreAdapter, type Tur3Flows } from './tur3StoreAdapter';

const flows: Tur3Flows = {
  async openCrate(crateType, payment, requestId) {
    const out = await openCrateDurable({
      crateType,
      paymentMethod: payment,
      transactionId: requestId,
      source: 'collection',
    });
    return crateOutcomeFromFlow(out, requestId);
  },
  async recoverCrate() {
    const rec = await findUnpresentedCrate();
    // Aynı çekiliş: ikinci RNG / kesinti yok, `alreadyProcessed` işaretli.
    return rec ? crateSuccessFromRecord(rec, rec.transactionId, true) : null;
  },
  acknowledgeCrate: (requestId) => markCratePresented(requestId),
  async upgradeMastery(nodeId) {
    const r = await storeUpgradeMasteryDurable(MASTERY_TO_STORE[nodeId]);
    if (r.saved && r.status === 'verified') return { ok: true, txId: r.txId, status: r.status };
    const reason = r.status === 'uncertain' || r.status === 'pending' ? 'save_failed' : ((r as { reason?: string }).reason ?? r.error ?? 'rejected');
    return { ok: false, reason, txId: r.txId, status: r.status };
  },
  async travel({ startSecondTour }) {
    const out = await travelDurable({ startSecondTour, contentConfig: FULL_CONTENT_CONFIG });
    return out.ok ? { ok: true } : { ok: false, reason: out.reason ?? 'rejected' };
  },
  async resetMastery() {
    const out = await resetMasteryDurable();
    return out.ok ? { ok: true } : { ok: false, reason: out.reason ?? 'rejected' };
  },
  async spendTimeWarp(warpId) {
    const out = await spendDiamondsDurable(warpId);
    if (out.ok) return { ok: true, cashAwarded: out.result?.cashAwarded };
    return {
      ok: false,
      reason:
        out.reason === 'insufficient_diamonds'
          ? 'insufficient_diamonds'
          : out.reason === 'zero_payout'
            ? 'zero_reward'
            : out.reason === 'time_warp_locked'
              ? 'locked'
              : 'save_failed',
    };
  },
  async acceptOfferer(offerId) {
    const out = await watchAdForOfferManDetailed(offerId);
    return out.granted ? { ok: true } : { ok: false, reason: out.status };
  },
};

export function Tur3StoreProvider({ children }: { children: React.ReactNode }) {
  const adapter = useMemo(() => createStoreAdapter(useGameStore, { flushSave, flows, content: FULL_CONTENT_CONFIG }), []);
  return <Tur3Provider adapter={adapter}>{children}</Tur3Provider>;
}
