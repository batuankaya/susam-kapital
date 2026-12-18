/**
 * Koleksiyon kasa akışı: tek Sheet durum makinesi (createCrateSession) + gerçek store adaptörü.
 * Kabul (75 & 79): tek requestId, tek kesinti, belirsiz kayıtta aynı kimlikle uzlaşma, ödül yalnız kalıcı başarıda.
 */
import { formatDiamonds } from '../../engine/format';
import { createInitialGameState } from '../../engine/initialState';
import { useGameStore } from '../../store/useGameStore';
import {
  COLLECTION_ITEM_MAP,
  COLLECTION_ITEMS,
  createCrateSession,
  createSampleSnapshot,
  type CrateOpenOutcome,
  type CrateSession,
  type Tur3Snapshot,
} from '../tur3Contract';
import { crateOutcomeFromFlow, createStoreAdapter } from '../tur3StoreAdapter';

const NOW = 1_700_000_000_000;

function okOutcome(requestId: string, itemId = 'head_susam'): CrateOpenOutcome {
  return {
    ok: true,
    requestId,
    itemId,
    rarity: 'common',
    duplicateOutcome: 'new',
    pityBefore: 0,
    pityAfter: 1,
    guaranteed: false,
  };
}

function harness(snapshot: Tur3Snapshot, responses: (CrateOpenOutcome | Error | ((id: string) => CrateOpenOutcome))[]) {
  let snap = snapshot;
  const calls: { crateType: string; payment: string; requestId: string }[] = [];
  const onSuccess = jest.fn();
  const onBlocked = jest.fn();
  let i = 0;
  const session: CrateSession = createCrateSession({
    getSnapshot: () => snap,
    openCrate: async (crateType, payment, requestId) => {
      calls.push({ crateType, payment, requestId });
      const r = responses[Math.min(i, responses.length - 1)];
      i += 1;
      if (r instanceof Error) throw r;
      return typeof r === 'function' ? r(requestId) : { ...r, requestId };
    },
    onSuccess,
    onBlocked,
  });
  return { session, calls, onSuccess, onBlocked, setSnap: (s: Tur3Snapshot) => (snap = s) };
}

const withKeys = (copperKeys: number, ciniKeys = 0, extra: Partial<Tur3Snapshot> = {}) =>
  createSampleSnapshot({ copperKeys, ciniKeys, copperPityCount: 0, ownedItems: {}, ...extra });

describe('kasa oturumu: tek Sheet durum makinesi', () => {
  it('bakır ve çini: tek anahtarla açılır, tek requestId, ödül yalnız başarıda', async () => {
    for (const crateType of ['copper', 'cini'] as const) {
      const h = harness(withKeys(1, 1), [okOutcome('x')]);
      expect(h.session.begin(crateType, 'key')).toBe('opened');
      expect(h.session.getState().phase).toBe('confirm');
      expect(h.session.getState().requestId).toBeNull(); // kimlik yalnız onayda üretilir
      expect(h.onSuccess).not.toHaveBeenCalled();
      await expect(h.session.confirm()).resolves.toBe('success');
      expect(h.calls).toHaveLength(1);
      expect(h.calls[0].crateType).toBe(crateType);
      expect(h.session.getState().phase).toBe('result');
      expect(h.onSuccess).toHaveBeenCalledTimes(1);
      h.session.close();
      expect(h.session.getState().phase).toBe('idle');
    }
  });

  it('sıfır anahtar: onay reddedilir, openCrate çağrılmaz, hiçbir şey kesilmez', async () => {
    for (const crateType of ['copper', 'cini'] as const) {
      const h = harness(withKeys(0, 0), [okOutcome('x')]);
      expect(h.session.begin(crateType, 'key')).toBe('opened');
      expect(h.session.getState().vm!.canConfirm).toBe(false);
      await expect(h.session.confirm()).resolves.toBe('insufficient');
      expect(h.calls).toHaveLength(0);
      expect(h.session.getState().error?.kind).toBe('insufficient');
      expect(h.onSuccess).not.toHaveBeenCalled();
    }
  });

  it('çift dokunuş: eşzamanlı iki onay tek çağrı üretir', async () => {
    const h = harness(withKeys(1), [okOutcome('x')]);
    h.session.begin('copper', 'key');
    const [a, b] = await Promise.all([h.session.confirm(), h.session.confirm()]);
    expect([a, b].sort()).toEqual(['ignored', 'success']);
    expect(h.calls).toHaveLength(1);
    expect(h.onSuccess).toHaveBeenCalledTimes(1);
    // Sonuçtan sonra üçüncü dokunuş da işlem başlatmaz.
    await expect(h.session.confirm()).resolves.toBe('ignored');
    expect(h.calls).toHaveLength(1);
  });

  it('belirsiz kayıt hatası: aynı requestId ile uzlaşır; son anahtar tükense de yeni çekiliş yok', async () => {
    const h = harness(withKeys(1), [
      { ok: false, requestId: 'x', reason: 'save_failed', committed: true },
      { ok: false, requestId: 'x', reason: 'save_failed', committed: false },
      okOutcome('x'),
    ]);
    h.session.begin('copper', 'key');
    await expect(h.session.confirm()).resolves.toBe('unresolved');
    expect(h.onSuccess).not.toHaveBeenCalled(); // kalıcı başarıdan önce ödül yok
    expect(h.session.getState().phase).toBe('error');
    expect(h.session.getState().error?.retryable).toBe(true);
    const id = h.session.getState().requestId;
    expect(id).not.toBeNull();

    // Anahtar bakiyesi sıfıra düştü (işlem bellekte): yeniden deneme yine de çalışır.
    h.setSnap(withKeys(0));
    await expect(h.session.confirm()).resolves.toBe('unresolved');
    await expect(h.session.confirm()).resolves.toBe('success');
    expect(h.calls.map((c) => c.requestId)).toEqual([id, id, id]);
    expect(h.onSuccess).toHaveBeenCalledTimes(1);
    expect(h.session.getState().requestId).toBeNull();
  });

  it('belirsiz işlem varken yeni kasa açılmaz; Sheet kapatılsa da oturum yaşar', async () => {
    const h = harness(withKeys(2, 1), [
      { ok: false, requestId: 'x', reason: 'save_failed', committed: true },
      okOutcome('x'),
    ]);
    h.session.begin('copper', 'key');
    await h.session.confirm();
    const id = h.session.getState().requestId;
    h.session.close();
    expect(h.session.hasUnresolved()).toBe(true);
    expect(h.session.getState().open).toBe(false);
    expect(h.session.begin('cini', 'key')).toBe('unresolved'); // başka kasa değil, aynı işlem
    expect(h.session.getState().open).toBe(true);
    expect(h.session.getState().crateType).toBe('copper');
    await expect(h.session.confirm()).resolves.toBe('success');
    expect(h.calls.map((c) => c.requestId)).toEqual([id, id]);
  });

  it('iletişim hatası (istisna) belirsiz sayılır ve aynı kimlikle sürer', async () => {
    const h = harness(withKeys(1), [new Error('bridge_down'), okOutcome('x')]);
    h.session.begin('copper', 'key');
    await expect(h.session.confirm()).resolves.toBe('unresolved');
    await expect(h.session.confirm()).resolves.toBe('success');
    expect(h.calls[0].requestId).toBe(h.calls[1].requestId);
  });

  it('busy yanıtı da aynı kimlikle tekrar denenir', async () => {
    const h = harness(withKeys(1), [{ ok: false, requestId: 'x', reason: 'busy' }, okOutcome('x')]);
    h.session.begin('copper', 'key');
    await expect(h.session.confirm()).resolves.toBe('unresolved');
    await expect(h.session.confirm()).resolves.toBe('success');
    expect(h.calls[0].requestId).toBe(h.calls[1].requestId);
  });

  it('wonItem bulunamazsa sessiz kapanmaz: anlaşılır hata, ödül duyurulmaz', async () => {
    const h = harness(withKeys(1), [okOutcome('x', 'item_yok')]);
    h.session.begin('copper', 'key');
    await expect(h.session.confirm()).resolves.toBe('unknown_item');
    const st = h.session.getState();
    expect(st.phase).toBe('error');
    expect(st.open).toBe(true);
    expect(st.error?.kind).toBe('unknown_item');
    expect(st.error?.retryable).toBe(false);
    expect(h.onSuccess).not.toHaveBeenCalled();
    expect(st.requestId).toBeNull(); // kalıcı sonuç: yeniden çekiliş yok
  });

  it('işlem sürerken Sheet kapatılamaz', async () => {
    let release: (o: CrateOpenOutcome) => void = () => {};
    const session = createCrateSession({
      getSnapshot: () => withKeys(1),
      openCrate: () => new Promise<CrateOpenOutcome>((r) => (release = r)),
    });
    session.begin('copper', 'key');
    const p = session.confirm();
    expect(session.getState().phase).toBe('processing');
    session.close();
    expect(session.getState().phase).toBe('processing');
    expect(session.begin('cini', 'key')).toBe('busy');
    release(okOutcome('x'));
    await p;
    expect(session.getState().phase).toBe('result');
  });

  it('elmas varsayılan kapalı: begin engellenir, onay hiç açılmaz', () => {
    const h = harness(withKeys(0, 0, { diamonds: 500 }), [okOutcome('x')]);
    expect(h.session.begin('copper', 'diamonds')).toBe('region_blocked');
    expect(h.session.getState().phase).toBe('idle');
    expect(h.onBlocked).toHaveBeenCalledTimes(1);
    expect(h.calls).toHaveLength(0);
  });

  it('elmas: onayda karar kapanırsa çağrı yapılmaz (sıfır kesinti)', async () => {
    const open = createSampleSnapshot({ diamonds: 100, regionPolicy: { paidCratesEnabled: true, reason: 'allowed' } });
    const h = harness(open, [okOutcome('x')]);
    expect(h.session.begin('copper', 'diamonds')).toBe('opened');
    expect(h.session.getState().vm!.cost).toBe(20);
    h.setSnap({ ...open, regionPolicy: { paidCratesEnabled: false, reason: 'expired' } });
    await expect(h.session.confirm()).resolves.toBe('blocked');
    expect(h.calls).toHaveLength(0);
    expect(h.session.getState().error?.kind).toBe('region_blocked');
  });

  it('elmas: kayıt beklerken karar kapanıp akış region_blocked dönerse kesinti yok ve kimlik bırakılır', async () => {
    const open = createSampleSnapshot({ diamonds: 100, regionPolicy: { paidCratesEnabled: true, reason: 'allowed' } });
    const h = harness(open, [{ ok: false, requestId: 'x', reason: 'region_blocked', committed: false }]);
    h.session.begin('cini', 'diamonds');
    expect(h.session.getState().vm!.cost).toBe(60);
    await expect(h.session.confirm()).resolves.toBe('blocked');
    expect(h.session.getState().requestId).toBeNull();
    expect(h.session.hasUnresolved()).toBe(false);
  });

  it('otomatik ödeme geçişi yok: anahtar 0 iken elmas yolu önerilmez/çağrılmaz', async () => {
    const open = createSampleSnapshot({
      copperKeys: 0,
      diamonds: 500,
      regionPolicy: { paidCratesEnabled: true, reason: 'allowed' },
    });
    const h = harness(open, [okOutcome('x')]);
    h.session.begin('copper', 'key');
    await h.session.confirm();
    expect(h.calls).toHaveLength(0);
  });

  it('görünüm: 12 tekil oran, sınıf toplamı 100, garanti 29 sayacında %100 çok nadir', () => {
    const normal = harness(withKeys(1), [okOutcome('x')]);
    normal.session.begin('copper', 'key');
    const vm = normal.session.getState().vm!;
    expect(vm.itemRates).toHaveLength(12);
    expect(vm.itemRates.reduce((n, r) => n + r.probabilityPct, 0)).toBeCloseTo(100, 8);
    expect(vm.classSummaries.map((c) => c.classTotalPct)).toEqual([75, 22, 3]);

    const g = harness(withKeys(1, 0, { copperPityCount: 29 }), [okOutcome('x')]);
    g.session.begin('copper', 'key');
    const gv = g.session.getState().vm!;
    expect(gv.isGuaranteed).toBe(true);
    expect(gv.classSummaries.map((c) => c.classTotalPct)).toEqual([0, 0, 100]);
    expect(gv.itemRates.filter((r) => r.probabilityPct === 25)).toHaveLength(4);
  });

  it('sayı biçimi: bakiye şeridi kısaltır, onay/bedel tam gösterir', () => {
    expect(formatDiamonds(1_234_567, false)).not.toBe(formatDiamonds(1_234_567, true));
    expect(formatDiamonds(1_234_567, true)).toBe('1.234.567');
    expect(formatDiamonds(20, true)).toBe('20');
    expect(formatDiamonds(60, true)).toBe('60');
  });
});

describe('akış sonucu eşlemesi', () => {
  const rec = {
    itemId: 'hat_susam',
    rarity: 'common' as const,
    duplicateOutcome: 'unlocked' as const,
    diamondsAwarded: 0,
    pityBefore: 3,
    pityAfter: 4,
    guaranteed: false,
  };
  it('save_failed işlenmiş kaydı committed olarak taşır, ödül bilgisi sızdırmaz', () => {
    const o = crateOutcomeFromFlow({ status: 'save_failed', ok: false, record: rec, reason: 'x' }, 'r');
    expect(o).toMatchObject({ ok: false, reason: 'save_failed', committed: true });
    expect(o.itemId).toBeUndefined();
    expect(crateOutcomeFromFlow({ status: 'save_failed', ok: false, record: null, reason: 'x' }, 'r').committed).toBe(false);
  });
  it('busy, blocked, yetersiz, rejected ayrı nedenlerle gelir (save_failed altında kaybolmaz)', () => {
    const base = { ok: false, record: null } as const;
    expect(crateOutcomeFromFlow({ ...base, status: 'busy', reason: 'busy' }, 'r').reason).toBe('busy');
    expect(crateOutcomeFromFlow({ ...base, status: 'blocked', reason: 'flag_disabled' }, 'r').reason).toBe('region_blocked');
    expect(crateOutcomeFromFlow({ ...base, status: 'rejected', reason: 'insufficient_keys' }, 'r').reason).toBe('insufficient_keys');
    expect(crateOutcomeFromFlow({ ...base, status: 'rejected', reason: 'insufficient_diamonds' }, 'r').reason).toBe('insufficient_diamonds');
    expect(crateOutcomeFromFlow({ ...base, status: 'rejected', reason: 'save_load_error' }, 'r').reason).toBe('save_failed');
    expect(crateOutcomeFromFlow({ ...base, status: 'failed', reason: 'v3_store_not_available' }, 'r').reason).toBe('rejected');
  });
  it('başarı: yeni / yükseltme / elmas dönüşümü ve hat_ -> head_ kimliği', () => {
    expect(crateOutcomeFromFlow({ status: 'opened', ok: true, record: rec, reason: null }, 'r')).toMatchObject({
      ok: true,
      itemId: 'head_susam',
      duplicateOutcome: 'new',
    });
    expect(
      crateOutcomeFromFlow(
        { status: 'opened', ok: true, record: { ...rec, duplicateOutcome: 'upgraded' }, reason: null },
        'r',
      ).duplicateOutcome,
    ).toBe('upgrade');
    expect(
      crateOutcomeFromFlow(
        { status: 'opened', ok: true, record: { ...rec, duplicateOutcome: 'converted_diamond', diamondsAwarded: 1 }, reason: null },
        'r',
      ),
    ).toMatchObject({ duplicateOutcome: 'diamonds', diamondsRefunded: 1 });
  });
  it('her sonuç kimliği arayüz kataloğunda bulunur (12/12)', () => {
    expect(COLLECTION_ITEMS).toHaveLength(12);
    for (const it of COLLECTION_ITEMS) expect(COLLECTION_ITEM_MAP[it.id]).toBe(it);
  });
});

describe('oturum + gerçek store adaptörü (akışsız yol)', () => {
  beforeEach(() => {
    useGameStore.setState({ ...createInitialGameState(NOW) });
  });

  function setup(keys: { copper?: number; cini?: number; pity?: number; diamonds?: number }, flushOk = () => true) {
    const s = useGameStore.getState();
    useGameStore.setState({
      diamonds: keys.diamonds ?? 0,
      collection: {
        ...s.collection,
        copperKeys: keys.copper ?? 0,
        ciniKeys: keys.cini ?? 0,
        copperPityCount: keys.pity ?? 0,
      },
    });
    const adapter = createStoreAdapter(useGameStore, {
      getNowMs: () => NOW,
      flushSave: async () => (flushOk() ? { ok: true, error: null } : { ok: false, error: 'disk_full' }),
    });
    const onSuccess = jest.fn();
    const session = createCrateSession({
      getSnapshot: adapter.getSnapshot,
      openCrate: adapter.actions.openCrate,
      onSuccess,
    });
    return { adapter, session, onSuccess };
  }

  it('bakır ve çini: bir anahtar bir eşya, sayaç ve bakiye tek kez', async () => {
    const { session, adapter } = setup({ copper: 1, cini: 1 });
    session.begin('copper', 'key');
    await expect(session.confirm()).resolves.toBe('success');
    session.close();
    expect(adapter.getSnapshot().copperKeys).toBe(0);
    expect(adapter.getSnapshot().copperPityCount).toBeLessThanOrEqual(1);
    session.begin('cini', 'key');
    await expect(session.confirm()).resolves.toBe('success');
    expect(adapter.getSnapshot().ciniKeys).toBe(0);
    const owned = Object.values(adapter.getSnapshot().ownedItems).reduce((n, c) => n + c, 0);
    expect(owned).toBe(2);
  });

  it('flush hatası: aynı kimlikle uzlaşma tek kesinti, tek eşya, tek işlem kaydı', async () => {
    let ok = false;
    const { session, adapter, onSuccess } = setup({ copper: 1, pity: 4 }, () => ok);
    session.begin('copper', 'key');
    await expect(session.confirm()).resolves.toBe('unresolved');
    expect(onSuccess).not.toHaveBeenCalled();
    expect(adapter.getSnapshot().copperKeys).toBe(0); // bellekte düştü
    ok = true;
    await expect(session.confirm()).resolves.toBe('success');
    expect(onSuccess).toHaveBeenCalledTimes(1);
    const st = useGameStore.getState();
    expect(st.collection.recentCrateTxs).toHaveLength(1);
    expect(st.collection.copperKeys).toBe(0);
    expect(Object.values(st.collection.ownedItems).reduce((n, o) => n + (o?.copies ?? 0), 0)).toBe(1);
    expect(st.collection.recentCrateTxs[0].pityBefore).toBe(4);
  });

  it('29 -> 30 garantisi ve sıfırlama', async () => {
    const { session, adapter } = setup({ copper: 1, pity: 29 });
    session.begin('copper', 'key');
    expect(session.getState().vm!.isGuaranteed).toBe(true);
    await session.confirm();
    expect(session.getState().outcome).toMatchObject({ ok: true, rarity: 'epic', guaranteed: true, pityAfter: 0 });
    expect(adapter.getSnapshot().copperPityCount).toBe(0);
  });

  it('tekrar dönüşümü: sahip olunan 3 kopya +1 elmas', async () => {
    const s0 = useGameStore.getState();
    const owned: Record<string, { copies: number }> = {};
    for (const id of ['hat_bogaz', 'apron_bogaz', 'shoes_bogaz', 'pet_marti']) owned[id] = { copies: 3 };
    useGameStore.setState({ collection: { ...s0.collection, copperKeys: 1, copperPityCount: 29, ownedItems: owned as never } });
    const adapter = createStoreAdapter(useGameStore, { getNowMs: () => NOW, flushSave: async () => ({ ok: true, error: null }) });
    const session = createCrateSession({ getSnapshot: adapter.getSnapshot, openCrate: adapter.actions.openCrate });
    session.begin('copper', 'key');
    await session.confirm();
    expect(session.getState().outcome).toMatchObject({ ok: true, duplicateOutcome: 'diamonds', diamondsRefunded: 1 });
    expect(useGameStore.getState().diamonds).toBe(1);
  });

  it('kapalı bölge: elmas hiç düşmez, anahtar yolu açık kalır', async () => {
    const { session, adapter } = setup({ copper: 1, diamonds: 100 });
    expect(session.begin('copper', 'diamonds')).toBe('region_blocked');
    expect(adapter.getSnapshot().diamonds).toBe(100);
    expect(session.begin('copper', 'key')).toBe('opened');
  });
});

describe('kasa oturumu: kapanma sonrası geri getirme ve tüketim', () => {
  function recoveryHarness(found: CrateOpenOutcome | null) {
    const ack: string[] = [];
    let pending: CrateOpenOutcome | null = found;
    const session = createCrateSession({
      getSnapshot: () => createSampleSnapshot({ copperKeys: 1, ownedItems: {} }),
      openCrate: async () => {
        throw new Error('çağrılmamalı');
      },
      recover: async () => pending,
      acknowledge: async (id) => {
        ack.push(id);
        pending = null;
        return true;
      },
    });
    return { session, ack, setPending: (o: CrateOpenOutcome | null) => (pending = o) };
  }

  it('sunulmamış sonuç sonuç ekranı olarak döner; yeni çekiliş/openCrate yok', async () => {
    const h = recoveryHarness({ ...okOutcome('tx_r1', 'apron_lale'), alreadyProcessed: true });
    await expect(h.session.restore()).resolves.toBe('restored');
    const st = h.session.getState();
    expect(st).toMatchObject({ phase: 'result', open: true, restored: true, resultId: 'tx_r1' });
    expect(st.outcome?.itemId).toBe('apron_lale');
  });

  it('"Tamam" bir kez tüketir; ikinci kapatma etkisiz; sonra geri gelmez', async () => {
    const h = recoveryHarness(okOutcome('tx_r2'));
    await h.session.restore();
    h.session.close();
    h.session.close();
    await h.session.consumeResult();
    expect(h.ack).toEqual(['tx_r2']);
    expect(h.session.getState().phase).toBe('idle');
    await expect(h.session.restore()).resolves.toBe('none');
  });

  it('"Hemen tak" sonrası tüketim: consumeResult tek ack, tekrar çağrı sonuçsuz', async () => {
    const h = recoveryHarness(okOutcome('tx_r3'));
    await h.session.restore();
    const [a, b] = await Promise.all([h.session.consumeResult(), h.session.consumeResult()]);
    expect([a, b]).toEqual([true, true]);
    expect(h.ack).toEqual(['tx_r3']);
  });

  it('tüketmeden (takma başarısız) kapanmazsa sonuç sürer; ack yok', async () => {
    const h = recoveryHarness(okOutcome('tx_r4'));
    await h.session.restore();
    expect(h.ack).toEqual([]);
    expect(h.session.getState().phase).toBe('result');
    await expect(h.session.restore()).resolves.toBe('skipped'); // sonuç açıkken ikinci gösterim yok
  });

  it('bilinmeyen eşya: sessiz kapanma yok, hata gösterilir ve kapatınca tüketilir', async () => {
    const h = recoveryHarness(okOutcome('tx_r5', 'yok_item'));
    await h.session.restore();
    expect(h.session.getState().error?.kind).toBe('unknown_item');
    h.session.close();
    await h.session.consumeResult();
    expect(h.ack).toContain('tx_r5');
  });

  it('başka kasa akışı açıkken geri getirme üstüne yazmaz', async () => {
    const h = recoveryHarness(okOutcome('tx_r6'));
    h.session.begin('copper', 'key');
    await expect(h.session.restore()).resolves.toBe('skipped');
    expect(h.session.getState().phase).toBe('confirm');
  });

  it('sağlayıcı yoksa veya sonuç yoksa hiçbir şey olmaz', async () => {
    const none = recoveryHarness(null);
    await expect(none.session.restore()).resolves.toBe('none');
    const bare = createCrateSession({ getSnapshot: () => createSampleSnapshot(), openCrate: async () => okOutcome('x') });
    await expect(bare.restore()).resolves.toBe('skipped');
  });

  it('onaylı yeni sonuç da tüketilince ack gider (çift kimlik yok)', async () => {
    const ack: string[] = [];
    const session = createCrateSession({
      getSnapshot: () => createSampleSnapshot({ copperKeys: 1, ownedItems: {} }),
      openCrate: async (_t, _p, id) => okOutcome(id),
      acknowledge: async (id) => (ack.push(id), true),
    });
    session.begin('copper', 'key');
    await session.confirm();
    session.close();
    await session.consumeResult();
    expect(ack).toHaveLength(1);
    expect(ack[0]).toBe(session.getState().resultId ?? ack[0]);
  });
});
