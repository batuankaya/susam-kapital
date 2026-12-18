/**
 * Sonnet-8 · Uygulama kökü sunum sözleşmesi (100 / E).
 *
 * Saf mantık + küçük dış depolar. Hiçbiri motor/ekonomi durumuna yazmaz (M1 korunur):
 *  1. Tek pencere sırası (`windowManager`): reklam > bekleyen alacak > başlangıç paketi > yerel pencere.
 *  2. Avlu kapısı (`computeCourtyardGate`): oda çizilebilirliği ile yeni ziyaretçi uygunluğu ayrı.
 *  3. Görev hedef yönlendirmesi (`resolveQuestRoute`): kapalı seyahat hedef gösterilmez.
 *  4. Kökte kalıcı işlem durumu (`rootTx`): teklif bellekten çıksa da "Kaydı doğrulayamadık. Tekrar dene."
 *  5. Ortak sözcük ve tam önce/sonra bakiye metni.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';

// ---------------------------------------------------------------------------
// 1. Tek pencere sırası
// ---------------------------------------------------------------------------

/** Sistem pencereleri her zaman öncelikli; yerel pencereler yalnız boşken açılır. */
export type SystemWindowId = 'ad' | 'offline' | 'starter';
export type LocalWindowId =
  | 'offer'
  | 'crate'
  | 'settings'
  | 'guide'
  | 'quest'
  | 'income'
  | 'visitor';
export type WindowId = SystemWindowId | LocalWindowId;

/** Küçük indeks = yüksek öncelik. Reklam önce, sonra alacak, sonra paket (100 S8). */
export const WINDOW_ORDER: readonly WindowId[] = [
  'ad',
  'offline',
  'starter',
  'offer',
  'visitor',
  'crate',
  'settings',
  'guide',
  'quest',
  'income',
];

export function isSystemWindow(id: WindowId): id is SystemWindowId {
  return id === 'ad' || id === 'offline' || id === 'starter';
}

export function windowPriority(id: WindowId): number {
  return WINDOW_ORDER.indexOf(id);
}

/**
 * Bekleyen isteklerden etkin pencereyi seçer. Yerel pencere, kendisinden önce gelen bir
 * pencere varsa askıda kalır (isteği silinmez) ve sistem penceresi kapanınca geri gelir.
 */
export function resolveActiveWindow(wanted: ReadonlySet<WindowId>): WindowId | null {
  for (const id of WINDOW_ORDER) {
    if (wanted.has(id)) return id;
  }
  return null;
}

/** iOS aynı anda iki yerel pencereyi sunamaz: değişimde kısa boşluk bırakılır. Reklam kök görünümdür. */
export const NATIVE_WINDOW_SETTLE_MS = 320;

export function windowSettleDelayMs(prev: WindowId | null, next: WindowId | null): number {
  if (prev === null || next === null || prev === next) return 0;
  if (prev === 'ad' || next === 'ad') return 0;
  return NATIVE_WINDOW_SETTLE_MS;
}

type Listener = () => void;

class WindowManager {
  private wanted = new Set<WindowId>();
  private listeners = new Set<Listener>();
  private active: WindowId | null = null;

  /**
   * Pencere ister. Sistem penceresi her zaman kabul edilir. Yerel pencere yalnız başka hiçbir
   * pencere etkin değilse (veya aynı pencereyse) kabul edilir: ikinci yerel pencere açılmaz.
   */
  want(id: WindowId): boolean {
    if (this.wanted.has(id)) return true;
    if (!isSystemWindow(id) && this.active !== null && this.active !== id) return false;
    this.wanted.add(id);
    this.recompute();
    return true;
  }

  release(id: WindowId): void {
    if (!this.wanted.delete(id)) return;
    this.recompute();
  }

  getActive = (): WindowId | null => this.active;

  has(id: WindowId): boolean {
    return this.wanted.has(id);
  }

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /** Yalnız test. */
  reset(): void {
    this.wanted.clear();
    this.active = null;
    this.listeners.clear();
  }

  private recompute(): void {
    const next = resolveActiveWindow(this.wanted);
    if (next === this.active) return;
    this.active = next;
    for (const fn of [...this.listeners]) fn();
  }
}

export const windowManager = new WindowManager();

/**
 * Bir pencere bileşeninin kancası: `wantOpen` iken yuvayı ister, kapanınca bırakır.
 * Dönen değer bileşenin şu an GÖRÜNMESİ gerekip gerekmediğidir (yuva ona verilmişse true).
 */
export function useWindowSlot(id: WindowId, wantOpen: boolean): boolean {
  useEffect(() => {
    if (!wantOpen) return;
    windowManager.want(id);
    return () => windowManager.release(id);
  }, [id, wantOpen]);
  const active = useSyncExternalStore(
    windowManager.subscribe,
    windowManager.getActive,
    windowManager.getActive,
  );
  return wantOpen && active === id;
}

export function useActiveWindow(): WindowId | null {
  return useSyncExternalStore(windowManager.subscribe, windowManager.getActive, windowManager.getActive);
}

/** Yerel pencere isteğinin kabul edilip edilmediğini bildiren el: isteği anında kökten çağır. */
export function useWindowRequest(): (id: LocalWindowId) => boolean {
  return useCallback((id: LocalWindowId) => windowManager.want(id), []);
}

// ---------------------------------------------------------------------------
// 2. Avlu kapısı: çizilebilirlik ve yeni ziyaretçi uygunluğu ayrı
// ---------------------------------------------------------------------------

export type CourtyardBlockReason =
  | 'not_ready'
  | 'background'
  | 'inactive_tab'
  | 'window_open'
  | 'layout_pending'
  | 'assets_pending'
  | 'not_reachable';

export interface CourtyardGateInput {
  /** Kayıt hazır ve yükleme hatası yok. */
  ready: boolean;
  /** Uygulama ön planda (AppState === 'active'). */
  appActive: boolean;
  /** Etkin sekme `courtyard`. */
  courtyardTabActive: boolean;
  /** Odayı örten pencere (herhangi biri) etkin. */
  windowActive: WindowId | null;
  /** Güvenli alan ölçüldü (safeH > 0). */
  layoutReady: boolean;
  /** Zemin/ekip/müşteri/ürün dokuları hazır (Sonnet-5). Verilmezse true sayılır. */
  roomAssetsReady?: boolean;
}

export interface CourtyardGate {
  /** Abonelik, görsel saat ve sahne hesabı yalnız bu true iken çalışır. */
  drawable: boolean;
  /** Yeni ziyaretçi üretimi/ilerlemesi yalnız bu true iken: çizilebilir + hazır dokular + erişilebilir. */
  offerEligible: boolean;
  /** Dokunma ve erişilebilir odak (pencere örtmüyor, sekme aktif). */
  reachable: boolean;
  reason: CourtyardBlockReason | null;
}

export function computeCourtyardGate(input: CourtyardGateInput): CourtyardGate {
  let reason: CourtyardBlockReason | null = null;
  if (!input.ready) reason = 'not_ready';
  else if (!input.appActive) reason = 'background';
  else if (!input.courtyardTabActive) reason = 'inactive_tab';
  else if (input.windowActive !== null) reason = 'window_open';
  else if (!input.layoutReady) reason = 'layout_pending';

  const drawable = reason === null;
  const assetsReady = input.roomAssetsReady !== false;
  const reachable = drawable;
  const offerEligible = drawable && assetsReady && reachable;
  return {
    drawable,
    offerEligible,
    reachable,
    reason: reason ?? (assetsReady ? null : 'assets_pending'),
  };
}

type GateListener = (gate: CourtyardGate) => void;
const gateListeners = new Set<GateListener>();
let currentGate: CourtyardGate = {
  drawable: false,
  offerEligible: false,
  reachable: false,
  reason: 'not_ready',
};

/** Kök yayınlar; Sonnet-4 (ziyaretçi), Sonnet-5 (oda) ve Neon-2/3/4 okur. */
export function publishCourtyardGate(gate: CourtyardGate): boolean {
  if (
    gate.drawable === currentGate.drawable &&
    gate.offerEligible === currentGate.offerEligible &&
    gate.reachable === currentGate.reachable &&
    gate.reason === currentGate.reason
  ) {
    return false;
  }
  currentGate = gate;
  for (const fn of [...gateListeners]) fn(gate);
  return true;
}

export function getCourtyardGate(): CourtyardGate {
  return currentGate;
}

export function subscribeCourtyardGate(fn: GateListener): () => void {
  gateListeners.add(fn);
  return () => {
    gateListeners.delete(fn);
  };
}

export function useCourtyardGate(): CourtyardGate {
  return useSyncExternalStore(
    (fn) => subscribeCourtyardGate(() => fn()),
    getCourtyardGate,
    getCourtyardGate,
  );
}

// ---------------------------------------------------------------------------
// 3. Görev hedefi yönlendirmesi
// ---------------------------------------------------------------------------

export type CourtyardSection = 'stands' | 'hall' | 'crew';

export type QuestRoute =
  | { tab: 'courtyard'; section: CourtyardSection; slot?: 1 | 2 | 3 | 4 | 5 | 6; tableIndex?: number; label: string }
  | { tab: 'world'; label: string }
  | { tab: 'collection'; label: string };

/** Sonnet-4 `getQuestGuidance().destination` ile aynı biçim (yapısal; motor içe aktarılmaz). */
export interface GuidanceDestination {
  tab: 'courtyard' | 'world' | 'collection' | 'shop';
  section: 'recipes' | 'team' | 'tables' | 'travel' | 'keys' | 'collection' | 'none';
  /** Sıfır tabanlı satır. */
  rowIndex: number | null;
}

function clampSlot(i: number | null): 1 | 2 | 3 | 4 | 5 | 6 {
  const n = i === null || !Number.isFinite(i) ? 0 : Math.max(0, Math.min(5, Math.floor(i)));
  return (n + 1) as 1 | 2 | 3 | 4 | 5 | 6;
}

/**
 * Motorun ulaşılabilir hedefini ekran yönlendirmesine çevirir. Kapalı seyahat hedef gösterilmez:
 * `travelClosed` iken Dünya yerine motorun verdiği ulaşılabilir hedef kullanılır; yine de
 * `world` + `travelClosed` gelirse Avlu'ya düşer. Görev hazırsa (`complete`) yönlendirme yok.
 */
export function resolveQuestRoute(input: {
  destination: GuidanceDestination;
  tablesOwned: number;
  maxTables: number;
  travelClosed: boolean;
  complete?: boolean;
}): QuestRoute | null {
  if (input.complete) return null;
  const d = input.destination;
  switch (d.tab) {
    case 'world':
      if (input.travelClosed) return { tab: 'courtyard', section: 'stands', label: 'Avlu' };
      return { tab: 'world', label: 'Dünya' };
    case 'collection':
      return { tab: 'collection', label: 'Koleksiyon' };
    case 'shop':
      return null;
    case 'courtyard':
      break;
  }
  switch (d.section) {
    case 'recipes':
      return { tab: 'courtyard', section: 'stands', slot: clampSlot(d.rowIndex), label: 'Stand' };
    case 'tables': {
      const row = d.rowIndex ?? Math.min(input.maxTables - 1, Math.max(0, input.tablesOwned));
      return { tab: 'courtyard', section: 'hall', tableIndex: Math.max(0, Math.min(input.maxTables - 1, row)), label: 'Salon' };
    }
    case 'team':
      return { tab: 'courtyard', section: 'crew', label: 'Ekip' };
    case 'keys':
    case 'collection':
      return { tab: 'collection', label: 'Koleksiyon' };
    case 'travel':
      return input.travelClosed ? null : { tab: 'world', label: 'Dünya' };
    case 'none':
    default:
      return { tab: 'courtyard', section: 'stands', label: 'Avlu' };
  }
}

// ---------------------------------------------------------------------------
// 4. Kökte kalıcı işlem durumu
// ---------------------------------------------------------------------------

export type RootTxKind =
  | 'offline_claim'
  | 'offer'
  | 'crate'
  | 'mastery'
  | 'quest'
  | 'diamond'
  | 'purchase'
  | 'travel';

export type RootTxStatus = 'pending' | 'verified' | 'rejected' | 'unknown';

export interface RootTxEntry {
  /** Aynı kimlik Sonnet-2/3'e geri verilir (yeniden doğrulama). */
  id: string;
  kind: RootTxKind;
  status: RootTxStatus;
  /** Makine nedeni (ör. `save_failed`); kullanıcıya `txReasonText` ile çevrilir. */
  reason: string | null;
  /** Aynı kimlikle yazmayı yeniden doğrular; mutasyonu tekrarlamaz. */
  retry?: () => Promise<{ status: RootTxStatus; reason?: string | null }>;
}

export const TX_VERIFY_FAILED_TEXT = 'Kaydı doğrulayamadık. Tekrar dene.';

const REASON_TEXT: Readonly<Record<string, string>> = {
  save_failed: 'Kayıt yazılamadı.',
  save_unavailable: 'Kayıt şu an kullanılamıyor.',
  save_write_failed: 'Kayıt yazılamadı.',
  save_load_error: 'Kayıt okunamadı.',
  readback_mismatch: 'Yazılan kayıt geri okunurken eşleşmedi.',
  unknown_write: 'Yazmanın sonucu belirsiz.',
  busy: 'Başka bir işlem sürüyor.',
  v3_store_not_available: 'Oyun durumu hazır değil.',
  rejected: 'İşlem kabul edilmedi.',
};

/** Tanınmayan nedeni ham metin olarak sızdırmaz. */
export function txReasonText(reason: string | null | undefined): string {
  if (!reason) return 'Neden bilinmiyor.';
  return REASON_TEXT[reason] ?? 'Kayıt doğrulanamadı.';
}

export function txFailureMessage(entry: Pick<RootTxEntry, 'status' | 'reason'>): string | null {
  if (entry.status === 'verified' || entry.status === 'pending') return null;
  return `${TX_VERIFY_FAILED_TEXT} ${txReasonText(entry.reason)}`;
}

class RootTxStore {
  private entries = new Map<string, RootTxEntry>();
  private snapshot: readonly RootTxEntry[] = [];
  private listeners = new Set<Listener>();

  /** Kimlik başına tek kayıt: aynı kimlik güncellenir, çoğaltılmaz. */
  report(entry: RootTxEntry): void {
    const prev = this.entries.get(entry.id);
    if (prev && prev.status === 'verified' && entry.status !== 'verified') return;
    this.entries.set(entry.id, entry);
    this.emit();
  }

  /** Doğrulanmış kayıtlar listeden düşer. */
  private prune(): void {
    for (const [id, e] of this.entries) {
      if (e.status === 'verified') this.entries.delete(id);
    }
  }

  dismiss(id: string): void {
    if (this.entries.delete(id)) this.emit();
  }

  /** En eski bekleyen başarısız kayıt (kökte tek uyarı gösterilir). */
  firstFailure = (): RootTxEntry | null => {
    for (const e of this.snapshot) {
      if (e.status === 'rejected' || e.status === 'unknown') return e;
    }
    return null;
  };

  getSnapshot = (): readonly RootTxEntry[] => this.snapshot;

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /** Aynı kimlikle yeniden doğrular; kök düğmesi buraya bağlanır. */
  async retry(id: string): Promise<RootTxStatus> {
    const entry = this.entries.get(id);
    if (!entry || !entry.retry) return entry?.status ?? 'verified';
    this.report({ ...entry, status: 'pending' });
    try {
      const res = await entry.retry();
      this.report({ ...entry, status: res.status, reason: res.reason ?? null });
      return res.status;
    } catch {
      this.report({ ...entry, status: 'unknown', reason: 'unknown_write' });
      return 'unknown';
    }
  }

  /** Yalnız test. */
  reset(): void {
    this.entries.clear();
    this.snapshot = [];
    this.listeners.clear();
  }

  private emit(): void {
    this.prune();
    this.snapshot = [...this.entries.values()];
    for (const fn of [...this.listeners]) fn();
  }
}

export const rootTx = new RootTxStore();

/**
 * Yazılamayan teklif ödülünü kökte tutar. `accept` aynı offerId ile acceptOfferer'dır:
 * yeni reklam/ödeme istemez, yalnız yazmayı uzlaştırır. Kimlik başına tek kayıt.
 */
export function reportUnsettledOffer(
  offerId: string,
  accept: (offerId: string) => Promise<{ ok: boolean; reason?: string }>,
): boolean {
  const id = `offer_${offerId}`;
  if (rootTx.getSnapshot().some((e) => e.id === id)) return false;
  rootTx.report({
    id,
    kind: 'offer',
    status: 'unknown',
    reason: 'unknown_write',
    retry: async () => {
      const res = await accept(offerId);
      return res.ok
        ? { status: 'verified' }
        : { status: 'unknown', reason: res.reason ?? 'save_failed' };
    },
  });
  return true;
}

export function useRootTxFailure(): RootTxEntry | null {
  const list = useSyncExternalStore(rootTx.subscribe, rootTx.getSnapshot, rootTx.getSnapshot);
  for (const e of list) {
    if (e.status === 'rejected' || e.status === 'unknown') return e;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 5. Ortak sözcük ve tam sayı metinleri
// ---------------------------------------------------------------------------

/** Ortak dil (100 S8): ekranlar bu sabitleri kullanır, yeniden yazmaz. */
export const VOCAB = {
  perfectChance: 'Kusursuz tabak şansı',
  permanentIncome: 'Kalıcı gelir/sn',
  max: 'En çok',
  friends: 'Dostlar',
  incomeSummary: 'Gelir özeti',
} as const;

const GROUP = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });

/** Gruplu tam sayı (anahtar, sayılan görev adedi): 1.250, asla yuvarlanmaz. */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return GROUP.format(Math.floor(n));
}

/** Önce/sonra bakiye: tam, kısaltmasız, gruplu. */
export function formatExactBalance(n: number, unit: 'diamond' | 'key' | 'lira'): string {
  const s = formatCount(n);
  return unit === 'lira' ? `₺${s}` : s;
}

export function describeBalanceChange(
  before: number,
  after: number,
  unit: 'diamond' | 'key' | 'lira',
): string {
  return `${formatExactBalance(before, unit)} → ${formatExactBalance(after, unit)}`;
}

/** Ustalığın 25'e yaklaşma eşiği: ilk etki gösterilir (Sonnet-3 doğrular). */
export function isNearFull(level: number, full = 25, window = 1): boolean {
  return level >= full - window && level < full;
}
