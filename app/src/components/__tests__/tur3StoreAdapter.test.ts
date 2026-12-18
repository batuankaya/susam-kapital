import { buildMoveConfirmViewModel, buildStandRowsViewModel, computeServiceMetrics } from '../tur3Contract';
import { createInitialGameState } from '../../engine/initialState';
import { useGameStore } from '../../store/useGameStore';
import { createStoreAdapter, offererFromOffer, snapshotFromGameState } from '../tur3StoreAdapter';

const NOW = 1_700_000_000_000;

function bind() {
  return createStoreAdapter(useGameStore, { getNowMs: () => NOW });
}

describe('tur3StoreAdapter', () => {
  beforeEach(() => {
    useGameStore.setState({ ...createInitialGameState(NOW) });
  });

  it('100 motor saati değişiminde görünüm sabit kalır, nakit anında yansır', () => {
    const adapter = bind();
    const seen = new Set([adapter.getSnapshot()]);
    const raw = new Set([snapshotFromGameState(useGameStore.getState(), NOW)]);
    for (let i = 1; i <= 100; i++) {
      useGameStore.setState({ service: { ...useGameStore.getState().service, activeTimeSec: i / 10 } });
      raw.add(snapshotFromGameState(useGameStore.getState(), NOW));
      seen.add(adapter.getSnapshot());
    }
    expect(raw.size).toBe(101);
    expect(seen.size).toBe(1);
    useGameStore.setState({ cash: 7000 });
    expect(adapter.getSnapshot().cash).toBe(7000);
    expect(seen.has(adapter.getSnapshot())).toBe(false);
  });

  it('64 salon ve ekip düzeninde motorla aynı darboğazı ve geliri gösterir', () => {
    const base = createInitialGameState(NOW);
    for (const tablesOwned of [1, 2, 3, 4]) {
      for (const chefsOwned of [1, 2, 3, 4]) {
        for (const waitersOwned of [1, 2, 3, 4]) {
          const snap = snapshotFromGameState({
            ...base, service: { ...base.service, tablesOwned, chefsOwned, waitersOwned },
          }, NOW);
          const metrics = computeServiceMetrics(snap);
          expect(metrics.bottleneck).toBe(snap.bottleneck);
          expect(metrics.liveR).toBeCloseTo(snap.liveR, 8);
        }
      }
    }
  });

  it('ilk dalgada kapalı bölge: elmas yolu kapalı, bakır anahtar yolu açık kalır', () => {
    const snap = snapshotFromGameState(createInitialGameState(NOW), NOW);
    expect(snap.regionPolicy.paidCratesEnabled).toBe(false);
    expect(snap.maxPlayableCityIndex).toBe(0);
  });

  it('boş ustalık ağacı sıfırlama hakkını tüketmez', async () => {
    const a = bind();
    const r = await a.actions.resetMastery();
    expect(r.ok).toBe(false);
    expect(a.getSnapshot().masteryFreeResetAvailable).toBe(true);
  });

  it('çift onay: ikinci sıfırlama reddedilir, hak yalnız bir kez tüketilir', async () => {
    const s = useGameStore.getState();
    useGameStore.setState({
      mastery: { ...s.mastery, availablePoints: 0, totalPointsEarned: 3, nodes: { ...s.mastery.nodes, kitchen_speed: 2 } },
    });
    const a = bind();
    expect((await a.actions.resetMastery()).ok).toBe(true);
    const after = a.getSnapshot();
    expect(after.masteryPointsAvailable).toBe(3);
    expect(after.masteryFreeResetAvailable).toBe(false);
    useGameStore.setState({
      mastery: { ...useGameStore.getState().mastery, availablePoints: 0, nodes: { ...useGameStore.getState().mastery.nodes, kitchen_speed: 2 } },
    });
    expect((await a.actions.resetMastery()).ok).toBe(false);
  });

  it('kasa: aynı requestId iki kez çağrılsa anahtar bir kez düşer', async () => {
    const s = useGameStore.getState();
    useGameStore.setState({ collection: { ...s.collection, copperKeys: 2 } });
    const a = bind();
    const r1 = await a.actions.openCrate('copper', 'key', 'tx_1');
    const r2 = await a.actions.openCrate('copper', 'key', 'tx_1');
    expect(r1.ok).toBe(true);
    expect(r2.itemId).toBe(r1.itemId);
    expect(a.getSnapshot().copperKeys).toBe(1);
  });

  it('kapalı bölgede elmas açılışı elmas düşürmez', async () => {
    useGameStore.setState({ diamonds: 100 });
    const a = bind();
    const r = await a.actions.openCrate('copper', 'diamonds', 'tx_2');
    expect(r.ok).toBe(false);
    expect(a.getSnapshot().diamonds).toBe(100);
  });

  describe('teklifçi: rewardKind / boostSec (Sonnet-1 alanları)', () => {
    const baseOffer = {
      offerId: 'of_1',
      rewardCash: 4200,
      spawnedAtSec: 0,
      expiresAtSec: 25,
      watching: false,
    };
    const withOffer = (extra: Record<string, unknown>) => {
      const svc = useGameStore.getState().service;
      useGameStore.setState({
        service: { ...svc, activeTimeSec: 1, activeOffer: { ...baseOffer, ...extra } as never },
      });
    };

    it('türsüz teklif nakit sayılır (eski kayıt/eski store)', () => {
      withOffer({});
      const o = bind().getSnapshot().offerer;
      expect(o).toMatchObject({ visible: true, rewardKind: 'cash', rewardCash: 4200, boostSec: 0, offerId: 'of_1' });
    });

    it('nakit türü açıkça verilirse nakit kalır', () => {
      withOffer({ rewardKind: 'cash', boostSec: 999 });
      expect(bind().getSnapshot().offerer).toMatchObject({ rewardKind: 'cash', rewardCash: 4200, boostSec: 0 });
    });

    it('×2 teklif: sıfır nakit, süre taşınır', () => {
      withOffer({ rewardKind: 'income_boost_x2', rewardCash: 0, boostSec: 7200 });
      expect(bind().getSnapshot().offerer).toMatchObject({
        visible: true,
        rewardKind: 'income_boost_x2',
        rewardCash: 0,
        boostSec: 7200,
      });
    });

    it('×2 teklifte store yanlışlıkla nakit bıraksa da arayüze nakit sızmaz; bozuk süre 0', () => {
      expect(
        offererFromOffer({ ...baseOffer, rewardKind: 'income_boost_x2', boostSec: Number.NaN } as never, 10),
      ).toMatchObject({ rewardCash: 0, boostSec: 0, rewardKind: 'income_boost_x2' });
    });

    it('teklif yoksa görünmez, varsayılan nakit', () => {
      expect(offererFromOffer(null, 0)).toEqual({
        visible: false,
        rewardCash: 0,
        remainingSec: 0,
        offerId: null,
        rewardKind: 'cash',
        boostSec: 0,
      });
    });

    it('acceptOfferer dayanıklı akışa devredilir (akış verilirse store claimOffer çağrılmaz)', async () => {
      withOffer({});
      const acceptOfferer = jest.fn(async () => ({ ok: true }));
      const a = createStoreAdapter(useGameStore, { getNowMs: () => NOW, flows: { acceptOfferer } });
      expect((await a.actions.acceptOfferer('of_1')).ok).toBe(true);
      expect(acceptOfferer).toHaveBeenCalledWith('of_1');
      expect(useGameStore.getState().service.activeOffer).not.toBeNull();
    });
  });
});

describe('tur3StoreAdapter: kasa kurtarma ve tüketim köprüsü', () => {
  beforeEach(() => {
    useGameStore.setState({ ...createInitialGameState(NOW) });
  });

  it('sağlayıcı yoksa: kurtarma null, tüketim true (sessiz hata yok)', async () => {
    const a = bind();
    await expect(a.actions.recoverCrateResult!()).resolves.toBeNull();
    await expect(a.actions.acknowledgeCrate!('x')).resolves.toBe(true);
  });

  it('akışa devredilir ve sonuç aynen taşınır', async () => {
    const outcome = { ok: true as const, requestId: 'tx1', itemId: 'head_susam', alreadyProcessed: true };
    const ack = jest.fn(async () => true);
    const a = createStoreAdapter(useGameStore, {
      getNowMs: () => NOW,
      flows: { recoverCrate: async () => outcome, acknowledgeCrate: ack },
    });
    await expect(a.actions.recoverCrateResult!()).resolves.toBe(outcome);
    await a.actions.acknowledgeCrate!('tx1');
    expect(ack).toHaveBeenCalledWith('tx1');
  });

  it('kurtarma okuması bakiye/sayaç değiştirmez', async () => {
    const a = createStoreAdapter(useGameStore, { getNowMs: () => NOW, flows: { recoverCrate: async () => null } });
    const before = useGameStore.getState().collection;
    await a.actions.recoverCrateResult!();
    expect(useGameStore.getState().collection).toBe(before);
  });
});

describe('tur3StoreAdapter: kalıcı ustalık', () => {
  it('akışa devredilir; ayrıntılı neden taşınır; kayıt başarısızsa ok:false', async () => {
    const a = createStoreAdapter(useGameStore, {
      getNowMs: () => NOW,
      flows: { upgradeMastery: async () => ({ ok: false, reason: 'save_failed', status: 'uncertain' }) },
    });
    await expect(a.actions.upgradeMasteryDurable!('hall_speed' as never)).resolves.toMatchObject({ ok: false, reason: 'save_failed' });
  });
});

it('opens local moves even on the last city or behind a city wave gate', () => {
  for (const cityIndex of [0, 5] as const) {
    const snap = snapshotFromGameState({ ...createInitialGameState(NOW), cityIndex }, NOW);
    expect(buildStandRowsViewModel(snap)).toHaveLength(2);
    expect(buildMoveConfirmViewModel(snap).canMoveToNextCity).toBe(false);
    snap.recipes[1].level = 25;
    snap.recipes[2].level = 25;
    expect(buildMoveConfirmViewModel(snap)).toMatchObject({
      canMoveToNextCity: true, grantsFirstMoveOfflineCap: false, isSixOfSix: false,
      canStartTour2: false, stage: { count: 2, next: 3 },
    });
  }
});
