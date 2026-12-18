# Susam Kapital · Tur 3 (v3) Engine & Store API Sözleşmesi

Bu belge Neon-1 (`app/src/{engine,store,config}`) tarafından yayımlanan bağlayıcı **v3 sözleşmesidir**.
Neon-2 (`src/room`), Neon-3 (`src/{screens,components}`) ve Neon-4 (`App.tsx`, `src/{hooks,services}`) bu tipleri, seçicileri ve komutları doğrudan kullanır.

> **Temel Güvenceler**
> - Tüm nakit, teslimat, bahşiş, kasa, ustalık ve taşınma mutasyonları **yalnız motorda / store aksiyonlarında** gerçekleşir. Animasyon, kare hızı veya yeniden çizim gelir üretemez.
> - Tüm oda ve aktif servis zaman damgaları arka planda donan **`activeTimeSec`** (saniye) üzerindendir. Kare atlayınca oda görünümü motor zaman damgalarına (`stageStartedAtSec`, `stageEndsAtSec`, `expiresAtSec`) döner.
> - İlk dalga sınırı **`ContentWaveConfig`** (`DEFAULT_CONTENT_CONFIG` = yalnız Türkiye `cityIndex: 0`, `maxPlayableTour: 1`) ile uygulanır. İleri konumdaki eski kayıt sıfırlanmaz; kendi menüsü ve `roomTheme: 'shared_fallback'` ile açılır.
> - Ücretli (elmas) kasa erişimi varsayılan **kapalıdır** (`DEFAULT_REGION_DECISION.paidCratesEnabled === false`); oyun şehri mağaza bölgesi belirlemez.

### Sözleşme değişiklikleri (Sonnet-1, v3.2 · ziyaretçi ×2 desteği)
- **Ziyaretçi türü**: `OfferManState` ve `RoomOfferManView` içinde `rewardKind?: 'cash' | 'income_boost_x2'`, `boostSec?: number`. Türsüz eski teklif nakittir. ×2 teklifte `rewardCash = 0`, `boostSec = 600`. `RoomOfferManView.tappable?` yalnız `!watching` ve ilk 23 aktif sn iken `true`.
- **Üretim**: aynı kapıda tek ziyaretçi. İlk 60 aktif sn sessiz; ilk uygun an >= 90 aktif sn ve >= 5 teslim; iki ziyaret arası >= 300; oturumda 3, kayıt gününde 6 (ortak). Reklam hazır (`offerAdReady`) veya `removeAds` şart. İlk uygun gösterimde ve son ×2 gösteriminden >= 600 aktif sn sonra, süreli destek (`adBoostEndsAt`) etkin değilse ×2; aksi halde eski `floor(90 × permanentR)` nakit. Sıfır nakit, dolu kota veya hazır olmayan reklam ziyaretçi/sayaç üretmez. `offerPacing.lastBoostShownAtSec` ayrı, kalıcı, eski kayıtta `null`; şehir geçişi/reload sıfırlamaz. Günlük sayaç yalnız takvim tarihi ileri gidince sıfırlanır (geri giden saat sıfırlamaz).
- **Süre**: geliş 2, bekleme 21, ayrılış 2 aktif sn (`expiresAtSec = spawnedAtSec + 25`). Başlatma yalnız ilk 23 sn (`OFFER_TAPPABLE_SEC`). İzleme (`watching`) sonradan süre dolsa da tamamlanır. Yüklemede `watching` temizlenir (hem diske yazarken hem `sanitize`).
- **Akış**: `beginOfferAd(offerId, nowMs?)` -> doğrulanmış reklam -> `claimOffer(offerId, nowMs?)`. Başlatılmamış teklifte claim `offer_not_started`. `begin` reddi: `offer_expired` (23 sn sonrası), `ad_not_ready`, `boost_active` (×2 teklif, destek etkin). Çift `begin` idempotent. `cancelOfferAd` ve `dismissOffer` ödemez.
- **×2 tahsili** tek mutasyonda: `adBoostEndsAt = max(nowMs, lastActiveAt) + 600 sn`, `claimedOfferIds`, `offer_man_claimed` olayı; nakit yok. `OfferActionResult.addedBoostSec` (600) ve `boostEndsAt` (ms) döner. Tahsil anında destek etkinse `boost_active` ve durum değişmez (yığma/kısaltma/geçersiz kılma yok). Aynı kimlikten hem nakit hem süre çıkmaz.
- **Genel yollar**: `adReward('income_boost_x2' | 'offer_man' | 'customer_rush', nowMs?, claimId?)` yalnız etkin ve başlatılmış ziyaretçiyi tahsil eder (`no_active_offer`, `offer_not_started`, `offer_kind_mismatch`). Eski HUD'dan ×2 ek süresi yoktur.
- **Süre sabitleri**: `AD_BOOST_ADD_SEC = 600` (eski 7.200 değişti), `AD_BOOST_MAX_SEC = 28.800` ortak tavan, başlangıç paketi 14.400 sn, kalıcı ×2, çevrimdışı bonus ve elmasla zaman atlama aynı. Süreli destek servis hızını değiştirmez, yalnız teslim nakdini ×2 yapar.

### Sözleşme değişiklikleri (Sonnet-1, v3.1)
- `SeatState.eatenRecipeId?: RecipeId | null`, `SeatState.eatenIsPerfect?: boolean`: teslimde yazılır, yeni sipariş doğana kadar korunur. `RoomSeatView.recipeId / recipeIconKey / isPerfect` yemek sırasında (`orderId === null`) bunlardan dolar.
- `RoomTableTipGroup.tips: { id; amount; expiresAtSec }[]` eklendi (her bahşişin kendi bitişi; `tipIds` ile aynı sıra).
- `room.priority.eligibleOrderIds` her zaman doldurulur (başı hariç sıradaki pişmemiş siparişler, bekleme/öncelik aktifse `[]`).
- `getTabBadges(state, nowMs?)` (engine/economy.ts): `{ courtyard, world, collection, shop, worldCount, collectionCount }`; world = harcanmamış ustalık puanı > 0, collection = bakır+çini anahtar > 0.
- Göç kapısı: yetkili kapı **store**'dur (`store/storage.ts` guardedPersistStorage: ham yedek -> sanitize/migrate -> validateV3State -> sıralı yaz -> geri oku; başarısızlıkta `loadError` + tick/yazma kilidi, `retryLoad()` ile açılır). Servis katmanı migrator'ı zorunlu değildir.
- `MasteryResetPreview.reason` artık `'save_load_error'` da olabilir.

---

## 1. Kimlikler ve Aktif Zaman Sözleşmesi (`src/store/types.ts`)

| Kavram | Format / Tip | Açıklama |
|---|---|---|
| Konum | `CityIndex = 0 \| 1 \| 2 \| 3 \| 4 \| 5` | 0: İstanbul · 1: New York · 2: Osaka · 3: Berlin · 4: Madrid · 5: São Paulo |
| Tur | `TourNumber = 1 \| 2` | Tur 1 ustalık kazandırır (maks 36). Tur 2 fiyat ×2, pişirme/taşıma ×1,15 |
| Tarif | `RecipeId = "<cityIndex>:<slotIndex>"` | Örn. `'0:0'` (Simit), `'0:5'` (İskender kebap), `'5:5'` (Feijoada) |
| Koltuk | `seatId = "t<0..3>_s<0..1>"` | 4 masa × 2 koltuk = 8 bağımsız koltuk (`t0_s0`..`t3_s1`) |
| Şef / Garson | `'chef_0'..'chef_3'`, `'waiter_0'..'waiter_3'` | `hireOrder: 1..4` otomatik görünüş varyasyonunu belirler |
| Sipariş | `orderId = "ord_<seq>"` | `seq` monotonik artan tam sayı; eşitlikte küçük `seq` önce |
| Bahşiş | `tipId = "tip_<seq>"` | Her 5. gerçek teslimde masaya düşer, `12` aktif sn yaşar |
| Teklifçi | `offerId = "offer_<seq>"` | `25` aktif sn bekler; `watching: true` iken süre dolsa da tamamlanabilir |
| Giysi katmanı | `atlasPart = 'susam' \| 'lale' \| 'bogaz'` | Manifest anahtarı `<role>.<slot>.<part>` (örn. `waiter.apron.lale`) |
| Pet | `atlasKey = 'serce' \| 'tekir' \| 'marti'` | Takılı pet `waiter_0`'ı geriden izler |
| Aktif zaman | `activeTimeSec: number` | Yalnız `tick(dtMs)` ile ilerler, arka planda donar |
| Duvar saati | `nowMs: number` | Yalnız çevrimdışı kazanç, reklam ×2 bitişi, Starter Pack ve bölge karar süresi için |

---

## 2. Oda Görünümü (`RoomView` — Neon-2 Sözleşmesi)

`selectRoomView(state, nowMs?, contentConfig?)` saf seçicisi `RoomView` döndürür:

```ts
export interface RoomView {
  activeTimeSec: number;
  tour: 1 | 2;
  cityIndex: 0 | 1 | 2 | 3 | 4 | 5;
  roomTheme: 'kadikoy' | 'brooklyn' | 'namba' | 'kreuzberg' | 'la_latina' | 'bixiga' | 'shared_fallback';
  usesFallbackRoom: boolean;
  localTrimTheme: RoomThemeId;
  serviceStarted: boolean;
  needsStartCta: boolean;
  recipes: readonly [RoomRecipeSlotView, ...6]; // unlocked, maxed, iconKey, level
  tables: readonly [RoomTableView, ...4];       // 2 seats + table-merged tipGroup
  chefs: RoomChefView[];                        // shared pool, parallel cook, progress [0..1]
  waiters: RoomWaiterView[];                    // idle / carrying / returning, single plate
  pet: RoomPetView | null;                      // follows 'waiter_0'
  readyShelf: RoomReadyPlateView[];             // plates waiting on counter shelf
  priority: {
    activeOrderId: string | null;
    cooldownRemainingSec: number;
    cooldownEndsAtSec: number;
    canPrioritizeAny: boolean;
    eligibleOrderIds: string[];                 // queued orders excluding head (len >= 2)
  };
  offerMan: RoomOfferManView | null;            // arriving (0..2s) / waving (2..23s) / leaving (23..25s)
}
```

### Neon-2 Etkileşim Kuralları
- **İlk açılış CTA**: `room.needsStartCta === true` iken "Servisi başlat" çağrısı `useGameStore.getState().startService()` çağırır.
- **Öncelik ("Öne al")**: Yalnız `seat.canPrioritize === true` (yani `room.priority.eligibleOrderIds.includes(seat.orderId)`) iken göster; dokununca `prioritizeOrder(seat.orderId)` çağır.
- **Bahşiş toplama**: `table.tipGroup !== null` ise masa başına **tek** dokunma hedefi çiz; dokununca `collectTips(table.tableIndex, table.tipGroup.tipIds)` ilet.
- **Teklifçi**: `room.offerMan !== null` ise kapıda göster; dokununca onay penceresi aç, reklam başlamadan `beginOfferAd(offerId)`, iptalde `cancelOfferAd(offerId)`, "Geç"te `dismissOffer(offerId)`, ödül onayında `claimOffer(offerId)` çağır.

---

## 3. Ortak Seçiciler (`src/engine/selectors.ts` — Neon-2 / Neon-3 / Neon-4)

```ts
export function selectRoomView(state: GameState, nowMs?: number, contentConfig?: ContentWaveConfig): RoomView;
export function selectHudView(state: GameState, nowMs?: number): HudView;
export function selectStandsView(state: GameState): StandsView;
export function selectHallView(state: GameState): HallView;
export function selectTeamView(state: GameState): TeamView;
export function selectWorldView(state: GameState, contentConfig?: ContentWaveConfig): WorldView;
export function selectCollectionView(
  state: GameState,
  regionDecision?: RegionComplianceDecision,
  nowMs?: number,
): CollectionView;
export function selectShopView(state: GameState, nowMs?: number): ShopView;
```

### Ek Yardımcı Motor Fonksiyonları
- `src/engine/economy.ts`: `getCityTourPriceMultiplier`, `getRecipeUnlockCost`, `getRecipeLevelCost`, `getRecipeBulkCost`, `getRecipeBuyPreview`, `getTableCost`, `getChefCost`, `getWaiterCost`, `getRecipeFormulaValue`, `getRecipeEffectiveValue`, `getAveragePlateValue`, `getAggregateBonuses`, `getEffectiveDurations`, `getRevenueEstimate`, `getTimeWarpRewardCash`, `canDiamondSpend`, `isTimeWarpUnlocked`, `canAffordAnyAction`, `getTabBadges`.
- `src/engine/mastery.ts`: `getMasteryBonuses`, `getMasterySpentPoints`, `canUpgradeMasteryNode`, `getMasteryResetPreview`, `canResetMastery`.
- `src/engine/collection.ts`: `getItemEffectiveBonus`, `getCollectionBonuses`, `evaluatePaidCrateEligibility`, `getCrateOddsPreview`.
- `src/engine/travel.ts`: `getCompletedRecipeCount`, `canTravelNextCity`, `getTravelLossSummary`, `canStartSecondTour`, `getSecondTourSummary`.
- `src/engine/offline.ts`: `getEffectiveOfflineCapSec`, `computeOfflineCashBreakdown`, `calculateOfflineEarnings`, `accumulateOfflineSummary`, `getAdBoostRemainingSec`, `getBoostAddableSec`, `getStarterPackRemainingSec`, `isStarterPackActive`.
- `src/engine/quests.ts`: `getCurrentQuest`, `getQuestProgress`, `recordReachedQuest`.
- `src/engine/migrate.ts` / `src/engine/sanitize.ts`: `migrateSaveToV3`, `validateV3State`, `sanitizeGameState`.
- `src/engine/format.ts`: `formatCurrency`, `formatNumber`, `formatDuration`, `formatMultiplier`.
- `src/engine/examples.ts`: `createInitialExampleState`, `createBusyHallExampleState`, `createSixOfSixExampleState`, `EXAMPLE_ROOM_VIEWS`.

---

## 4. Store Komutları ve Sonuçları (`src/store/useGameStore.ts`)

| Komut | İmza | Dönüş Tipi | Kalıcı İşlem |
|---|---|---|---|
| Servisi başlat | `startService()` | `boolean` | İlk siparişleri açar + `flushSave` |
| Tarif aç / yükselt | `buyRecipe(slotIndex, mode?)` | `BuyRecipeResult` | 25'te keser, 25'te ustalık + 6/6 çini anahtar + olay + `flushSave` |
| Masa al | `buyTable()` | `SimplePurchaseResult` | 2. masada zaman atlama kilidini açar + olay + `flushSave` |
| Şef al | `hireChef()` | `SimplePurchaseResult` | Ortak havuza şef ekler + olay + `flushSave` |
| Garson al | `hireWaiter()` | `SimplePurchaseResult` | Garson ekler + olay + `flushSave` |
| Siparişi öne al | `prioritizeOrder(orderId)` | `PrioritizeOrderResult` | Tek öncelik + 15 aktif sn bekleme + olay |
| Bahşiş topla | `collectTips(tableIndex, tipIds)` | `CollectTipsResult` | Geçerli kimlikleri tekil tahsil, küsurat defterine işler + olay |
| Teklifçi reklam başlat | `beginOfferAd(offerId, nowMs?)` | `OfferActionResult` | `watching: true` (süre dolsa da tamamlanır); ilk 23 aktif sn, reklam hazır/removeAds, ×2'de destek etkin değil |
| Teklifçi reklam iptal | `cancelOfferAd(offerId)` | `OfferActionResult` | Ödemez, süre bitmediyse tekrar denenebilir |
| Teklifçi geç | `dismissOffer(offerId)` | `OfferActionResult` | Teklifi kapatır, `offer_man_dismissed` |
| Teklifçi ödül al | `claimOffer(offerId, nowMs?)` | `OfferActionResult` | Başlatılmış teklif: nakit `rewardCash` veya ×2 için 600 sn `adBoostEndsAt`, tek mutasyon + olay + `flushSave` |
| Ustalık yükselt | `upgradeMastery(nodeId)` | `MasteryUpgradeResult` | Puan düşer + kademe + `mastery_upgraded` + `flushSave` |
| Ustalık sıfırla | `resetMastery()` | `MasteryResetResult` | Boş ağaç tüketmez; tur+konum başına 1 kez + olay + `flushSave` |
| Kasa oran görüntülendi | `recordCrateRatesViewed(crateType)` | `void` | `crate_rates_view` kuyruğuna ekler |
| Kasa aç | `openCrate(crateType, payment, opts?)` | `CrateOpenResult` | Bölge denetimi + ödeme + RNG + garanti + eşya/tekrar + olay **tek işlemde** + `flushSave` |
| Eşya tak / çıkar | `equipItem(itemId)` / `unequipSlot(slot)` | `boolean` | Yuva günceller + `flushSave` |
| Sonraki şehre taşın | `travelToNextCity(nowMs?, contentConfig?)` | `TravelResult` | 6/6 + dalga kontrolü + `pendingOffline === null` + ilk taşınma +2sa + olay + `flushSave` |
| İkinci tura başla | `startSecondTour(nowMs?, contentConfig?)` | `TravelResult` | Tur 1 São Paulo 6/6 -> Tur 2 İstanbul + olay + `flushSave` |
| Görev ödülü al | `claimQuest()` | `QuestClaimResult \| null` | Elmas + olay + `flushSave` |
| Çevrimdışı hesapla / al | `calculateOffline(nowMs?)` / `applyOffline(doubled, claimId?)` | `OfflineSummary \| null` / `number` | `claimId` tek tahsil + `flushSave` |
| Elmas harca | `diamondSpend(itemId, nowMs?)` | `DiamondSpendResult` | 10dk (6💎), 1sa (30💎), 4sa (100💎), kalıcı ×2 (400💎), kasa +2sa (150💎) |
| Ödüllü reklam | `adReward(kind, nowMs?, claimId?)` | `AdRewardResult` | `offline_x2`; `income_boost_x2`/`offer_man` yalnız başlatılmış ziyaretçiyi tahsil eder |
| IAP teslim | `grantPurchase(productId, nowMs?, txId?)` | `GrantPurchaseResult` | `transactionId` tekil + `purchase_completed` + `flushSave` |
| Bölge kararı | `setRegionDecision(decision)` | `void` | Neon-4 uzaktan bayrağı/bölgeyi enjekte eder |
| Reklam hazır bilgisi | `setOfferAdReady(ready)` | `void` | Hazır reklam/hak yoksa teklifçi doğmaz ve sayılmaz |
| Yeni oturum | `startNewSession()` | `void` | Oturum teklif sayacını (maks 3) sıfırlar |
| Zaman adımı | `tick(dtMs, nowMs?)` | `void` | `loadError` / kilit varken çalışmaz; en çok 5000ms |

### Kalıcı İşlem ve M1 Yardımcıları (`src/store/useGameStore.ts`, `src/store/storage.ts`)
- `STORAGE_KEY = 'sokak-lezzetleri-save-v1'` (değişmedi; simülatör dahil aynı anahtar)
- `STORAGE_BACKUP_KEY = 'sokak-lezzetleri-save-v1:backup-raw'` (v2 → v3 göçünden önce ham kayıt yedeği)
- `flushSave(): Promise<FlushResult>` — Sıralı yazma + geri okuma doğrulaması destekli kalıcı kayıt
- `openCrateDurable(...)`, `grantPurchaseDurable(...)`, `claimOfferDurable(...)`, `travelDurable(...)` — Aksiyon + `await flushSave()` sarmalayıcıları (başarı yalnız `flush.ok === true` sonrası)
- `drainPendingAnalytics()`, `ackPendingAnalytics(ids)` — Dayanıklı analitik giden kutusu
- `onAppForeground(nowMs?)`, `onAppBackground(nowMs?)`, `retryLoad()`, `clearSaveError()`

---

## 5. Bölge Kararı Sözleşmesi (`RegionComplianceDecision`)

```ts
export interface RegionComplianceDecision {
  paidCratesEnabled: boolean; // Varsayılan: false
  storeRegionCode: string | null; // Örn. 'TR', 'US', 'BE' (oyun şehri DEĞİL!)
  storeRegionVerified: boolean;
  ageVerified: boolean; // Tam yaş toplanmaz, yalnız uygunluk bayrağı
  source: 'remote' | 'offline_fallback' | 'default_closed';
  fetchedAtMs: number | null;
  expiresAtMs: number | null;
}
```

- `evaluatePaidCrateEligibility(decision, nowMs)`:
  - `paidCratesEnabled !== true` -> `'flag_disabled'`
  - `source !== 'remote'` -> `'source_not_remote'`
  - `expiresAtMs === null || nowMs >= expiresAtMs` -> `'decision_expired'`
  - `!storeRegionVerified || !storeRegionCode` -> `'region_unverified'`
  - `storeRegionCode` in `['BE', 'NL']` -> `'region_restricted'`
  - `!ageVerified` -> `'age_unverified'`
- Engel durumunda `selectCollectionView` elmas düğmesini gizler (`showDiamondButton: false`), anahtar düğmesini açık tutar (`canOpenWithKey`).
- Onay sırasında bayrak kapanırsa `openCrate(..., 'diamonds')` elmas düşmez, `crate_blocked` olayı yazar ve `{ ok: false, reason }` döner.

---

## 6. Dayanıklı Olaylar (`PendingAnalyticsEvent`)

Kritik mutasyonlarda (kasa açılışı/engeli, satın alma, taşınma, ikinci tur, ustalık yükseltme/sıfırlama, teklifçi, zaman atlama, ilk servis, 25. seviye, göç) olay kaydı **durum mutasyonuyla aynı atomik `set()` içinde** `pendingAnalytics` dizisine yazılır.

Kasa olay alanları (75 sözleşmesi — tam yaş ve konum toplanmaz):
- `crate_rates_view`: `{ crateType, pityCount, guaranteed, showDiamondButton }`
- `crate_blocked`: `{ crateType, paymentMethod: 'diamonds', price, blockReason, transactionId }`
- `crate_open`: `{ transactionId, crateType, paymentMethod, price, pityBefore, pityAfter, guaranteed, itemId, itemRarity, duplicateOutcome, diamondsAwarded }`

---

## 7. Göç Sözleşmesi (`v1`/`v2` → `v3` · M1)

1. Ham kayıt `STORAGE_BACKUP_KEY` altına yedeklenir.
2. Eski sürümler önce `v2`'ye normalize edilir.
3. Göçe kadar eksik çevrimdışı aralık v2 formülleriyle **bir kez** kapatılır; saat geriye gittiyse `lastActiveAt` geri çekilmez.
4. Önce v2 fiyatlarıyla 25 üstü belgelenebilir seviye maliyetleri ve alınmış yerel yükseltmeler nakde iade edilir; sonra seviyeler `min(25, L)` ile kesilir.
5. Eski 6 işletme (`simit, cay, doner, lahmacun, baklava, kafe`) yeni şehrin 0..5 yuvalarına eşlenir; tabanlar yuva sırasında önceki açıkların ortalamasından kurulur (ilk taban `0`).
6. Her müdür sırayla `+garson`, `+şef`, `+masa` verir (üçlü tekrar, maks 4). Müdür veya geçiş varsa `timeWarpUnlocked = true`.
7. `claimedFame` donar (`1 + 0,15 × claimedFame` korunur). Önceki her geçiş için 6, mevcut her tam stand için 1 ustalık puanı ve ödül işareti verilir (maks 36). Geçmiş tamamlamalar işaretlenir, **geriye dönük kasa verilmez**.
8. `cityIndex` (0..5) korunur; ileri konumdaki kayıt İstanbul'a taşınmaz veya sıfırlanmaz.
9. Aday `validateV3State` ile doğrulanır, sıralı yazılır ve geri okunur. Hata halinde asıl kayıt korunur ve `loadError` kilitlenir. Çift göç aynı sonucu verir (idempotent).

---

## 8. Örnek Durumlar (Başlangıç · Yoğun Salon · 6/6)

Aşağıdaki üç örnek doğrudan `src/engine/examples.ts` içinden de import edilebilir (`createInitialExampleState`, `createBusyHallExampleState`, `createSixOfSixExampleState`).

### 8.1 Başlangıç (Kadıköy, 0 sn, "Servisi başlat" bekliyor)

```json
{
  "activeTimeSec": 0,
  "tour": 1,
  "cityIndex": 0,
  "roomTheme": "kadikoy",
  "usesFallbackRoom": false,
  "serviceStarted": false,
  "needsStartCta": true,
  "recipes": [
    { "slotIndex": 0, "recipeId": "0:0", "iconKey": "food_simit", "name": "Simit", "level": 1, "unlocked": true, "maxed": false },
    { "slotIndex": 1, "recipeId": "0:1", "iconKey": "food_midye_dolma", "name": "Midye dolma", "level": 0, "unlocked": false, "maxed": false },
    { "slotIndex": 2, "recipeId": "0:2", "iconKey": "food_doner_durum", "name": "Döner dürüm", "level": 0, "unlocked": false, "maxed": false },
    { "slotIndex": 3, "recipeId": "0:3", "iconKey": "food_lahmacun", "name": "Lahmacun", "level": 0, "unlocked": false, "maxed": false },
    { "slotIndex": 4, "recipeId": "0:4", "iconKey": "food_baklava", "name": "Baklava", "level": 0, "unlocked": false, "maxed": false },
    { "slotIndex": 5, "recipeId": "0:5", "iconKey": "food_iskender_kebap", "name": "İskender kebap", "level": 0, "unlocked": false, "maxed": false }
  ],
  "tables": [
    {
      "tableIndex": 0,
      "unlocked": true,
      "seats": [
        { "seatId": "t0_s0", "status": "waiting_start", "orderId": null },
        { "seatId": "t0_s1", "status": "waiting_start", "orderId": null }
      ],
      "tipGroup": null
    },
    { "tableIndex": 1, "unlocked": false, "unlockCost": 40, "tipGroup": null },
    { "tableIndex": 2, "unlocked": false, "unlockCost": 600, "tipGroup": null },
    { "tableIndex": 3, "unlocked": false, "unlockCost": 6000, "tipGroup": null }
  ],
  "chefs": [{ "id": "chef_0", "hireOrder": 1, "status": "idle", "progress": 0 }],
  "waiters": [{ "id": "waiter_0", "hireOrder": 1, "status": "idle", "progress": 0 }],
  "pet": null,
  "readyShelf": [],
  "priority": { "activeOrderId": null, "cooldownRemainingSec": 0, "canPrioritizeAny": false, "eligibleOrderIds": [] },
  "offerMan": null
}
```

### 8.2 Yoğun Salon (Kadıköy, 4 masa, 3 şef, 3 garson, öncelik uygun, bahşişler, teklifçi ve pet aktif)

```json
{
  "activeTimeSec": 240.5,
  "tour": 1,
  "cityIndex": 0,
  "roomTheme": "kadikoy",
  "serviceStarted": true,
  "needsStartCta": false,
  "chefs": [
    { "id": "chef_0", "hireOrder": 1, "status": "cooking", "orderId": "ord_41", "recipeId": "0:2", "stageStartedAtSec": 239.0, "stageEndsAtSec": 241.5, "progress": 0.6 },
    { "id": "chef_1", "hireOrder": 2, "status": "cooking", "orderId": "ord_42", "recipeId": "0:3", "stageStartedAtSec": 239.5, "stageEndsAtSec": 242.0, "progress": 0.4 },
    { "id": "chef_2", "hireOrder": 3, "status": "cooking", "orderId": "ord_43", "recipeId": "0:0", "stageStartedAtSec": 240.0, "stageEndsAtSec": 242.5, "progress": 0.2 }
  ],
  "waiters": [
    { "id": "waiter_0", "hireOrder": 1, "status": "carrying", "orderId": "ord_39", "tableIndex": 1, "seatIndex": 0, "recipeId": "0:1", "isPerfect": true, "stageStartedAtSec": 239.8, "stageEndsAtSec": 241.1, "progress": 0.54 },
    { "id": "waiter_1", "hireOrder": 2, "status": "returning", "orderId": null, "tableIndex": 0, "seatIndex": 1, "stageStartedAtSec": 240.0, "stageEndsAtSec": 241.3, "progress": 0.38 },
    { "id": "waiter_2", "hireOrder": 3, "status": "idle", "orderId": null, "progress": 0 }
  ],
  "pet": { "itemId": "pet_tekir", "atlasKey": "tekir", "followsWaiterId": "waiter_0" },
  "readyShelf": [
    { "orderId": "ord_40", "seq": 40, "slotIndex": 2, "recipeId": "0:2", "iconKey": "food_doner_durum", "isPerfect": false, "readyAtSec": 240.2, "shelfIndex": 0 }
  ],
  "tables": [
    {
      "tableIndex": 0,
      "unlocked": true,
      "tipGroup": { "tableIndex": 0, "tipIds": ["tip_8", "tip_9"], "tipCount": 2, "totalAmount": 148.5, "minRemainingSec": 6.5, "earliestExpiresAtSec": 247.0 }
    }
  ],
  "priority": {
    "activeOrderId": null,
    "cooldownRemainingSec": 0,
    "canPrioritizeAny": true,
    "eligibleOrderIds": ["ord_45", "ord_46"]
  },
  "offerMan": {
    "offerId": "offer_2",
    "rewardKind": "cash",
    "rewardCash": 18450,
    "spawnedAtSec": 235.0,
    "expiresAtSec": 260.0,
    "remainingSec": 19.5,
    "watching": false,
    "phase": "waving",
    "freeWithRemoveAds": false
  }
}
```

### 8.3 6/6 Tamamlandı (Kadıköy 6/6, Çini Anahtar verildi, İlk Dalgada ABD "Yakında")

```json
{
  "tour": 1,
  "cityIndex": 0,
  "completedRecipesCount": 6,
  "ciniKeys": 1,
  "masteryAvailablePoints": 6,
  "travelSummary": {
    "canTravel": false,
    "reason": "wave_locked_coming_soon",
    "nextCityIndex": 1,
    "nextCityDisplayName": "ABD · New York, Brooklyn",
    "isNextCityComingSoon": true
  },
  "freeServiceContinues": true
}
```

---

## 9. Zustand 5 `useShallow` Notu

Zustand 5'te birden fazla alan veya türetilmiş görünüm seçerken `import { useShallow } from 'zustand/react/shallow'` kullanın. Tekil primitif seçicilerde (`cash`, `diamonds`, `saveError`) doğrudan `useGameStore((s) => s.cash)` yeterlidir.

---

## M1 v4 (Sonnet-1): kayıt kapısı, işlem katmanı, güvenli zaman

Tipler `store/types.ts` sonunda; işlevler `store/useGameStore.ts`; depolama `store/storage.ts`.

1. **Tek yükleme kapısı** `getLoadGate()` / `subscribeLoadGate()`. Anahtar yoksa yeni oyun. Bozuk zarf, `state:null`, `state` eksik, ileri sürüm (`future_version`, dokunulmaz, `retryable:false`), doğrulama hatası ayrı `LoadFailureKind`. Hazır olana kadar tick ve otomatik yazma yok.
2. **Kurtarma** Ham metin göçten önce `:backup-raw` altına yazılıp geri okunur. Ana kayıt bozuksa/eksikse yalnız sağlam ham yedekten yeniden üretilir (yedek hiç değişmez). Yazma belirsizse (`readback_failed/mismatch`, `fate:'unknown'`) körlemesine geri basılmaz; sonraki açılış diskteki geçerli ana kaydı doğrular.
3. **Yazma sırası** her kabul edilen `setItem` sıra numarası alır; `flush()` `persistedSeq` döner. Başarı = `ok && persistedSeq >= seq`.
4. **İşlem** `commitDurable`, `reconcileTx`, `getTxStatus`; durumlar pending/verified/rejected/uncertain. Borç/alacak, olay kimlikleri `m1.txLog` içinde mutasyonla aynı sürümde. Aynı kimlik tekrar uygulanmaz.
5. **Kasa** `getPendingCrateOutcome`, `consumeCrateOutcome`. **Teklif sırası** `enqueueOffer/peekOffer/dequeueOffer`.
6. **Güvenli zaman** `getSafeClock`. **Avlu** `setCourtyardVisibility({drawable, offerEligible})`; tick `stepGameState(..., {offerVisible})` geçirir, varsayılan kapalı.
7. **Olay kuyruğu** en eski olay düşmez; kapasite 200, fazlası `m1.analyticsDropped`.
8. **Deney (kapalı)** `createGuardedPersistStorage({deferSerialization:true})`: sessiz dakikada serileştirme sayısı ≥%90 düşer, baytlar aynı (storageRecovery.test). Etkinleştirme: cihaz ölçümü ve Claude kabulü bekliyor.
