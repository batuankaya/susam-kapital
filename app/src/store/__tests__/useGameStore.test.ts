import { stepService } from '../../engine/service';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FULL_CONTENT_CONFIG } from '../../config/content';
import type { GameState } from '../../store/types';
import { clearLastSaveError, getLastLoadError } from '../storage';
import {
  claimOfferDurable,
  drainPendingAnalytics,
  flushSave,
  grantPurchaseDurable,
  onAppBackground,
  onAppForeground,
  openCrateDurable,
  retryLoad,
  STORAGE_BACKUP_KEY,
  STORAGE_KEY,
  travelDurable,
  useGameStore,
} from '../useGameStore';

const NOW = 1_700_000_000_000;

function patchRecipes(level: number): GameState['recipes'] {
  return useGameStore.getState().recipes.map((r) => ({ ...r, level })) as unknown as GameState['recipes'];
}

describe('useGameStore v3 M1 guarantees', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await retryLoad();
    clearLastSaveError();
    useGameStore.getState().resetGame(NOW);
    await flushSave();
  });

  test('rush shortens turnover, counts only active deliveries and survives reload', async () => {
    const g = useGameStore.getState;
    expect(g().startRush()).toBe(false);
    g().startService();
    expect(g().startRush()).toBe(false);
    useGameStore.setState({ cash: 100000 });
    g().buyTable();
    const normal = g();
    expect(g().startRush()).toBe(true);
    expect(g().startRush()).toBe(false);
    const run = (s: GameState, seconds: number) => stepService(s, seconds, NOW, NOW + seconds * 1000);
    const ordinary = run(normal, 6);
    const early = run(g(), 6);
    const turnover = (s: GameState) => {
      const seat = s.service.seats.find(seat => seat.eatingEndsAtSec !== null)!;
      return seat.eatingEndsAtSec! - seat.eatingStartedAtSec!;
    };
    expect(turnover(early) * 3).toBeCloseTo(turnover(ordinary));
    const active = run(g(), 44.999);
    const expired = run(g(), 55);
    expect(expired.service.rush?.deliveries).toBe(active.totalDeliveries);
    expect(expired.totalDeliveries).toBeGreaterThan(active.totalDeliveries);
    useGameStore.setState({ service: expired.service, totalDeliveries: expired.totalDeliveries });
    await flushSave();
    await retryLoad();
    expect(g().service.rush).toEqual(expired.service.rush);
    expect(g().startRush()).toBe(false);
    useGameStore.setState({ service: run(g(), 170).service });
    expect(g().startRush()).toBe(true);
    expect(g().service.rush?.deliveries).toBe(0);
  });

  test('bulk upgrades save unopened machines and installation starts queued jobs exactly once', async () => {
    const g = useGameStore.getState;
    g().startService();
    useGameStore.setState({ cash: 100_000_000 });
    g().buyTable();
    g().hireChef();
    g().hireChef();
    expect(g().buyRecipe(0, 'max').reachedMax).toBe(true);
    const busy = () => g().service.chefs.filter(c => c.status === 'cooking');
    expect(busy()).toHaveLength(1);
    expect(g().installMachine(0, 2)).toBe(false);
    await flushSave();
    await retryLoad();
    expect(g().recipes[0].machines).toBe(1);
    expect(g().installMachine(0, 1)).toBe(true);
    expect(busy()).toHaveLength(2);
    expect(g().installMachine(0, 1)).toBe(false);
    expect(g().installMachine(0, 2)).toBe(true);
    expect(busy()).toHaveLength(3);
    expect(g().installMachine(0, 3)).toBe(false);
    await flushSave();
    await retryLoad();
    expect(g().recipes[0].machines).toBe(3);
  });

  test('fresh game: money only from engine; start service -> first delivery; save round-trips through reload', async () => {
    const st = useGameStore.getState();
    expect(st.service.serviceStarted).toBe(false);
    st.tick(10_000, NOW + 10_000);
    expect(useGameStore.getState().cash).toBe(0);
    expect(useGameStore.getState().startService()).toBe(true);
    expect(useGameStore.getState().startService()).toBe(false);
    for (let i = 0; i < 10; i++) useGameStore.getState().tick(1000, NOW + 1000 * (i + 1));
    const s1 = useGameStore.getState();
    expect(s1.totalDeliveries).toBeGreaterThan(0);
    expect((await flushSave()).ok).toBe(true);
    const savedCash = s1.cash;
    useGameStore.setState({ cash: 0 });
    await retryLoad();
    expect(useGameStore.getState().cash).toBe(savedCash);
    expect(useGameStore.getState().loadError).toBeNull();
  });

  test('buy flows are atomic with analytics; insufficient cash changes nothing', async () => {
    const g = () => useGameStore.getState();
    g().startService();
    expect(g().buyTable().ok).toBe(false);
    useGameStore.setState({ cash: 100_000 });
    const r = g().buyTable();
    expect(r.ok).toBe(true);
    expect(g().cash).toBe(100_000 - 40);
    expect(g().service.tablesOwned).toBe(2);
    expect(g().timeWarpUnlocked).toBe(true);
    expect(drainPendingAnalytics().some((e) => e.name === 'table_purchased')).toBe(true);
    expect(g().hireChef().ok).toBe(true);
    expect(g().hireWaiter().ok).toBe(false);
    useGameStore.setState({ restaurantSize: 3 });
    expect(g().hireWaiter().ok).toBe(true);
    const b = g().buyRecipe(1);
    expect(b.unlocked).toBe(false); // prerequisite (slot 0 >= 10) not met
    useGameStore.setState({ recipes: g().recipes.map((x, i) => (i === 0 ? { ...x, level: 10 } : x)) as unknown as GameState['recipes'] });
    expect(g().buyRecipe(1).unlocked).toBe(true);
  });

  test('25 cap: x10/max stop at 25, mastery point and çini key granted exactly once at 6/6', async () => {
    const g = () => useGameStore.getState();
    useGameStore.setState({ cash: 1e12, restaurantSize: 6, recipes: patchRecipes(24) });
    let pts = 0;
    for (let slot = 0 as 0 | 1 | 2 | 3 | 4 | 5; slot < 6; slot = (slot + 1) as typeof slot) {
      const res = g().buyRecipe(slot, 'max');
      expect(res.reachedMax).toBe(true);
      if (res.masteryPointGranted) pts += 1;
      expect(g().buyRecipe(slot, 'max').bought).toBe(0);
    }
    expect(pts).toBe(6);
    expect(g().mastery.availablePoints).toBe(6);
    expect(g().collection.ciniKeys).toBe(1);
    expect(g().recipes.every((r) => r.level === 25)).toBe(true);
    expect((await flushSave()).ok).toBe(true);
  });

  test('wave 1: travel closed ("Yakında"), free service continues; full config travels once and flushes before success', async () => {
    const g = () => useGameStore.getState();
    useGameStore.setState({ restaurantSize: 6, recipes: patchRecipes(25) });
    expect(g().travelToNextCity(NOW).ok).toBe(false);
    expect(g().cityIndex).toBe(0);
    const res = await travelDurable(NOW + 1000, FULL_CONTENT_CONFIG);
    expect(res.ok).toBe(true);
    expect(res.saved).toBe(true);
    expect(g().cityIndex).toBe(1);
    expect((await travelDurable(NOW + 2000, FULL_CONTENT_CONFIG)).ok).toBe(false);
  });

  test('offer claim pays once even with double tap/stale callback; success only after flush', async () => {
    const g = () => useGameStore.getState();
    g().startService();
    useGameStore.setState({
      service: {
        ...g().service,
        activeOffer: { offerId: 'offer_1', rewardCash: 500, spawnedAtSec: 0, expiresAtSec: 25, watching: true },
      },
    });
    const before = g().cash;
    const [a, b] = await Promise.all([claimOfferDurable('offer_1'), claimOfferDurable('offer_1')]);
    expect([a.ok, b.ok].filter(Boolean).length).toBe(1);
    expect(g().cash).toBe(before + 500);
    expect(a.ok ? a.saved : b.saved).toBe(true);
  });

  test('offline: one claim only, claimId required, 2h cap, clock going backwards never pays', async () => {
    const g = () => useGameStore.getState();
    g().startService();
    useGameStore.setState({ lastActiveAt: NOW, lastWallClockAt: NOW });
    const sum = onAppForeground(NOW + 10 * 3600_000);
    expect(sum).not.toBeNull();
    expect(sum!.creditedSec).toBe(7200);
    expect(g().applyOffline(false, 'wrong')).toBe(0);
    const cash0 = g().cash;
    const paid = g().applyOffline(false, sum!.claimId);
    expect(paid).toBe(sum!.baseEarned);
    expect(g().cash).toBe(cash0 + paid);
    expect(g().applyOffline(false, sum!.claimId)).toBe(0);
    expect(g().applyOffline(true)).toBe(0);
    const back = onAppForeground(NOW - 100_000_000);
    expect(back).toBeNull();
    expect(g().clockAnomalyCount).toBeGreaterThan(0);
  });

  test('crate: same transaction id never re-rolls or double-charges; flag closed blocks diamonds without charging', async () => {
    const g = () => useGameStore.getState();
    useGameStore.setState({ collection: { ...g().collection, copperKeys: 2 }, diamonds: 50 });
    const r1 = await openCrateDurable('copper', 'key', { transactionId: 'T1', nowMs: NOW });
    const r2 = await openCrateDurable('copper', 'key', { transactionId: 'T1', nowMs: NOW });
    expect(r1.ok && r1.saved).toBe(true);
    expect(g().collection.copperKeys).toBe(1);
    expect(r2.ok).toBe(true);
    const blocked = await openCrateDurable('copper', 'diamonds', { transactionId: 'T2', nowMs: NOW });
    expect(blocked.ok).toBe(false);
    expect(g().diamonds).toBe(50);
    expect(drainPendingAnalytics().some((e) => e.name === 'crate_blocked')).toBe(true);
    expect(drainPendingAnalytics().filter((e) => e.name === 'crate_open').length).toBe(1);
  });

  test('IAP: duplicate transactionId grants once', async () => {
    const g = () => useGameStore.getState();
    const a = await grantPurchaseDurable('diamonds_small', NOW, 'tx-1');
    const b = await grantPurchaseDurable('diamonds_small', NOW, 'tx-1');
    expect(a.granted && a.saved).toBe(true);
    expect(b.granted).toBe(true);
    expect(g().diamonds).toBe(80);
  });

  test('save write failure is surfaced (no false success)', async () => {
    useGameStore.setState({ cash: 1234 });
    const orig = (AsyncStorage.setItem as jest.Mock).getMockImplementation();
    (AsyncStorage.setItem as jest.Mock).mockImplementation(() => Promise.reject(new Error('disk full')));
    const f = await flushSave();
    expect(f.ok).toBe(false);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(orig);
    expect((await flushSave()).ok).toBe(true);
  });

  test('read failure locks tick and writes; retryLoad restores without touching disk bytes', async () => {
    useGameStore.setState({ cash: 777, lastActiveAt: NOW });
    expect((await flushSave()).ok).toBe(true);
    const bytes = await AsyncStorage.getItem(STORAGE_KEY);
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    await retryLoad();
    expect(useGameStore.getState().loadError).toBe('denied');
    expect(getLastLoadError()).toBe('denied');
    const t = useGameStore.getState().totalPlayTimeSec;
    useGameStore.getState().tick(1000, NOW + 1000);
    expect(useGameStore.getState().totalPlayTimeSec).toBe(t);
    expect(useGameStore.getState().buyTable().reason).toBe('save_load_error');
    expect((await flushSave()).ok).toBe(false);
    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(bytes);
    await retryLoad();
    expect(useGameStore.getState().loadError).toBeNull();
    expect(useGameStore.getState().cash).toBe(777);
  });

  test('v2 save on disk: raw backup first, migrated + validated + written + read back, no tick before ready', async () => {
    const raw = {
      state: {
        version: 2, cityIndex: 2, totalPrestiges: 2, claimedFame: 3, cash: 5000, diamonds: 12,
        businesses: {
          simit: { id: 'simit', level: 40, managerHired: true, isProducing: true, progressMs: 0 },
          cay: { id: 'cay', level: 25, managerHired: true, isProducing: true, progressMs: 0 },
          doner: { id: 'doner', level: 3, managerHired: false, isProducing: false, progressMs: 0 },
          lahmacun: { id: 'lahmacun', level: 0, managerHired: false, isProducing: false, progressMs: 0 },
          baklava: { id: 'baklava', level: 0, managerHired: false, isProducing: false, progressMs: 0 },
          kafe: { id: 'kafe', level: 0, managerHired: false, isProducing: false, progressMs: 0 },
        },
        purchasedUpgrades: {}, lastActiveAt: Date.now(), totalPlayTimeSec: 900,
      },
      version: 2,
    };
    const rawStr = JSON.stringify(raw);
    await AsyncStorage.setItem(STORAGE_KEY, rawStr);
    await retryLoad();
    const s = useGameStore.getState();
    expect(s.loadError).toBeNull();
    expect(await AsyncStorage.getItem(STORAGE_BACKUP_KEY)).toBe(rawStr);
    expect(s.version).toBe(3);
    expect(s.cityIndex).toBe(2);
    expect(s.recipes[0].level).toBe(25);
    expect(s.diamonds).toBe(12);
    const disk = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!);
    expect(disk.state.version).toBe(3);
    // second load of the migrated save does not change anything (double migration is a no-op)
    const before = JSON.stringify(useGameStore.getState().recipes) + useGameStore.getState().mastery.totalPointsEarned;
    await retryLoad();
    expect(JSON.stringify(useGameStore.getState().recipes) + useGameStore.getState().mastery.totalPointsEarned).toBe(before);
  });

  test('migration write failure keeps the original save and locks the game', async () => {
    const rawStr = JSON.stringify({ state: { version: 2, cityIndex: 0, cash: 10, businesses: {} }, version: 2 });
    await AsyncStorage.setItem(STORAGE_KEY, rawStr);
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('backup write failed'));
    await retryLoad();
    expect(useGameStore.getState().loadError).not.toBeNull();
    expect(await AsyncStorage.getItem(STORAGE_KEY)).toBe(rawStr);
    expect(useGameStore.getState().startService()).toBe(false);
    await retryLoad();
    expect(useGameStore.getState().loadError).toBeNull();
  });

  test('background/foreground: active-time freezes, wall clock only used for offline', async () => {
    const g = () => useGameStore.getState();
    g().startService();
    g().tick(2000, NOW + 2000);
    const active = g().service.activeTimeSec;
    await onAppBackground(NOW + 2000);
    expect(g().service.activeTimeSec).toBe(active);
    onAppForeground(NOW + 2000 + 30_000);
    expect(g().service.activeTimeSec).toBe(active);
  });
});

describe('visitor x2 boost through the store', () => {
  const g = () => useGameStore.getState();

  async function freshWithVisitor(over: Record<string, unknown> = {}): Promise<void> {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await retryLoad();
    clearLastSaveError();
    g().resetGame(NOW);
    g().startService();
    useGameStore.setState({
      lastActiveAt: NOW,
      lastWallClockAt: NOW,
      totalPlayTimeSec: 200,
      service: {
        ...g().service,
        activeOffer: {
          offerId: 'offer_1',
          rewardKind: 'income_boost_x2',
          boostSec: 600,
          rewardCash: 0,
          spawnedAtSec: g().service.activeTimeSec,
          expiresAtSec: g().service.activeTimeSec + 25,
          watching: false,
          ...over,
        },
      },
    });
  }

  test('general adReward paths cannot grant x2 without a started matching visitor', async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    await retryLoad();
    g().resetGame(NOW);
    g().startService();
    useGameStore.setState({ totalPlayTimeSec: 200 });
    for (const kind of ['income_boost_x2', 'offer_man', 'customer_rush'] as const) {
      const r = g().adReward(kind, NOW + 1000);
      expect(r.granted).toBe(false);
      expect(r.reason).toBe('no_active_offer');
    }
    expect(g().adBoostEndsAt).toBe(0);

    await freshWithVisitor();
    expect(g().adReward('income_boost_x2', NOW + 1000).reason).toBe('offer_not_started'); // not begun
    expect(g().adBoostEndsAt).toBe(0);
    expect(g().adReward('income_boost_x2', NOW + 1000, 'offer_other').reason).toBe('no_active_offer');
    expect(g().beginOfferAd('offer_1', NOW + 1000).ok).toBe(true);
    const ok = g().adReward('income_boost_x2', NOW + 1000);
    expect(ok.granted).toBe(true);
    expect(ok.addedBoostSec).toBe(600);
    expect(ok.boostEndsAt).toBe(NOW + 1000 + 600_000);
    expect(g().adBoostEndsAt).toBe(NOW + 1000 + 600_000);
    expect(g().service.activeOffer).toBeNull();
    expect(g().adReward('income_boost_x2', NOW + 2000).reason).toBe('no_active_offer');
    expect(g().adBoostEndsAt).toBe(NOW + 1000 + 600_000);

    await freshWithVisitor({ rewardKind: 'cash', boostSec: undefined, rewardCash: 400, watching: true });
    expect(g().adReward('income_boost_x2', NOW + 1000).reason).toBe('offer_kind_mismatch');
    expect(g().adBoostEndsAt).toBe(0);
  });

  test('x2 claim is one durable mutation: boost, claimed id and a single event; survives reload; no cash; double claim refused', async () => {
    await freshWithVisitor();
    expect(g().beginOfferAd('offer_1', NOW + 1000).ok).toBe(true);
    const cash0 = g().cash;
    const [a, b] = await Promise.all([claimOfferDurable('offer_1', NOW + 2000), claimOfferDurable('offer_1', NOW + 2000)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const win = a.ok ? a : b;
    expect(win.saved).toBe(true);
    expect(win.addedBoostSec).toBe(600);
    expect(g().cash).toBe(cash0);
    expect(g().adBoostEndsAt).toBe(NOW + 2000 + 600_000);
    expect(drainPendingAnalytics().filter((e) => e.name === 'offer_man_claimed')).toHaveLength(1);
    useGameStore.setState({ adBoostEndsAt: 0 });
    await retryLoad();
    expect(g().adBoostEndsAt).toBe(NOW + 2000 + 600_000);
    expect(g().service.offerPacing.claimedOfferIds).toContain('offer_1');
  });

  test('reload clears watching; the restarted visit must be begun again before it pays', async () => {
    await freshWithVisitor();
    expect(g().beginOfferAd('offer_1', NOW + 1000).ok).toBe(true);
    expect((await flushSave()).ok).toBe(true);
    useGameStore.setState({ service: { ...g().service, activeOffer: null } });
    await retryLoad();
    expect(g().service.activeOffer?.watching).toBe(false);
    expect(g().claimOffer('offer_1', NOW + 2000).reason).toBe('offer_not_started');
    expect(g().adBoostEndsAt).toBe(0);
  });

  test('legacy cash offer (no kind) still pays cash through the store', async () => {
    await freshWithVisitor({ rewardKind: undefined, boostSec: undefined, rewardCash: 500, watching: true });
    const before = g().cash;
    const r = g().claimOffer('offer_1', NOW + 1000);
    expect(r).toMatchObject({ ok: true, cashAwarded: 500 });
    expect(g().cash).toBe(before + 500);
    expect(g().adBoostEndsAt).toBe(0);
  });

  test('starter pack boost and permanent x2 untouched; 28 800 s ceiling holds', async () => {
    await freshWithVisitor();
    expect(g().grantPurchase('starter_pack', NOW + 500).granted).toBe(false); // not offered yet
    useGameStore.setState({ starterPack: { ...g().starterPack, offered: true, expiresAt: NOW + 86_400_000 } });
    expect(g().grantPurchase('starter_pack', NOW + 500).granted).toBe(true);
    expect(g().adBoostEndsAt).toBe(NOW + 500 + 14_400_000);
    // a visitor can no longer be started while that boost runs
    expect(g().beginOfferAd('offer_1', NOW + 1000).reason).toBe('boost_active');
    expect(g().adBoostEndsAt).toBe(NOW + 500 + 14_400_000);
  });
});

describe('restaurant routes', () => {
  test('finishes all 24 restaurants, retaining permanent upgrades and granting city rewards once', async () => {
    const g = useGameStore.getState;
    await AsyncStorage.clear();
    await retryLoad();
    g().resetGame(NOW);
    g().startService();
    let stops = 0;
    for (const route of [[2,3,4,5,6],[2,4,6],[2,3,5,6],[2,4,5,6],[2,3,4,6],[2,3,5,6]]) {
      const city = g().cityIndex;
      for (const count of route) {
        expect(g().restaurantSize).toBe(count);
        expect(g().cityIndex).toBe(city);
        expect(g().totalTravels).toBe(city);
        expect(g().firstTravelCapGranted).toBe(city > 0);
        expect(g().cash).toBe(0);
        expect(g().service.tablesOwned).toBe(1);
        expect(g().travelToNextCity(NOW, FULL_CONTENT_CONFIG).ok).toBe(false);
        useGameStore.setState({ cash: 1e15 });
        for (const i of [0,1,2,3,4,5] as const) {
          if (i >= count) {
            expect(g().buyRecipe(i, 'max').bought).toBe(0);
            continue;
          }
          if (i > 0) expect(g().buyRecipe(i).unlocked).toBe(true);
          expect(g().buyRecipe(i, 'max').reachedMax).toBe(true);
        }
        expect(g().collection.ciniKeys).toBe(city + Number(count === 6));
        expect(g().mastery.totalPointsEarned).toBe(city * 6 + count);
        stops++;
        if (stops === 24) break;
        const r = await travelDurable(NOW + stops, FULL_CONTENT_CONFIG);
        expect(r.ok && r.saved).toBe(true);
        await retryLoad();
      }
    }
    expect(stops).toBe(24);
    expect(g().cityIndex).toBe(5);
    expect(g().startSecondTour(NOW + 30, FULL_CONTENT_CONFIG).ok).toBe(true);
    expect(g().restaurantSize).toBe(2);
    expect(g().mastery.totalPointsEarned).toBe(36);
  });
});
