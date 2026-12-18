/**
 * Transactional crate opening flow (73, 75 §Kasa kararı, 79 Kabul).
 *
 * Aligned directly to Neon-1's canonical `openCrate(crateType, payment, options)`
 * and `CrateOpenResult` / `CrateTxRecord` types in `src/store/types.ts`.
 *
 * Guarantees:
 *  - Free key path (`payment: 'key'`) ALWAYS remains open.
 *  - Diamond path (`payment: 'diamonds'`) re-checks `regionPolicy` LIVE at
 *    confirmation time AND again after any awaited preflight `flushSave()`.
 *    If the flag closes/expires/goes offline mid-confirmation, ZERO diamonds
 *    are deducted and `crate_blocked` is recorded.
 *  - Never automatically falls back between key and diamond payment methods.
 *  - Deduplicates opens by `transactionId` + single-flight lock so double-taps
 *    and force-quit retries never re-roll RNG or charge twice.
 *  - Reports success ONLY after `flushAndVerifySave()` confirms durability.
 */
import type {
  CrateOpenResult,
  CratePaymentMethod,
  CrateTxRecord,
  CrateType,
  PaidCrateBlockReason,
} from '../store/types';
import {
  consumeCrateOutcome,
  flushSave,
  getLastLoadError,
  getLastSaveError,
  getPendingCrateOutcome,
  openCrateDurable as storeOpenCrateDurable,
  reconcileTx,
  useGameStore,
} from '../store/useGameStore';
import { analytics } from './analytics';
import { regionPolicy } from './regionPolicy';
import { flushAndVerifySave } from './saveCoordinator';
import { CRATE_DIAMOND_COST, resolveV3StoreBridge } from './v3Contracts';

export interface CrateRatesViewParams {
  crateType: CrateType;
  paymentMethod: CratePaymentMethod;
  pityCount: number;
  source: string;
}

export interface OpenCrateRequest {
  crateType: CrateType;
  paymentMethod: CratePaymentMethod;
  /** Deterministic unique transaction id per confirmation; prevents duplicate draws/debits. */
  transactionId: string;
  source: string;
  nowMs?: number;
  verifyReadBack?: boolean;
}

export type OpenCrateFlowOutcome =
  | {
      status: 'opened';
      ok: true;
      alreadyProcessed: boolean;
      record: CrateTxRecord;
      diamondsDeducted: number;
      reason: null;
    }
  | {
      status: 'blocked';
      ok: false;
      alreadyProcessed: false;
      record: null;
      diamondsDeducted: 0;
      reason: PaidCrateBlockReason | string;
    }
  | {
      status: 'busy' | 'rejected' | 'save_failed' | 'failed';
      ok: false;
      alreadyProcessed: false;
      record: CrateTxRecord | null;
      diamondsDeducted: number;
      reason: string;
    };

let crateInFlight = false;

// ---------------------------------------------------------------------------
// Sunum kurtarma: TEK KAYNAK = store'un `m1.lastCrate` kaydı (Sonnet-1 M1 v4). Ayrı bir defter yok:
// sonuç, ödeme/çekiliş/garanti ile aynı sürümde yazılır ve `consumeCrateOutcome` ile tüketilir.
// ---------------------------------------------------------------------------

/** Store açılışı henüz bitmediyse kurtarma yapılmaz; yanlış "kayıt yok" sonucu verilmez. */
export function isCrateStoreReady(): boolean {
  try {
    const persist = (useGameStore as unknown as { persist?: { hasHydrated?: () => boolean } }).persist;
    const hydrated = persist?.hasHydrated ? persist.hasHydrated() : true;
    return hydrated && getLastLoadError() === null;
  } catch {
    return false;
  }
}

/**
 * Diskte onaylı ama oyuncuya sunulmamış SON kasa sonucu; dışarıdan kimlik gerekmez.
 * Onaysız (uncertain/pending) işlem önce aynı kimlikle uzlaştırılır; doğrulanamazsa null (başarı sayılmaz).
 */
export async function findUnpresentedCrate(): Promise<CrateTxRecord | null> {
  if (!isCrateStoreReady()) return null;
  const pending = getPendingCrateOutcome();
  if (!pending) return null;
  let status = pending.status;
  if (status === 'uncertain' || status === 'pending') status = await reconcileTx(pending.outcome.txId);
  if (status === 'rejected') return null;
  if (status !== null && status !== 'verified') return null;
  return pending.outcome.record;
}

/** Sonuç sunuldu ve tüketildi. True yalnız diskte onaylıysa (idempotent). */
export function markCratePresented(transactionId: string): Promise<boolean> {
  return consumeCrateOutcome(transactionId);
}

/**
 * Bu `transactionId` için belleğe zaten işlenmiş bir işlem var mı? (Kayıt hatası sonrası uzlaştırma.)
 * Varsa bölge/önkoşul denetimi ATLANIR: bedel ilk denemede zaten kesildi; yeniden deneme yalnız kalıcılığı
 * doğrular ve mevcut sonucu döndürür (ikinci çekiliş / ikinci kesinti / bölge kapandı diye takılma yok).
 */
function findCommittedTx(transactionId: string): CrateTxRecord | null {
  try {
    const txs = useGameStore.getState().collection?.recentCrateTxs;
    return txs?.find((t) => t.transactionId === transactionId) ?? null;
  } catch {
    return null;
  }
}

export function isCrateInFlight(): boolean {
  return crateInFlight;
}

/** Deterministic operation / transaction id generator for UI confirmations. */
export function createTransactionId(prefix: string, nowMs: number = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${nowMs.toString(36)}_${rand}`;
}

/** Records `crate_rates_view` in store outbox (if present) and analytics. */
export function trackCrateRatesViewed(params: CrateRatesViewParams): void {
  const policy = regionPolicy.evaluate(Date.now());
  const bridge = resolveV3StoreBridge();
  bridge.recordCrateRatesViewed?.(params.crateType);

  const price =
    params.paymentMethod === 'key' ? 1 : CRATE_DIAMOND_COST[params.crateType];
  const guaranteed =
    params.crateType === 'copper' && params.pityCount >= 29;

  analytics.track('crate_rates_view', {
    crate_type: params.crateType,
    payment_method: params.paymentMethod,
    price,
    pity_count: params.pityCount,
    guaranteed,
    show_diamond_button: policy.paidCratesEnabled,
    source: params.source,
  });
}

function trackCrateBlocked(req: OpenCrateRequest, reason: string): void {
  const price =
    req.paymentMethod === 'key' ? 1 : CRATE_DIAMOND_COST[req.crateType];
  analytics.track('crate_blocked', {
    crate_type: req.crateType,
    payment_method: req.paymentMethod,
    price,
    block_reason: reason,
    transaction_id: req.transactionId,
    source: req.source,
  });
}

const PAID_BLOCK_REASONS = new Set<string>([
  'flag_disabled',
  'source_not_remote',
  'region_unverified',
  'region_restricted',
  'age_unverified',
  'decision_expired',
]);

/**
 * Opens a crate transactionally with live region/age re-check, preflight save
 * health check, idempotent `transactionId`, and `flushSave` durability check.
 */
export async function openCrateDurable(
  req: OpenCrateRequest,
  onFlushPendingAnalytics?: () => Promise<void>,
): Promise<OpenCrateFlowOutcome> {
  if (crateInFlight) {
    return {
      status: 'busy',
      ok: false,
      alreadyProcessed: false,
      record: null,
      diamondsDeducted: 0,
      reason: 'busy',
    };
  }

  crateInFlight = true;
  try {
    const nowMs = req.nowMs ?? Date.now();

    const committed = findCommittedTx(req.transactionId);
    const bridge = resolveV3StoreBridge();
    let storeRes: CrateOpenResult;
    let liveNow = nowMs;
    /** Store'un kalıcı işlem sonucu (yeni açılış); onaylıysa ikinci yazma gerekmez. */
    let durableVerified = false;

    if (committed) {
      storeRes = { ok: true, alreadyProcessed: true, record: committed };
    } else {
      // 1. Live policy check for diamond-paid crates (free key path ALWAYS stays open).
      if (req.paymentMethod === 'diamonds') {
        const check = regionPolicy.canOpenPaidCrate(nowMs);
        if (!check.allowed) {
          const reason = check.reason ?? 'flag_disabled';
          trackCrateBlocked(req, reason);
          return {
            status: 'blocked',
            ok: false,
            alreadyProcessed: false,
            record: null,
            diamondsDeducted: 0,
            reason,
          };
        }
      }

      // 2. Never charge on a broken save: flush previous write error first.
      if (getLastSaveError() !== null) {
        const retry = await flushSave();
        if (!retry.ok) {
          analytics.track('save_write_failed', {
            context: 'crate_open_preflight',
            transaction_id: req.transactionId,
            error: retry.error ?? 'save_unavailable',
          });
          return {
            status: 'save_failed',
            ok: false,
            alreadyProcessed: false,
            record: null,
            diamondsDeducted: 0,
            reason: retry.error ?? 'save_unavailable',
          };
        }
      }

      // 3. Re-verify region policy immediately before debiting (guards against
      //    flag closing during confirmation dialog or during preflight flush).
      liveNow = req.nowMs ?? Date.now();
      const liveDecision = regionPolicy.getDecision();
      if (req.paymentMethod === 'diamonds') {
        const recheck = regionPolicy.canOpenPaidCrate(liveNow);
        if (!recheck.allowed) {
          const reason = recheck.reason ?? 'flag_disabled';
          trackCrateBlocked(req, reason);
          return {
            status: 'blocked',
            ok: false,
            alreadyProcessed: false,
            record: null,
            diamondsDeducted: 0,
            reason,
          };
        }
      }

      // 4. Atomik store işlemi (bölge denetimi + kesinti + RNG + garanti + olay + `m1.lastCrate`, aynı sürüm)
      //    ve onay: store `openCrateDurable` (commitDurable). Aynı kimlik ikinci kez uygulanmaz.
      const dur = await storeOpenCrateDurable(req.crateType, req.paymentMethod, {
        transactionId: req.transactionId,
        nowMs: liveNow,
        regionDecision: liveDecision,
      });
      storeRes = dur;
      durableVerified = dur.saved === true && dur.status === 'verified';

      if (!storeRes.ok || !storeRes.record) {
        const reason = storeRes.reason ?? 'rejected';
        if (req.paymentMethod === 'diamonds' && PAID_BLOCK_REASONS.has(reason)) {
          trackCrateBlocked(req, reason);
          return {
            status: 'blocked',
            ok: false,
            alreadyProcessed: false,
            record: null,
            diamondsDeducted: 0,
            reason,
          };
        }
        return {
          status: 'rejected',
          ok: false,
          alreadyProcessed: false,
          record: null,
          diamondsDeducted: 0,
          reason,
        };
      }
    }

    const record = committed ?? storeRes.record;
    if (!record) {
      return {
        status: 'rejected',
        ok: false,
        alreadyProcessed: false,
        record: null,
        diamondsDeducted: 0,
        reason: 'rejected',
      };
    }
    const diamondsDeducted =
      record.payment === 'diamonds' && !storeRes.alreadyProcessed
        ? record.price
        : 0;

    // 5. Confirm disk durability before reporting success (73 M1: "Başarı ancak flushSave sonrası").
    let saved: { ok: boolean; error?: string | null } = { ok: true };
    if (!durableVerified) {
      // Yeniden deneme / onaysız: AYNI kimlikle uzlaştır; doğrulanamazsa kayıt yazımını doğrula.
      const st = await reconcileTx(req.transactionId);
      saved = st === 'verified' ? { ok: true } : await flushAndVerifySave({ verifyReadBack: req.verifyReadBack ?? false });
    }
    if (!saved.ok) {
      analytics.track('save_write_failed', {
        context: 'crate_open_commit',
        transaction_id: req.transactionId,
        error: saved.error ?? 'save_failed',
      });
      return {
        status: 'save_failed',
        ok: false,
        alreadyProcessed: false,
        record,
        diamondsDeducted,
        reason: saved.error ?? 'save_failed',
      };
    }

    // 6. Transfer outbox analytics (deduped by transactionId).
    if (onFlushPendingAnalytics) {
      await onFlushPendingAnalytics();
    }
    const fallbackEventId = `ev_crate_${record.transactionId}`;
    const alreadyTransferred = bridge
      .getPendingAnalytics()
      .some((e) => e.id === fallbackEventId);
    if (!alreadyTransferred) {
      await analytics.init();
      // Only emit fallback if store itself didn't already flush a crate_open for this tx.
      const existing = await analytics.getEvents();
      const hasForTx = existing.some(
        (e) =>
          e.name === 'crate_open' &&
          e.props?.transaction_id === record.transactionId,
      );
      if (!hasForTx) {
        analytics.trackExternal(fallbackEventId, 'crate_open', {
          transaction_id: record.transactionId,
          crate_type: record.crateType,
          payment_method: record.payment,
          price: record.price,
          pity_before: record.pityBefore,
          pity_after: record.pityAfter,
          guaranteed: record.guaranteed,
          item_id: record.itemId,
          item_rarity: record.rarity,
          duplicate_outcome: record.duplicateOutcome,
          diamonds_awarded: record.diamondsAwarded,
          source: req.source,
        });
        await analytics.flush();
      }
    }

    return {
      status: 'opened',
      ok: true,
      alreadyProcessed: Boolean(storeRes.alreadyProcessed),
      record,
      diamondsDeducted,
      reason: null,
    };
  } finally {
    crateInFlight = false;
  }
}
