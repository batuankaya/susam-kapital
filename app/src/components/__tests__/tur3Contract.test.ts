/**
 * Tur 3 arayüz sözleşmesi testleri (NEON-3 kabul ölçütleri, 75 & 79).
 * Arayüzdeki yerel katalog/formüller motor yapılandırmasıyla birebir karşılaştırılır.
 */
import { DEFAULT_CONTENT_CONFIG, FULL_CONTENT_CONFIG } from '../../config/content';
import { COLLECTION_ITEMS as ENGINE_ITEMS } from '../../config/collection';
import { MASTERY_NODES as ENGINE_MASTERY } from '../../config/mastery';
import { WORLD_CITIES } from '../../config/world';
import { getCrateOddsPreview } from '../../engine/collection';
import { getRecipeLevelCost, getRecipeUnlockCost as engineUnlockCost } from '../../engine/economy';
import {
  createBusyHallExampleState,
  createInitialExampleState,
  createSixOfSixExampleState,
} from '../../engine/examples';
import { snapshotFromGameState } from '../tur3StoreAdapter';
import {
  ALL_36_RECIPES,
  buildCrateConfirmViewModel,
  buildMasteryResetViewModel,
  buildMoveConfirmViewModel,
  buildStandRowsViewModel,
  CINI_KEY_DIAMOND_COST,
  COPPER_KEY_DIAMOND_COST,
  COPPER_PITY_THRESHOLD,
  buildTimeWarpConfirmViewModel,
  COLLECTION_ITEMS,
  createSampleSnapshot,
  getRecipeLevelCost as uiLevelCost,
  getRecipeUnlockCost as uiUnlockCost,
  getTur3City,
  SAMPLE_PITY_29_SNAPSHOT,
  SAMPLE_SIX_OF_SIX_SNAPSHOT,
  TUR3_CITIES,
  type RecipeSlot,
  type Tur3Snapshot,
} from '../tur3Contract';
import type { CityIndex, SlotIndex, TourNumber } from '../../store/types';

const NOW = 1_700_000_000_000;

describe('katalog: 36 tarif motor yapılandırmasıyla aynı', () => {
  it('ad, B, açılış tabanı ve ikon anahtarı eşleşir', () => {
    expect(ALL_36_RECIPES).toHaveLength(36);
    for (let c = 0; c < 6; c++) {
      for (let s = 0; s < 6; s++) {
        const ui = TUR3_CITIES[c].recipes[s];
        const eng = WORLD_CITIES[c].recipes[s];
        expect(ui.name).toBe(eng.name);
        expect(ui.baseSaleB).toBe(eng.baseValue);
        expect(ui.baseUnlockCost).toBe(eng.baseUnlockCost);
        expect(ui.iconKey.length).toBeGreaterThan(0);
      }
    }
  });

  it('fiyat eğrisi iki turda da motorla aynı (açılış + seviye)', () => {
    for (const tour of [1, 2] as TourNumber[]) {
      for (let c = 0; c < 6; c++) {
        for (let s = 0; s < 6; s++) {
          const ui = TUR3_CITIES[c].recipes[s];
          expect(uiUnlockCost(ui, c, tour)).toBe(engineUnlockCost(s as SlotIndex, c as CityIndex, tour));
          for (const lv of [1, 5, 10, 24]) {
            expect(uiLevelCost(ui.baseSaleB, lv, c, tour)).toBe(
              getRecipeLevelCost(s as SlotIndex, lv, c as CityIndex, tour),
            );
          }
        }
      }
    }
  });

  it('12 koleksiyon eşyası ve 6 ustalık düğümü motorla aynı', () => {
    expect(COLLECTION_ITEMS).toHaveLength(12);
    for (const eng of ENGINE_ITEMS) {
      const id = eng.id.startsWith('hat_') ? `head_${eng.id.slice(4)}` : eng.id;
      const ui = COLLECTION_ITEMS.find((i) => i.id === id);
      expect(ui).toBeDefined();
      expect(ui?.name).toBe(eng.name);
      expect(ui?.rarity).toBe(eng.rarity);
    }
    expect(ENGINE_MASTERY).toHaveLength(6);
    for (const eng of ENGINE_MASTERY) {
      expect(eng.tierCosts).toEqual([1, 2, 3]);
    }
  });
});

describe('küçük ekran: 36 tarif adı ve fiyatı okunur', () => {
  const tours: TourNumber[] = [1, 2];
  it('her şehirde altı satır ad + fiyat metni taşır ve kısa kalır', () => {
    let rows = 0;
    for (const tour of tours) {
      for (let c = 0; c < 6; c++) {
        const snap = createSampleSnapshot({ cityIndex: c, tour, cash: 0 });
        const vm = buildStandRowsViewModel(snap);
        expect(vm).toHaveLength(6);
        for (const row of vm) {
          rows += 1;
          expect(row.recipe.name.length).toBeGreaterThan(0);
          // iki satıra sığma varsayımı: ad en çok 30 karakter
          expect(row.recipe.name.length).toBeLessThanOrEqual(30);
          expect(row.formattedPrice.length).toBeGreaterThan(0);
          expect(row.formattedPrice.length).toBeLessThanOrEqual(12);
        }
      }
    }
    expect(rows).toBe(72);
  });

  it('ilk tarif Ücretsiz, kilitli satır önceki tarif Sv.10 şartını bildirir', () => {
    const vm = buildStandRowsViewModel(createSampleSnapshot({ cash: 0 }));
    // Örnek durumda 1. tarif Sv.1; 2. kilitli
    expect(vm[0].isLocked).toBe(false);
    expect(vm[1].isLocked).toBe(true);
    expect(vm[1].canUnlockByPrev).toBe(false);
    expect(vm[1].prevRecipeName).toBe(getTur3City(0).recipes[0].name);
  });

  it('tarifler 25 seviyede kesilir (x10 ve MAX)', () => {
    const snap = createSampleSnapshot({
      cash: 1e12,
      buyMode: 'max',
      recipes: {
        1: { slot: 1, level: 20, floorValueV: 0 },
        2: { slot: 2, level: 0, floorValueV: 0 },
        3: { slot: 3, level: 0, floorValueV: 0 },
        4: { slot: 4, level: 0, floorValueV: 0 },
        5: { slot: 5, level: 0, floorValueV: 0 },
        6: { slot: 6, level: 0, floorValueV: 0 },
      },
    });
    expect(buildStandRowsViewModel(snap)[0].buyCount).toBe(5);
    expect(buildStandRowsViewModel({ ...snap, buyMode: 'x10' })[0].buyCount).toBe(5);
  });
});

describe('kasa onayı', () => {
  it('12 tekil oran ve sınıf toplamı gösterilir (bakır, garantisiz)', () => {
    const vm = buildCrateConfirmViewModel(createSampleSnapshot({ copperKeys: 1 }), 'copper', 'key');
    expect(vm.itemRates).toHaveLength(12);
    expect(vm.classSummaries.map((c) => c.formattedSummary)).toEqual([
      '%75 / %18,75',
      '%22 / %5,5',
      '%3 / %0,75',
    ]);
    const sum = vm.itemRates.reduce((a, r) => a + r.probabilityPct, 0);
    expect(sum).toBeCloseTo(100, 6);
    expect(vm.isGuaranteed).toBe(false);
    expect(vm.cost).toBe(1);
    expect(vm.remainingBalance).toBe(0);
  });

  it('çini oranları %40/%10, %45/%11,25, %15/%3,75', () => {
    const vm = buildCrateConfirmViewModel(createSampleSnapshot({ ciniKeys: 1 }), 'cini', 'key');
    expect(vm.classSummaries.map((c) => c.formattedSummary)).toEqual([
      '%40 / %10',
      '%45 / %11,25',
      '%15 / %3,75',
    ]);
    expect(vm.remainingUntilGuarantee).toBeNull();
  });

  it('29 başarısız açılışta garanti oranlarına geçer (%100 / %25)', () => {
    const vm = buildCrateConfirmViewModel(SAMPLE_PITY_29_SNAPSHOT, 'copper', 'key');
    expect(vm.isGuaranteed).toBe(true);
    expect(vm.remainingUntilGuarantee).toBe(1);
    expect(vm.classSummaries.map((c) => c.formattedSummary)).toEqual(['%0 / %0', '%0 / %0', '%100 / %25']);
    expect(vm.itemRates.filter((r) => r.probabilityPct === 25)).toHaveLength(4);
    // 28 iken henüz garanti değil, kalan 2
    const at28 = buildCrateConfirmViewModel({ ...SAMPLE_PITY_29_SNAPSHOT, copperPityCount: 28 }, 'copper', 'key');
    expect(at28.isGuaranteed).toBe(false);
    expect(at28.remainingUntilGuarantee).toBe(2);
  });

  it('tekrar sonucu: yeni / +%25 / +1 elmas', () => {
    const vm = buildCrateConfirmViewModel(SAMPLE_PITY_29_SNAPSHOT, 'copper', 'key');
    const by = (id: string) => vm.itemRates.find((r) => r.item.id === id);
    expect(by('head_susam')?.duplicateOutcome).toBe('convert_1_diamond'); // 3 kopya
    expect(by('pet_marti')?.duplicateOutcome).toBe('upgrade_25pct'); // 2 kopya
    expect(by('apron_bogaz')?.duplicateOutcome).toBe('new');
  });

  it('bakiye: elmas yolunda 20 / 60 elmas düşer, anahtar yolunda 1', () => {
    const snap = createSampleSnapshot({
      diamonds: 100,
      copperKeys: 2,
      regionPolicy: { paidCratesEnabled: true, reason: 'allowed' },
    });
    const d = buildCrateConfirmViewModel(snap, 'copper', 'diamonds');
    expect(d.cost).toBe(20);
    expect(d.remainingBalance).toBe(80);
    expect(d.canConfirm).toBe(true);
    expect(buildCrateConfirmViewModel(snap, 'cini', 'diamonds').remainingBalance).toBe(40);
    expect(buildCrateConfirmViewModel(snap, 'copper', 'key').remainingBalance).toBe(1);
  });

  it('kapalı bölgede elmas onaylanamaz, anahtar yolu açık kalır', () => {
    const snap = createSampleSnapshot({
      diamonds: 500,
      copperKeys: 1,
      regionPolicy: { paidCratesEnabled: false, reason: 'default_off' },
    });
    expect(buildCrateConfirmViewModel(snap, 'copper', 'diamonds').canConfirm).toBe(false);
    expect(buildCrateConfirmViewModel(snap, 'copper', 'diamonds').regionBlocked).toBe(true);
    expect(buildCrateConfirmViewModel(snap, 'copper', 'key').canConfirm).toBe(true);
  });

  it('arayüz oranları motorun getCrateOddsPreview değeriyle aynı', () => {
    for (const pity of [0, 12, 28, 29]) {
      const state = createBusyHallExampleState();
      const withPity = { ...state, collection: { ...state.collection, copperPityCount: pity } };
      const snap = snapshotFromGameState(withPity, NOW);
      for (const crate of ['copper', 'cini'] as const) {
        const eng = getCrateOddsPreview(withPity, crate, withPity.regionDecision, NOW);
        const ui = buildCrateConfirmViewModel(snap, crate, 'key');
        expect(ui.isGuaranteed).toBe(eng.isGuaranteedEpicNow);
        for (const odd of eng.itemOdds) {
          const id = odd.itemId.startsWith('hat_') ? `head_${odd.itemId.slice(4)}` : odd.itemId;
          const row = ui.itemRates.find((r) => r.item.id === id);
          expect(row?.probabilityPct).toBeCloseTo(odd.probability * 100, 8);
        }
        if (crate === 'copper') {
          expect(ui.remainingUntilGuarantee).toBe(eng.openingsUntilGuarantee);
        }
      }
    }
  });
});

describe('ustalık sıfırlama onayı', () => {
  it('boş ağaçta onay kapalı ve hak korunur', () => {
    const vm = buildMasteryResetViewModel(createSampleSnapshot());
    expect(vm.isTreeEmpty).toBe(true);
    expect(vm.canReset).toBe(false);
    expect(vm.freeResetAvailable).toBe(true);
    expect(vm.disabledReason).toMatch(/hakkın korunur/);
  });

  it('harcanan puan ve etki farkı gösterilir', () => {
    const vm = buildMasteryResetViewModel(SAMPLE_SIX_OF_SIX_SNAPSHOT);
    // kitchen_speed 2 kademe (1+2) + kitchen_perfect 1 kademe (1) = 4
    expect(vm.spentPoints).toBe(4);
    expect(vm.canReset).toBe(true);
    expect(vm.effectDiffs.map((d) => d.nodeId)).toEqual(['kitchen_speed', 'kitchen_perfect']);
    expect(vm.effectDiffs[0].beforeLabel).toContain('%16');
  });

  it('kullanılmış hak: onay kapalı', () => {
    const vm = buildMasteryResetViewModel({ ...SAMPLE_SIX_OF_SIX_SNAPSHOT, masteryFreeResetAvailable: false });
    expect(vm.canReset).toBe(false);
    expect(vm.disabledReason).toMatch(/kullanıldı/);
  });
});

describe('taşınma ve ikinci tur', () => {
  it('ilk dalgada 6/6 iken ABD Yakında: taşınma kapalı, serbest servis sürer', () => {
    const vm = buildMoveConfirmViewModel(SAMPLE_SIX_OF_SIX_SNAPSHOT);
    expect(vm.isSixOfSix).toBe(true);
    expect(vm.nextCityLockedByWave).toBe(true);
    expect(vm.canMoveToNextCity).toBe(false);
    expect(vm.canStartTour2).toBe(false);
    expect(vm.nextCity?.shortName).toBeDefined();
  });

  it('tam dalgada 6/6 taşınma açılır, bekleyen çevrimdışı alacak engeller', () => {
    const open = { ...SAMPLE_SIX_OF_SIX_SNAPSHOT, maxPlayableCityIndex: 5 };
    expect(buildMoveConfirmViewModel(open).canMoveToNextCity).toBe(true);
    const blocked = {
      ...open,
      pendingOffline: { claimId: 'x', baseEarned: 5 } as unknown as Tur3Snapshot['pendingOffline'],
    };
    const vm = buildMoveConfirmViewModel(blocked);
    expect(vm.canMoveToNextCity).toBe(false);
    expect(vm.blockedByPendingOffline).toBe(true);
  });

  it('São Paulo 6/6 turu 1: ikinci tur başlatılır; tur 2 finalinde serbest servis', () => {
    const full: Tur3Snapshot = {
      ...SAMPLE_SIX_OF_SIX_SNAPSHOT,
      cityIndex: 5,
      maxPlayableCityIndex: 5,
    };
    expect(buildMoveConfirmViewModel(full).canStartTour2).toBe(true);
    const t2 = buildMoveConfirmViewModel({ ...full, tour: 2 });
    expect(t2.canStartTour2).toBe(false);
    expect(t2.isTour2FinalComplete).toBe(true);
  });

  it('kayıplar: kaybolan bahşiş sayısı ve tutarı gösterilir', () => {
    const vm = buildMoveConfirmViewModel({
      ...SAMPLE_SIX_OF_SIX_SNAPSHOT,
      pendingTips: { count: 3, totalCash: 450, byTable: [] },
    });
    expect(vm.lossLines.join(' ')).toContain('3 bahşiş');
  });
});

describe('zaman atlama onayı', () => {
  it('kilitliyken onay yok; açıkken R tabanlı tutar gösterilir', () => {
    const locked = buildTimeWarpConfirmViewModel(createSampleSnapshot({ diamonds: 100 }), 'time_warp_1h');
    expect(locked.canConfirm).toBe(false);
    const open = buildTimeWarpConfirmViewModel(
      createSampleSnapshot({ diamonds: 100, timeWarpUnlocked: true }),
      'time_warp_1h',
    );
    expect(open.canConfirm).toBe(true);
    expect(open.previewCash).toBeGreaterThan(0);
  });
});

describe('FULL/DEFAULT içerik dalgası sabitleri', () => {
  it('ilk dalga yalnız Türkiye', () => {
    expect(DEFAULT_CONTENT_CONFIG.maxPlayableCityIndex).toBe(0);
    expect(FULL_CONTENT_CONFIG.maxPlayableCityIndex).toBe(5);
  });
  it('örnek durumlar anlık görüntüye çevrilir', () => {
    const snaps = [
      createInitialExampleState(),
      createBusyHallExampleState(),
      createSixOfSixExampleState(),
    ].map((s) => snapshotFromGameState(s, NOW));
    expect(snaps[0].serviceStarted).toBe(false);
    expect(snaps[1].tablesUnlocked).toBe(4);
    expect(snaps[2].completedCitiesInTour).toContain(0);
    for (let i = 1 as RecipeSlot; i <= 6; i = (i + 1) as RecipeSlot) {
      expect(snaps[2].recipes[i].level).toBe(25);
    }
  });
});

describe('kasa oranları config/collection.ts verisinden türetilir', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cfg = require('../../config/collection') as typeof import('../../config/collection');

  it('bakır/çini sınıf oranı, bedel ve garanti eşiği config ile aynı', () => {
    expect(COPPER_PITY_THRESHOLD).toBe(cfg.COPPER_PITY_GUARANTEE_AT);
    expect(COPPER_KEY_DIAMOND_COST).toBe(cfg.CRATE_CONFIGS.copper.diamondCost);
    expect(CINI_KEY_DIAMOND_COST).toBe(cfg.CRATE_CONFIGS.cini.diamondCost);
    for (const type of ['copper', 'cini'] as const) {
      const vm = buildCrateConfirmViewModel(createSampleSnapshot({ copperPityCount: 0 }), type, 'key');
      const rates = cfg.CRATE_CONFIGS[type].rarityRates;
      for (const row of vm.classSummaries) {
        expect(row.classTotalPct).toBeCloseTo(rates[row.rarity] * 100, 6);
      }
      const sum = vm.itemRates.reduce((n, r) => n + r.probabilityPct, 0);
      expect(sum).toBeCloseTo(100, 6);
      expect(vm.itemRates).toHaveLength(12);
    }
  });

  it('garantili (29) bakır oranı config tablosundan: %100 epik', () => {
    const vm = buildCrateConfirmViewModel(createSampleSnapshot({ copperPityCount: 29 }), 'copper', 'key');
    expect(vm.isGuaranteed).toBe(true);
    for (const row of vm.classSummaries) {
      expect(row.classTotalPct).toBeCloseTo(cfg.GUARANTEED_COPPER_RARITY_RATES[row.rarity] * 100, 6);
    }
  });

  it('20/60 elmas: ödeme sonrası bakiye önce/sonra tam sayı', () => {
    const c = buildCrateConfirmViewModel(createSampleSnapshot({ diamonds: 1250, regionPolicy: { paidCratesEnabled: true, reason: null } as never }), 'copper', 'diamonds');
    expect([c.cost, c.currentBalance, c.remainingBalance]).toEqual([20, 1250, 1230]);
    const k = buildCrateConfirmViewModel(createSampleSnapshot({ diamonds: 1250, regionPolicy: { paidCratesEnabled: true, reason: null } as never }), 'cini', 'diamonds');
    expect([k.cost, k.remainingBalance]).toEqual([60, 1190]);
  });
});
