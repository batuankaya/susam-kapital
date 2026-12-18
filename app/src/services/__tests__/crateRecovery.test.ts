/**
 * Kasa açma: kayıt hatası, uzlaştırma, çift dokunuş ve yeniden yükleme (75 & 79 Kabul).
 * Gerçek v3 store + gerçek crateFlow; yalnız AsyncStorage taklit (kayıt hatası enjekte edilir).
 */
/* eslint-disable @typescript-eslint/no-require-imports */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

type AsyncStorageT = typeof import('@react-native-async-storage/async-storage').default;
let AsyncStorage: AsyncStorageT;
const pickAS = (m: { default?: AsyncStorageT } & AsyncStorageT): AsyncStorageT => m.default ?? m;

const remoteOk = {
  paidCratesEnabled: true,
  storeRegionCode: 'TR',
  storeRegionVerified: true,
  ageVerified: true,
  ttlMs: 3_600_000,
};

async function load() {
  jest.resetModules();
  const store = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
  const region = require('../regionPolicy') as typeof import('../regionPolicy');
  const crate = require('../crateFlow') as typeof import('../crateFlow');
  AsyncStorage = pickAS(require('@react-native-async-storage/async-storage'));
  const analytics = (require('../analytics') as typeof import('../analytics')).analytics;
  await store.retryLoad();
  store.useGameStore.getState().resetGame(Date.now());
  return { store, region, crate, analytics };
}

const req = (
  tx: string,
  crateType: 'copper' | 'cini' = 'copper',
  paymentMethod: 'key' | 'diamonds' = 'key',
) => ({ crateType, paymentMethod, transactionId: tx, source: 'test' });

function give(
  store: typeof import('../../store/useGameStore'),
  patch: { copperKeys?: number; ciniKeys?: number; diamonds?: number; pity?: number },
) {
  const st = store.useGameStore.getState();
  store.useGameStore.setState({
    diamonds: patch.diamonds ?? st.diamonds,
    collection: {
      ...st.collection,
      copperKeys: patch.copperKeys ?? st.collection.copperKeys,
      ciniKeys: patch.ciniKeys ?? st.collection.ciniKeys,
      copperPityCount: patch.pity ?? st.collection.copperPityCount,
    },
  });
}

async function crateOpenEvents(analytics: { init(): Promise<void>; getEvents(): Promise<{ name: string; props?: Record<string, unknown> }[]> }, tx: string) {
  await analytics.init();
  const ev = await analytics.getEvents();
  return ev.filter(
    (e) => e.name === 'crate_open' && (e.props?.transaction_id === tx || e.props?.transactionId === tx),
  );
}

let setItemSpy: jest.SpyInstance | null = null;
afterEach(() => {
  setItemSpy?.mockRestore();
  setItemSpy = null;
});

function breakStorage() {
  setItemSpy = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('disk_full'));
}
function fixStorage() {
  setItemSpy?.mockRestore();
  setItemSpy = null;
}

describe('kasa kayıt hatası ve uzlaştırma', () => {
  it('kayıt hatasında işlem bellekte, ödül yok; aynı kimlikle uzlaşınca tek kesinti/tek sayaç/tek olay', async () => {
    const { store, crate, analytics } = await load();
    give(store, { copperKeys: 1, pity: 5 });
    breakStorage();
    const first = await crate.openCrateDurable(req('rec1'));
    expect(first.ok).toBe(false);
    expect(first.status).toBe('save_failed');
    expect(first.record).not.toBeNull(); // işlem belleğe işlendi (committed)
    const mid = store.useGameStore.getState();
    expect(mid.collection.copperKeys).toBe(0);
    expect(mid.collection.recentCrateTxs.filter((t) => t.transactionId === 'rec1')).toHaveLength(1);

    fixStorage();
    const second = await crate.openCrateDurable(req('rec1'));
    expect(second.ok).toBe(true);
    expect(second.alreadyProcessed).toBe(true);
    const end = store.useGameStore.getState();
    expect(end.collection.copperKeys).toBe(0); // son anahtar ikinci çekilişe yol açmadı
    expect(end.collection.recentCrateTxs.filter((t) => t.transactionId === 'rec1')).toHaveLength(1);
    expect(end.collection.copperPityCount).toBe(second.record!.pityAfter);
    expect(second.record!.pityBefore).toBe(5);
    const copies = Object.values(end.collection.ownedItems).reduce((n, o) => n + (o?.copies ?? 0), 0);
    expect(copies).toBe(1);
    // Tek kalıcı olay.
    expect(await crateOpenEvents(analytics, 'rec1')).toHaveLength(1);
    // Üçüncü deneme de aynı sonucu verir, hiçbir şey değişmez.
    const third = await crate.openCrateDurable(req('rec1'));
    expect(third.record).toEqual(second.record);
    expect(await crateOpenEvents(analytics, 'rec1')).toHaveLength(1);
  });

  it('elmas: kayıt hatasından sonra bayrak kapansa da uzlaştırma çalışır; toplam kesinti tek 20', async () => {
    const { store, region, crate } = await load();
    region.regionPolicy.applyRemoteDecision(remoteOk);
    give(store, { diamonds: 100 });
    breakStorage();
    const first = await crate.openCrateDurable(req('rec2', 'copper', 'diamonds'));
    expect(first.status).toBe('save_failed');
    expect(store.useGameStore.getState().diamonds).toBe(80 + first.record!.diamondsAwarded);
    fixStorage();
    region.regionPolicy.disablePaidCrates(); // karar sonradan kapandı
    const second = await crate.openCrateDurable(req('rec2', 'copper', 'diamonds'));
    expect(second.ok).toBe(true);
    expect(second.alreadyProcessed).toBe(true);
    expect(second.diamondsDeducted).toBe(0);
    expect(store.useGameStore.getState().diamonds).toBe(80 + first.record!.diamondsAwarded);
    // Kapalı bayrakla YENİ kimlik hâlâ engellenir.
    const fresh = await crate.openCrateDurable(req('rec2b', 'copper', 'diamonds'));
    expect(fresh.status).toBe('blocked');
    expect(store.useGameStore.getState().diamonds).toBe(80 + first.record!.diamondsAwarded);
  });

  it('kayıt beklerken (önkoşul flush) karar kapanırsa sıfır kesinti', async () => {
    const { store, region, crate } = await load();
    region.regionPolicy.applyRemoteDecision(remoteOk);
    give(store, { copperKeys: 1, diamonds: 100 });
    // Önce bir kayıt hatası bırak: getLastSaveError() != null.
    breakStorage();
    const k = await crate.openCrateDurable(req('pre1'));
    expect(k.status).toBe('save_failed');
    fixStorage();
    const before = store.useGameStore.getState().diamonds;
    // Sıradaki yazma sırasında karar kapanır.
    setItemSpy = jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async () => {
      region.regionPolicy.disablePaidCrates();
    });
    const out = await crate.openCrateDurable(req('pre2', 'copper', 'diamonds'));
    expect(out.ok).toBe(false);
    expect(out.status).toBe('blocked');
    expect(store.useGameStore.getState().diamonds).toBe(before);
    expect(
      store.useGameStore.getState().collection.recentCrateTxs.some((t) => t.transactionId === 'pre2'),
    ).toBe(false);
  });

  it('çift dokunuş: eşzamanlı iki istek tek kesinti, ikincisi busy', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 2 });
    const [a, b] = await Promise.all([crate.openCrateDurable(req('dbl')), crate.openCrateDurable(req('dbl'))]);
    expect([a.status, b.status].sort()).toEqual(['busy', 'opened']);
    expect(store.useGameStore.getState().collection.copperKeys).toBe(1);
  });

  it('sıfır anahtar: reddedilir, hiçbir şey değişmez (otomatik elmas geçişi yok)', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 0, ciniKeys: 0, diamonds: 500 });
    const c = await crate.openCrateDurable(req('z1', 'copper', 'key'));
    const n = await crate.openCrateDurable(req('z2', 'cini', 'key'));
    expect([c.status, c.reason]).toEqual(['rejected', 'insufficient_keys']);
    expect([n.status, n.reason]).toEqual(['rejected', 'insufficient_keys']);
    expect(store.useGameStore.getState().diamonds).toBe(500);
    expect(store.useGameStore.getState().collection.recentCrateTxs).toHaveLength(0);
  });

  it('29 -> 30 garantisi: 30. bakır açılış kesin çok nadir, sayaç 0, çini sayacı etkilemez', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 2, ciniKeys: 1, pity: 29 });
    const cini = await crate.openCrateDurable(req('g0', 'cini'));
    expect(cini.record!.pityBefore).toBe(29);
    expect(store.useGameStore.getState().collection.copperPityCount).toBe(29);
    const out = await crate.openCrateDurable(req('g1'));
    expect(out.record!.guaranteed).toBe(true);
    expect(out.record!.rarity).toBe('epic');
    expect(out.record!.pityAfter).toBe(0);
    expect(store.useGameStore.getState().collection.copperPityCount).toBe(0);
  });

  it('erken sıfırlama: normal çekilişte epic çıkınca sayaç 0; epic çıkmazsa +1 (bir kez)', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 20, pity: 0 });
    let last = 0;
    for (let i = 0; i < 20; i++) {
      const o = await crate.openCrateDurable(req(`p${i}`));
      const rec = o.record!;
      expect(rec.pityBefore).toBe(last);
      expect(rec.pityAfter).toBe(rec.rarity === 'epic' ? 0 : Math.min(29, last + 1));
      last = rec.pityAfter;
    }
  });

  it('tekrar dönüşümü: 3 kopya sahibi eşya +1 elmas, tek kez', async () => {
    const { store, crate } = await load();
    const items = ['hat_bogaz', 'apron_bogaz', 'shoes_bogaz', 'pet_marti'];
    const st = store.useGameStore.getState();
    const owned: Record<string, { copies: number }> = {};
    for (const id of items) owned[id] = { copies: 3 };
    store.useGameStore.setState({
      diamonds: 7,
      collection: { ...st.collection, copperKeys: 1, copperPityCount: 29, ownedItems: owned as never },
    });
    const out = await crate.openCrateDurable(req('dup1'));
    expect(out.record!.duplicateOutcome).toBe('converted_diamond');
    expect(store.useGameStore.getState().diamonds).toBe(8);
    const again = await crate.openCrateDurable(req('dup1'));
    expect(again.alreadyProcessed).toBe(true);
    expect(store.useGameStore.getState().diamonds).toBe(8);
  });

  it('yeniden yükleme sonrası aynı kimlikle tekrar çekilmez', async () => {
    const first = await load();
    give(first.store, { copperKeys: 1 });
    const out = await first.crate.openCrateDurable(req('reload1'));
    expect(out.ok).toBe(true);
    // Yeni "uygulama oturumu": modüller sıfırlanır; diskteki kayıt yeni oturuma taşınır.
    const keys = await AsyncStorage.getAllKeys();
    const disk = await AsyncStorage.multiGet(keys);
    jest.resetModules();
    const AS2 = pickAS(require('@react-native-async-storage/async-storage'));
    await AS2.multiSet(disk.filter(([, v]) => v !== null) as [string, string][]);
    const store2 = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
    const crate2 = require('../crateFlow') as typeof import('../crateFlow');
    await store2.retryLoad();
    const st = store2.useGameStore.getState();
    expect(st.collection.recentCrateTxs.some((t) => t.transactionId === 'reload1')).toBe(true);
    expect(st.collection.copperKeys).toBe(0);
    const again = await crate2.openCrateDurable(req('reload1'));
    expect(again.alreadyProcessed).toBe(true);
    expect(store2.useGameStore.getState().collection.copperKeys).toBe(0);
  });
});

/** Yeni "uygulama oturumu": diskteki her anahtar yeni modüllere taşınır. */
async function reopenSession() {
  const keys = await AsyncStorage.getAllKeys();
  const disk = await AsyncStorage.multiGet(keys);
  jest.resetModules();
  const AS2 = pickAS(require('@react-native-async-storage/async-storage'));
  await AS2.multiSet(disk.filter(([, v]) => v !== null) as [string, string][]);
  AsyncStorage = AS2;
  const store2 = require('../../store/useGameStore') as typeof import('../../store/useGameStore');
  const crate2 = require('../crateFlow') as typeof import('../crateFlow');
  const analytics2 = (require('../analytics') as typeof import('../analytics')).analytics;
  await store2.retryLoad();
  return { store: store2, crate: crate2, analytics: analytics2 };
}

describe('kasa sunum kurtarma (store m1.lastCrate): kapanma sonrası aynı çekilişi geri getir', () => {
  it('yazma sonrası, sunum öncesi kapanma: kimliksiz bulunur; tek kesinti, tek RNG, tek olay', async () => {
    const first = await load();
    give(first.store, { copperKeys: 2, pity: 7 });
    const out = await first.crate.openCrateDurable(req('crash1'));
    expect(out.ok).toBe(true);
    const drawn = out.record!;
    const rng = first.store.useGameStore.getState().rngState;

    const second = await reopenSession();
    const rec = await second.crate.findUnpresentedCrate();
    expect(rec).not.toBeNull();
    expect(rec!.transactionId).toBe('crash1');
    expect(rec!.itemId).toBe(drawn.itemId);
    expect(rec!.pityBefore).toBe(7);
    const st = second.store.useGameStore.getState();
    expect(st.collection.copperKeys).toBe(1);
    expect(st.rngState).toBe(rng);
    expect(await crateOpenEvents(second.analytics, 'crash1')).toHaveLength(1);
    expect((await second.crate.findUnpresentedCrate())!.transactionId).toBe('crash1');

    expect(await second.crate.markCratePresented('crash1')).toBe(true);
    expect(await second.crate.findUnpresentedCrate()).toBeNull();
    expect(await second.crate.markCratePresented('crash1')).toBe(true);
    const third = await reopenSession();
    expect(await third.crate.findUnpresentedCrate()).toBeNull();
    expect(third.store.useGameStore.getState().collection.copperKeys).toBe(1);
    expect(await crateOpenEvents(third.analytics, 'crash1')).toHaveLength(1);
  });

  it('sunulmuş sonuç geri getirilmez; yalnız son sunulmamış olan', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 2 });
    await crate.openCrateDurable(req('old1'));
    await crate.markCratePresented('old1');
    await crate.openCrateDurable(req('new1'));
    expect((await crate.findUnpresentedCrate())!.transactionId).toBe('new1');
    await crate.markCratePresented('new1');
    expect(await crate.findUnpresentedCrate()).toBeNull();
  });

  it('store hiç değişmedi (yetersiz anahtar): kurtarılacak sonuç yok', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 0 });
    const out = await crate.openCrateDurable(req('none1'));
    expect(out.ok).toBe(false);
    expect(await crate.findUnpresentedCrate()).toBeNull();
  });

  it('kayıt hatası (belirsiz): aynı kimlikle uzlaşınca tek sonuç; ikinci çekiliş yok; doğrulanmadan sunum yok', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 1 });
    breakStorage();
    const first = await crate.openCrateDurable(req('amb1'));
    expect(first.status).toBe('save_failed');
    expect(await crate.findUnpresentedCrate()).toBeNull(); // onaysız sonuç başarı gibi sunulmaz
    fixStorage();
    const second = await crate.openCrateDurable(req('amb1'));
    expect(second.ok).toBe(true);
    expect(store.useGameStore.getState().collection.copperKeys).toBe(0);
    expect((await crate.findUnpresentedCrate())!.transactionId).toBe('amb1');
  });

  it('tek kaynak: ikinci defter anahtarı yazılmaz; store sonucu ile kurtarma aynı kayıt', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 1 });
    await crate.openCrateDurable(req('one1'));
    const pend = store.getPendingCrateOutcome();
    expect(pend!.outcome.record).toEqual((await crate.findUnpresentedCrate())!);
    expect(await AsyncStorage.getItem('susam:crate-ledger-v1')).toBeNull();
    expect(await crate.markCratePresented('one1')).toBe(true);
    expect(store.getPendingCrateOutcome()).toBeNull();
  });

  it('çift dokunuş: aynı anda iki çağrı, tek çekiliş', async () => {
    const { store, crate } = await load();
    give(store, { copperKeys: 5 });
    const [a, b] = await Promise.all([crate.openCrateDurable(req('dbl1')), crate.openCrateDurable(req('dbl1'))]);
    expect([a.status, b.status].sort()).toEqual(['busy', 'opened']);
    expect(store.useGameStore.getState().collection.copperKeys).toBe(4);
    expect(store.getPendingCrateOutcome()!.outcome.txId).toBe('dbl1');
  });
});
