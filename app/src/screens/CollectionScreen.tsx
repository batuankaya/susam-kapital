/**
 * Tur 3 Collection Screen ("Koleksiyon" — Kasalar / Gardırop / Pet — 73, 75, 79).
 *
 * Acceptance guarantees:
 * - Separate Key & Diamond buttons; zero automatic payment switching.
 * - When `regionPolicy.paidCratesEnabled !== true`, Diamond buttons are completely hidden
 *   while Key buttons stay open and playable. Zero-key state explains how to earn keys.
 * - ONE Sheet carries the whole crate flow (confirm -> processing -> result | readable error),
 *   so two Modals never swap in the same frame. Rates scroll; actions stay pinned (reachable on SE).
 * - Crate confirmation displays all 12 individual rates, class totals, 29 -> 30 guarantee, pity,
 *   per-item duplicate outcome, cost and before/after balance (exact numbers).
 * - One confirmation = one requestId (see `createCrateSession` in tur3Contract). An ambiguous save
 *   failure is reconciled with the SAME id: no second draw, no second debit.
 * - Rewards (haptic, announcement, item) only after durable success.
 */
import React, { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatDiamonds } from '../engine/format';
import { analytics } from '../services/analytics';
import {
  CrateIcon,
  DiamondIcon,
  KeyIcon,
  LockIcon,
  PetIcon,
} from '../components/Icons';
import { colors, radius } from '../components/theme';
import { Badge, Button, Card, haptic, ProgressBar, Sheet } from '../components/ui';
import {
  iconEventApplies,
  iconLoadReducer,
  initialIconLoadState,
  resolveTur3Icon,
} from '../components/tur3Icons';
import {
  initialPreviewState,
  itemPreviewLabel,
  previewReducer,
  WardrobePreview,
  type WardrobeLayerDrawArgs,
  type WardrobeLayerSource,
} from '../components/WardrobePreview';
import { defaultWardrobeLayerSource, renderWardrobeSkiaLayer } from '../components/WardrobeSkiaLayer';
import {
  CINI_KEY_DIAMOND_COST,
  COLLECTION_ITEM_MAP,
  COLLECTION_ITEMS,
  computeAggregatedBonuses,
  COPPER_KEY_DIAMOND_COST,
  COPPER_PITY_THRESHOLD,
  createCrateSession,
  getCollectionItemEffectiveBonus,
  RARITY_LABELS,
  SLOT_LABELS,
  type CollectionSlot,
  type CrateSession,
  type CrateType,
  type CratePaymentMethod,
  type ItemRarity,
  type Tur3Adapter,
  type Tur3CollectionItemConfig,
  useTur3Actions,
  useTur3Adapter,
  useTur3Selection,
} from '../components/tur3Contract';

type CollectionSegment = 'crates' | 'wardrobe' | 'pet';

export interface CollectionScreenProps {
  initialSegment?: CollectionSegment;
  /** Gardırop önizlemesi için tek doku sahibinden gelen katman kaynağı (Sonnet-5); yoksa parça simgeleri. */
  wardrobeLayerSource?: WardrobeLayerSource;
  /** Katmanı çizen (Neon-4 kare çözümü ile gövdeyle aynı kare). */
  renderWardrobeLayer?: (args: WardrobeLayerDrawArgs) => React.ReactNode;
  getInitialScrollY?: () => number;
  onScrollY?: (y: number) => void;
}

/** Anahtar/adet: tam gruplu (1.250). Kısa biçim yalnız bakiye elmasında. */
const formatCount = (n: number) => formatDiamonds(n, true);

const WARDROBE_SLOTS: readonly Exclude<CollectionSlot, 'pet'>[] = ['head', 'apron', 'shoes'];

/** Item ikon kutusu (pt). Tamamı görünür: kutu 44, içerik `contain`. */
const ITEM_BOX = 44;
const ITEM_IMG = 40;

function rarityColors(rarity: ItemRarity) {
  switch (rarity) {
    case 'common':
      return { bg: colors.rarityCommonBg, fg: colors.rarityCommonText };
    case 'rare':
      return { bg: colors.rarityRareBg, fg: colors.rarityRareText };
    case 'epic':
      return { bg: colors.rarityEpicBg, fg: colors.rarityEpicText };
  }
}

/**
 * Eşya ikonu: gerçek statik PNG -> (hata) sınırlı yeniden deneme -> okunur monogram/pet yedeği.
 * Yedek görüntü BAŞARI sayılmaz (`Tur3IconLoadState.status !== 'loaded'`). Kaynak değişince eski hata silinir.
 * Kilitli = yalnız soluklaştırma (hata değil).
 */
export function CollectionItemThumb({ item, locked }: { item: Tur3CollectionItemConfig; locked: boolean }) {
  const res = useMemo(() => resolveTur3Icon(item.iconKey), [item.iconKey]);
  const [ls, dispatch] = useReducer(iconLoadReducer, res, initialIconLoadState);
  useEffect(() => {
    dispatch({ type: 'source_changed', resolution: res });
  }, [res]);
  // Kaynak (anahtar VEYA aynı anahtarda yeni kaynak) değiştiği karede eski hata görünmesin.
  const state = iconEventApplies(ls, res) ? ls : initialIconLoadState(res);
  const rc = rarityColors(item.rarity);

  if (res.source && state.status !== 'failed' && state.status !== 'missing') {
    return (
      <View style={[styles.itemThumb, locked && styles.dim]} accessible={false}>
        <Image
          key={`${res.key}:${state.retries}`}
          source={res.source}
          style={styles.itemImg}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          onLoad={() => dispatch({ type: 'loaded', for: res })}
          onError={() => dispatch({ type: 'error', for: res })}
        />
      </View>
    );
  }
  return (
    <View
      style={[styles.itemThumb, styles.itemThumbFallback, { backgroundColor: rc.bg }, locked && styles.dim]}
      accessible={false}
    >
      {item.slot === 'pet' ? (
        <PetIcon size={22} color={rc.fg} />
      ) : (
        <Text style={[styles.itemInitial, { color: rc.fg }]}>{item.setName[0]}</Text>
      )}
    </View>
  );
}

/**
 * Kasa oturumu ekran ömründen uzun yaşar (sekme değişince bileşen sökülür): belirsiz bir kayıt hatası
 * varken oturum kaybolursa kullanıcı yeni requestId ile ikinci kez çekebilirdi. WeakMap tek başına
 * YETMEZ (süreç kapanınca kaybolur): açılışta `session.restore()` diskten sunulmamış sonucu kimliksiz bulur.
 */
const crateSessions = new WeakMap<Tur3Adapter, CrateSession>();

function getCrateSession(adapter: Tur3Adapter): CrateSession {
  let session = crateSessions.get(adapter);
  if (!session) {
    session = createCrateSession({
      openCrate: (crateType, payment, requestId) => adapter.actions.openCrate(crateType, payment, requestId),
      getSnapshot: () => adapter.getSnapshot(),
      recover: adapter.actions.recoverCrateResult
        ? () => adapter.actions.recoverCrateResult!()
        : undefined,
      acknowledge: adapter.actions.acknowledgeCrate
        ? (id) => adapter.actions.acknowledgeCrate!(id)
        : undefined,
      onSuccess: (_outcome, item) => {
        // Yalnız kalıcı başarıdan sonra (outcome.ok == flushSave doğrulandı).
        haptic('success');
        AccessibilityInfo.announceForAccessibility(`${item.name} çıktı.`);
      },
      onBlocked: ({ crateType, payment, reason }) => {
        analytics.track('crate_blocked', { crate_type: crateType, payment_method: payment, block_reason: reason });
      },
    });
    crateSessions.set(adapter, session);
  }
  return session;
}

export function CollectionScreen({
  initialSegment = 'crates',
  wardrobeLayerSource,
  renderWardrobeLayer,
  getInitialScrollY,
  onScrollY,
}: CollectionScreenProps) {
  const adapter = useTur3Adapter();
  const snap = useTur3Selection(({ masteryLevels, equipped, ownedItems, copperPityCount,
    regionPolicy, copperKeys, ciniKeys, diamonds, nextCopperKeyInDeliveries }) => ({
    masteryLevels, equipped, ownedItems, copperPityCount, regionPolicy, copperKeys,
    ciniKeys, diamonds, nextCopperKeyInDeliveries,
  }));
  const actions = useTur3Actions();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [seg, setSeg] = useState<CollectionSegment>(initialSegment);
  const session = getCrateSession(adapter);
  const cs = useSyncExternalStore(session.subscribe, session.getState, session.getState);

  useEffect(() => {
    analytics.track('screen_view', { screen: 'collection' });
  }, []);

  // Kapanma sonrası geri getirme: yazma onaylı ama sunulmamış son sonucu kimliksiz diskten bul.
  useEffect(() => {
    let alive = true;
    void session.restore().then((r) => {
      if (!alive || r !== 'restored') return;
      const out = session.getState().outcome;
      const item = out?.itemId ? COLLECTION_ITEM_MAP[out.itemId] : null;
      if (item) AccessibilityInfo.announceForAccessibility(`${item.name} çıktı.`);
    });
    return () => {
      alive = false;
    };
  }, [session]);

  // Gardırop önizlemesi: seçim yalnız önizlenir; "Tak" kayda geçer.
  const [pv, pvDispatch] = useReducer(previewReducer, undefined, initialPreviewState);
  const [equipFailed, setEquipFailed] = useState(false);
  useEffect(() => {
    pvDispatch({ type: 'equipped', equipped: snap.equipped });
  }, [snap.equipped]);

  useEffect(() => {
    const savedY = getInitialScrollY?.() ?? 0;
    if (savedY > 0) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: savedY, animated: false });
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Onay aşamasında oranlar/bakiye canlı kalır; işlem başlayınca görünüm donar.
  useEffect(() => {
    session.refresh();
  }, [session, snap.copperPityCount, snap.copperKeys, snap.ciniKeys, snap.diamonds, snap.regionPolicy, snap.ownedItems]);

  const paidAllowed = snap.regionPolicy.paidCratesEnabled === true;
  const isCopperGuaranteed = snap.copperPityCount >= COPPER_PITY_THRESHOLD;
  const bonuses = computeAggregatedBonuses(snap);
  const confirmVm = cs.vm;
  const busy = cs.phase === 'processing';
  const unresolvedHidden = session.hasUnresolved() && !cs.open;

  const openConfirmSheet = (crateType: CrateType, payment: CratePaymentMethod) => {
    const res = session.begin(crateType, payment);
    if (res === 'opened') {
      const vm = session.getState().vm;
      analytics.track('crate_rates_view', {
        crate_type: crateType,
        payment_method: payment,
        price: vm?.cost ?? null,
        pity_before: vm?.pityCount ?? null,
        guaranteed: vm?.isGuaranteed ?? null,
      });
    }
  };

  const handleEquip = (slot: CollectionSlot, itemId: string | null) => {
    const res = actions.equipItem(slot, itemId);
    setEquipFailed(!res.ok);
    if (res.ok) {
      haptic('light');
      const item = itemId ? COLLECTION_ITEM_MAP[itemId] : null;
      AccessibilityInfo.announceForAccessibility(
        item ? `${item.name} takıldı.` : `${SLOT_LABELS[slot]} çıkarıldı.`,
      );
    }
    return res;
  };

  const wonItem = cs.outcome?.itemId ? COLLECTION_ITEM_MAP[cs.outcome.itemId] : null;

  return (
    <View style={styles.root}>
      {/* 44 pt Segmented Header: Kasalar / Gardırop / Pet */}
      <View style={styles.segmentWrap}>
        <View style={styles.segment} accessibilityRole="tablist">
          <View style={styles.segmentFrame} pointerEvents="none" />
          {(
            [
              ['crates', 'Kasalar'],
              ['wardrobe', 'Gardırop'],
              ['pet', 'Pet'],
            ] as const
          ).map(([id, label]) => {
            const active = seg === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={styles.segTouch}
                onPress={() => {
                  haptic('light');
                  // Sekme dönüşünde kayda geçmemiş önizleme atılır (kayıt hiç değişmedi).
                  pvDispatch({ type: 'cancel' });
                  setSeg(id);
                }}
              >
                <View style={[styles.segPill, active && styles.segPillActive]}>
                  <Text style={[styles.segText, active && styles.segTextActive]} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        onScroll={(e) => onScrollY?.(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={64}
      >
        {seg === 'crates' ? (
          <>
            {unresolvedHidden ? (
              <View style={styles.unresolvedBox} accessibilityRole="alert">
                <Text style={styles.unresolvedText}>
                  Önceki kasa açılışının kaydı doğrulanamadı. Yeni kasa açmadan önce aynı işlemi tamamla; ikinci kez ücretlendirilmezsin.
                </Text>
                <Button
                  noHaptic
                  compact
                  variant="primary"
                  label="Kaydı doğrula"
                  onPress={() => session.resume()}
                />
              </View>
            ) : null}
            {/* Key & Diamond Balances Bar */}
            <View style={styles.balanceRow}>
              <View style={styles.balPill}>
                <KeyIcon size={16} variant="copper" />
                <Text style={styles.balText}>{formatCount(snap.copperKeys)} Bakır</Text>
              </View>
              <View style={styles.balPill}>
                <KeyIcon size={16} variant="cini" />
                <Text style={styles.balText}>{formatCount(snap.ciniKeys)} Çini</Text>
              </View>
              <View style={styles.balPill}>
                <DiamondIcon size={16} />
                <Text style={[styles.balText, { color: colors.diamond }]}>
                  {formatDiamonds(snap.diamonds, false)}
                </Text>
              </View>
            </View>

            {/* Bakır Erzak Kutusu */}
            <Card style={[styles.card, isCopperGuaranteed && styles.guaranteedCard]}>
              <View style={styles.crateHead}>
                <CrateIcon size={40} variant="copper" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.crateTitle}>Bakır Erzak Kutusu</Text>
                  <Text style={styles.crateSub}>
                    Sonraki ücretsiz bakır anahtara {snap.nextCopperKeyInDeliveries} teslim kaldı
                  </Text>
                </View>
                <Badge text={`${formatCount(snap.copperKeys)} anahtar`} variant="copper" />
              </View>

              {/* Pity Counter */}
              <View style={[styles.pityBox, isCopperGuaranteed && styles.pityBoxHot]}>
                <View style={styles.pityTop}>
                  <Text style={[styles.pityLabel, isCopperGuaranteed && styles.pityLabelHot]}>
                    {isCopperGuaranteed
                      ? 'GARANTİLİ AÇILIŞ (29/29) · Sıradaki kesin Çok Nadir!'
                      : `Çok nadir garantisi: ${snap.copperPityCount}/${COPPER_PITY_THRESHOLD}`}
                  </Text>
                  {!isCopperGuaranteed ? (
                    <Text style={styles.pityRemain}>
                      {COPPER_PITY_THRESHOLD + 1 - snap.copperPityCount} açılış kaldı
                    </Text>
                  ) : null}
                </View>
                <ProgressBar
                  ratio={snap.copperPityCount / COPPER_PITY_THRESHOLD}
                  color={isCopperGuaranteed ? colors.copperAccent : colors.sesame}
                  height={5}
                  trackColor={colors.surfaceAlt}
                />
              </View>

              {snap.copperKeys < 1 ? (
                <Text style={styles.noKeyHint}>
                  {snap.nextCopperKeyInDeliveries > 0
                    ? `Anahtarın yok. Kazanmak için servis yap: ${snap.nextCopperKeyInDeliveries} teslim sonra 1 Bakır Anahtar gelir.`
                    : 'Anahtarın yok. Bir sonraki teslimde 1 Bakır Anahtar kazanırsın.'}
                </Text>
              ) : null}
              {/* Separate Key & Diamond buttons — Diamond button HIDDEN when region disabled (75 & 79) */}
              <View style={styles.crateButtons}>
                <Button
                  noHaptic
                  variant={snap.copperKeys >= 1 ? 'affordable' : 'primary'}
                  disabled={snap.copperKeys < 1 || busy}
                  label="Anahtarla aç"
                  sublabel={snap.copperKeys >= 1 ? '1 Bakır Anahtar' : 'Anahtar yok'}
                  onPress={() => openConfirmSheet('copper', 'key')}
                  style={{ flex: 1 }}
                />
                {paidAllowed ? (
                  <Button
                    noHaptic
                    variant={snap.diamonds >= COPPER_KEY_DIAMOND_COST ? 'diamond' : 'primary'}
                    disabled={snap.diamonds < COPPER_KEY_DIAMOND_COST || busy}
                    label="Elmasla aç"
                    sublabel={`${formatDiamonds(COPPER_KEY_DIAMOND_COST)} Elmas`}
                    onPress={() => openConfirmSheet('copper', 'diamonds')}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </Card>

            {/* Çini Baharat Çekmecesi */}
            <Card style={styles.card}>
              <View style={styles.crateHead}>
                <CrateIcon size={40} variant="cini" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.crateTitle}>Çini Baharat Çekmecesi</Text>
                  <Text style={styles.crateSub}>
                    Her konumda ilk 6/6 tamamlamada 1 çini anahtar verilir. Bakır garantisini etkilemez.
                  </Text>
                </View>
                <Badge text={`${formatCount(snap.ciniKeys)} anahtar`} variant="primary" />
              </View>

              {snap.ciniKeys < 1 ? (
                <Text style={styles.noKeyHint}>
                  Anahtarın yok. Çini Anahtar kazanmak için bir konumda 6 tarifin hepsini 6/6 tamamla (her konumda ilk kez).
                </Text>
              ) : null}
              <View style={styles.crateButtons}>
                <Button
                  noHaptic
                  variant={snap.ciniKeys >= 1 ? 'affordable' : 'primary'}
                  disabled={snap.ciniKeys < 1 || busy}
                  label="Anahtarla aç"
                  sublabel={snap.ciniKeys >= 1 ? '1 Çini Anahtar' : 'Anahtar yok'}
                  onPress={() => openConfirmSheet('cini', 'key')}
                  style={{ flex: 1 }}
                />
                {paidAllowed ? (
                  <Button
                    noHaptic
                    variant={snap.diamonds >= CINI_KEY_DIAMOND_COST ? 'diamond' : 'primary'}
                    disabled={snap.diamonds < CINI_KEY_DIAMOND_COST || busy}
                    label="Elmasla aç"
                    sublabel={`${formatDiamonds(CINI_KEY_DIAMOND_COST)} Elmas`}
                    onPress={() => openConfirmSheet('cini', 'diamonds')}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </Card>

            <Text style={styles.footnote}>
              {paidAllowed
                ? 'Her açılış 1 eşya verir. Açmadan önce tüm 12 eşyanın tekil oranları gösterilir.'
                : 'Anahtarlar servis ve 6/6 tamamlamalarla kazanılır. Açmadan önce tüm 12 eşyanın tekil oranları gösterilir.'}
            </Text>
          </>
        ) : null}

        {seg === 'wardrobe' ? (
          <>
            <Card style={styles.card}>
              <WardrobePreview
                equipped={snap.equipped}
                preview={pv.preview}
                role={pv.role}
                dir={pv.dir}
                onRole={(role) => pvDispatch({ type: 'role', role })}
                onTurn={(delta) => pvDispatch({ type: 'turn', delta })}
                active={seg === 'wardrobe'}
                layerSource={wardrobeLayerSource ?? defaultWardrobeLayerSource}
                renderLayer={renderWardrobeLayer ?? renderWardrobeSkiaLayer}
              />
            </Card>
            <Text style={styles.sectionHint}>
              Parçaya dokun: önizlenir. Kayda yalnız “Tak” geçer. Takılı parça tüm şef ve garsonlara uygulanır.
            </Text>
            {WARDROBE_SLOTS.map((slot) => {
              const slotItems = COLLECTION_ITEMS.filter((i) => i.slot === slot);
              return (
                <Card key={slot} style={styles.card}>
                  <Text style={styles.sectionHead}>{SLOT_LABELS[slot]}</Text>
                  {slotItems.map((item) => {
                    const copies = snap.ownedItems[item.id] ?? 0;
                    const owned = copies > 0;
                    const equipped = snap.equipped[slot] === item.id;
                    const bonus = owned ? getCollectionItemEffectiveBonus(item, copies) : item.baseEffect;
                    const rc = rarityColors(item.rarity);
                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.itemRow,
                          !owned && styles.itemRowLocked,
                          equipped && styles.itemRowEquipped,
                        ]}
                      >
                        <Pressable
                          style={styles.itemPress}
                          disabled={!owned}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.name} önizle`}
                          accessibilityState={{ selected: pv.preview[slot] === item.id }}
                          onPress={() =>
                            pvDispatch(
                              pv.preview[slot] === item.id
                                ? { type: 'cancel', slot }
                                : { type: 'select', slot, itemId: item.id },
                            )
                          }
                        >
                        <CollectionItemThumb item={item} locked={!owned} />
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={styles.itemTitleLine}>
                            <Text style={styles.itemTitle} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <View style={[styles.rarityTag, { backgroundColor: rc.bg }]}>
                              <Text style={[styles.rarityTagText, { color: rc.fg }]}>
                                {RARITY_LABELS[item.rarity]}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.itemBonus} numberOfLines={1}>
                            +%{Number(bonus.toFixed(2)).toString().replace('.', ',')} {item.effectLabel}
                          </Text>
                          <Text style={styles.itemCopies}>
                            {owned ? `Kopya ${Math.min(3, copies)}/3` : 'Kasadan çıkar'}
                            {itemPreviewLabel(slot, item.id, snap.equipped, pv.preview) === 'Önizleme' ? ' · Önizleme' : ''}
                          </Text>
                        </View>
                        </Pressable>
                        {!owned ? (
                          <Button
                            noHaptic
                            compact
                            variant="locked"
                            label="Kilitli"
                            onPress={() => {}}
                            style={styles.equipBtn}
                          />
                        ) : equipped ? (
                          <Button
                            noHaptic
                            compact
                            variant="completed"
                            label="Takılı"
                            onPress={() => handleEquip(slot, null)}
                            style={styles.equipBtn}
                          />
                        ) : (
                          <Button
                            noHaptic
                            compact
                            variant="primary"
                            label="Tak"
                            onPress={() => handleEquip(slot, item.id)}
                            style={styles.equipBtn}
                          />
                        )}
                      </View>
                    );
                  })}
                </Card>
              );
            })}
          </>
        ) : null}

        {seg === 'pet' ? (
          <>
            <Card style={styles.card}>
              <Text style={styles.sectionHead}>Perfect Servis Özeti</Text>
              <Text style={styles.petSummaryVal}>
                Toplam Perfect şansı: %{Math.round(bonuses.perfectChance * 100)} (tavan %25)
              </Text>
              <Text style={styles.sectionHint}>
                Ustalık (+{bonuses.masteryPerfectPp} puan) + Pet (+{bonuses.petPerfectPp} puan). Takılı pet ilk garsonu izler; perfect tabak ×3 değerindedir.
              </Text>
            </Card>

            <Card style={styles.card}>
              <Text style={styles.sectionHead}>Petler</Text>
              {COLLECTION_ITEMS.filter((i) => i.slot === 'pet').map((item) => {
                const copies = snap.ownedItems[item.id] ?? 0;
                const owned = copies > 0;
                const equipped = snap.equipped.pet === item.id;
                const bonus = owned ? getCollectionItemEffectiveBonus(item, copies) : item.baseEffect;
                const rc = rarityColors(item.rarity);
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      !owned && styles.itemRowLocked,
                      equipped && styles.itemRowEquipped,
                    ]}
                  >
                    <CollectionItemThumb item={item} locked={!owned} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={styles.itemTitleLine}>
                        <Text style={styles.itemTitle}>{item.name}</Text>
                        <View style={[styles.rarityTag, { backgroundColor: rc.bg }]}>
                          <Text style={[styles.rarityTagText, { color: rc.fg }]}>
                            {RARITY_LABELS[item.rarity]}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.itemBonus}>
                        +{Number(bonus.toFixed(2)).toString().replace('.', ',')} puan {item.effectLabel}
                      </Text>
                      <Text style={styles.itemCopies}>
                        {owned ? `Kopya ${Math.min(3, copies)}/3` : 'Kasadan çıkar'}
                      </Text>
                    </View>
                    {!owned ? (
                      <Button
                        noHaptic
                        compact
                        variant="locked"
                        label="Kilitli"
                        onPress={() => {}}
                        style={styles.equipBtn}
                      />
                    ) : equipped ? (
                      <Button
                        noHaptic
                        compact
                        variant="completed"
                        label="Takılı"
                        onPress={() => handleEquip('pet', null)}
                        style={styles.equipBtn}
                      />
                    ) : (
                      <Button
                        noHaptic
                        compact
                        variant="primary"
                        label="Tak"
                        onPress={() => handleEquip('pet', item.id)}
                        style={styles.equipBtn}
                      />
                    )}
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}
      </ScrollView>

      {/* TEK Sheet: onay -> işlem -> sonuç | anlaşılır hata (iki Modal aynı karede değişmez) */}
      <Sheet visible={cs.open && cs.phase !== 'idle'} onClose={() => session.close()} dismissable={!busy}>
        {cs.phase === 'result' && cs.outcome && wonItem ? (
          <View style={styles.resultWrap}>
            <CollectionItemThumb item={wonItem} locked={false} />
            <Text style={styles.sheetTitle}>{wonItem.name}</Text>
            <Badge text={RARITY_LABELS[wonItem.rarity]} variant="gold" />
            <Text style={styles.resultOutcome}>
              {cs.outcome.duplicateOutcome === 'new'
                ? 'Yeni eşya koleksiyona eklendi!'
                : cs.outcome.duplicateOutcome === 'upgrade'
                  ? 'Tekrar kopya: temel etki +%25 arttı!'
                  : `Tekrar dönüşümü: +${cs.outcome.diamondsRefunded ?? 1} Elmas eklendi.`}
            </Text>
            <View style={styles.sheetActions}>
              {snap.equipped[wonItem.slot] !== wonItem.id ? (
                <Button
                  noHaptic
                  variant="affordable"
                  label="Hemen tak"
                  onPress={() => {
                    // Tüketim yalnız takma başarılıysa: başarısızsa sonuç ekranda kalır ve tekrar denenir.
                    const res = handleEquip(wonItem.slot, wonItem.id);
                    if (res.ok) void session.consumeResult();
                  }}
                />
              ) : (
                <Button noHaptic variant="completed" label="Takılı" onPress={() => {}} />
              )}
              <Button variant="ghost" label="Tamam" onPress={() => session.close()} />
            </View>
            {equipFailed ? (
              <Text style={styles.blockedText} accessibilityRole="alert">
                Takılamadı. Sonuç saklandı; Gardırop sekmesinden takabilirsin.
              </Text>
            ) : null}
          </View>
        ) : confirmVm ? (
          <View style={styles.sheetBody}>
            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.confirmScroll}
              showsVerticalScrollIndicator
            >
              <Text style={styles.sheetTitle}>{confirmVm.crateTitle}</Text>

              {confirmVm.isGuaranteed ? (
                <View style={styles.guaranteedBanner}>
                  <Text style={styles.guaranteedBannerText}>
                    GARANTİLİ AÇILIŞ (29/29): Bu açılışta kesin Çok Nadir eşya çıkar!
                  </Text>
                </View>
              ) : confirmVm.crateType === 'copper' ? (
                <Text style={styles.sheetPity}>
                  Garanti sayacı: {confirmVm.pityCount}/{COPPER_PITY_THRESHOLD} · Garantiye{' '}
                  {confirmVm.remainingUntilGuarantee} açılış kaldı
                </Text>
              ) : (
                <Text style={styles.sheetPity}>Bakır garanti sayacını etkilemez.</Text>
              )}

              {/* Balance & Cost Summary (exact numbers) */}
              <View style={styles.balanceSummaryBox}>
                <View style={styles.balSumRow}>
                  <Text style={styles.balSumLabel}>Bedel</Text>
                  <Text style={styles.balSumVal}>
                    {formatDiamonds(confirmVm.cost, true)} {confirmVm.currencyLabel}
                  </Text>
                </View>
                <View style={styles.balSumRow}>
                  <Text style={styles.balSumLabel}>Önce → Sonra</Text>
                  <Text style={styles.balSumVal}>
                    {formatDiamonds(confirmVm.currentBalance, true)} → {formatDiamonds(confirmVm.remainingBalance, true)}
                  </Text>
                </View>
              </View>

              <Text style={styles.sheetHead}>Sınıf oranları (toplam / eşya başı)</Text>
              <View style={styles.classRowWrap}>
                {confirmVm.classSummaries.map((row) => (
                  <View key={row.rarity} style={styles.classChip}>
                    <Text style={styles.classChipLabel}>{row.label}</Text>
                    <Text style={styles.classChipVal}>{row.formattedSummary}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.sheetHead}>12 eşya ve güncel tekil oranlar</Text>
              <View style={styles.ratesList}>
                {confirmVm.itemRates.map((r) => (
                  <View key={r.item.id} style={styles.rateRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.rateName} numberOfLines={1}>
                        {r.item.name}
                      </Text>
                      <Text style={styles.rateDup} numberOfLines={1}>
                        {RARITY_LABELS[r.item.rarity]} · {r.duplicateOutcomeLabel}
                      </Text>
                    </View>
                    <Text style={[styles.ratePct, r.probabilityPct <= 0 && styles.ratePctZero]}>
                      {r.probabilityFormatted}
                    </Text>
                  </View>
                ))}
              </View>

              <Text style={styles.dupRuleText}>{confirmVm.duplicateRuleSummary}</Text>
            </ScrollView>

            {/* Sabit alt alan: oranlar uzun olsa da eylemler (SE dahil) her zaman erişilebilir. */}
            <View style={styles.sheetFooter}>
              {cs.phase === 'processing' ? (
                <Text style={styles.processingText} accessibilityLiveRegion="polite">
                  Kasa açılıyor ve kaydediliyor… Lütfen bekle.
                </Text>
              ) : null}
              {cs.error ? (
                <View style={styles.blockedBox} accessibilityRole="alert" accessibilityLiveRegion="assertive">
                  <LockIcon size={14} color={colors.error} />
                  <Text style={styles.blockedText}>{cs.error.message}</Text>
                </View>
              ) : null}
              {cs.phase === 'confirm' && confirmVm.regionBlocked ? (
                <View style={styles.blockedBox}>
                  <LockIcon size={14} color={colors.error} />
                  <Text style={styles.blockedText}>
                    Bu bölgede elmasla kasa açılışı kapalı. Anahtarını kullanabilirsin.
                  </Text>
                </View>
              ) : null}
              <View style={styles.sheetActions}>
                {cs.phase === 'confirm' && !confirmVm.regionBlocked ? (
                  <Button
                    noHaptic
                    variant={confirmVm.payment === 'diamonds' ? 'diamond' : 'affordable'}
                    disabled={!confirmVm.canConfirm}
                    label={`Onayla ve aç · ${formatDiamonds(confirmVm.cost, true)} ${confirmVm.currencyLabel}`}
                    onPress={() => void session.confirm()}
                  />
                ) : null}
                {cs.phase === 'processing' ? (
                  <Button noHaptic variant="primary" disabled label="Kaydediliyor…" onPress={() => {}} />
                ) : null}
                {cs.phase === 'error' && cs.error?.retryable ? (
                  <Button
                    noHaptic
                    variant="primary"
                    label="Kaydı doğrula (aynı işlem)"
                    onPress={() => void session.confirm()}
                  />
                ) : null}
                <Button
                  variant="ghost"
                  disabled={busy}
                  label={cs.phase === 'error' && cs.error?.retryable ? 'Sonra' : cs.phase === 'error' ? 'Tamam' : 'Vazgeç'}
                  onPress={() => session.close()}
                />
              </View>
            </View>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  segmentWrap: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  segment: { flexDirection: 'row', height: 44, position: 'relative' },
  segmentFrame: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  segTouch: { flex: 1, height: 44, padding: 3 },
  segPill: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md - 4 },
  segPillActive: { backgroundColor: colors.primary },
  segText: { fontSize: 13, lineHeight: 17, fontWeight: '700', color: colors.textMuted },
  segTextActive: { color: colors.onPrimary, fontWeight: '800' },
  content: { paddingHorizontal: 16, paddingBottom: 28, gap: 10 },
  balanceRow: { flexDirection: 'row', gap: 6 },
  balPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  balText: { fontSize: 13, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  card: { gap: 10, shadowOpacity: 0, elevation: 0 },
  guaranteedCard: { borderColor: colors.copperAccent, borderWidth: 2 },
  crateHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  crateTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  crateSub: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: colors.textMuted },
  pityBox: {
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 5,
  },
  pityBoxHot: { backgroundColor: colors.rarityEpicBg, borderColor: colors.copperAccent },
  pityTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  pityLabel: { fontSize: 12, fontWeight: '700', color: colors.text, flex: 1 },
  pityLabelHot: { color: colors.copper, fontWeight: '800' },
  pityRemain: { fontSize: 11, fontWeight: '800', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  crateButtons: { flexDirection: 'row', gap: 8 },
  sectionHead: { fontSize: 12, fontWeight: '800', color: colors.primary, textTransform: 'uppercase' },
  sectionHint: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted },
  footnote: { fontSize: 11, lineHeight: 15, fontWeight: '600', color: colors.textMuted, textAlign: 'center' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1.2,
    borderColor: colors.border,
  },
  itemPress: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  itemRowLocked: { backgroundColor: colors.surfaceAlt },
  itemRowEquipped: { borderColor: colors.success, backgroundColor: colors.mint },
  itemThumb: {
    width: ITEM_BOX,
    height: ITEM_BOX,
    borderRadius: 12,
    borderWidth: 1.4,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  itemImg: { width: ITEM_IMG, height: ITEM_IMG },
  itemThumbFallback: { alignItems: 'center', justifyContent: 'center' },
  itemInitial: { fontSize: 18, fontWeight: '800' },
  dim: { opacity: 0.45 },
  itemTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemTitle: { fontSize: 14, fontWeight: '800', color: colors.text, flexShrink: 1 },
  rarityTag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  rarityTagText: { fontSize: 10, fontWeight: '800' },
  itemBonus: { fontSize: 12, fontWeight: '700', color: colors.success },
  itemCopies: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  equipBtn: { width: 82 },
  petSummaryVal: { fontSize: 15, fontWeight: '800', color: colors.primary },
  confirmScroll: { gap: 8, paddingBottom: 6 },
  sheetBody: { flexShrink: 1 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetFooter: { gap: 6, paddingTop: 8 },
  processingText: { fontSize: 12, fontWeight: '700', color: colors.textMuted, textAlign: 'center' },
  noKeyHint: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.copper },
  unresolvedBox: {
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.error,
  },
  unresolvedText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.error },
  sheetTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  sheetPity: { fontSize: 12, fontWeight: '700', color: colors.textMuted, textAlign: 'center' },
  guaranteedBanner: {
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.rarityEpicBg,
    borderWidth: 1.5,
    borderColor: colors.copperAccent,
  },
  guaranteedBannerText: { fontSize: 12, fontWeight: '800', color: colors.copper, textAlign: 'center' },
  balanceSummaryBox: {
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  balSumRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balSumLabel: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  balSumVal: { fontSize: 13, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  sheetHead: { fontSize: 12, fontWeight: '800', color: colors.primary, marginTop: 4 },
  classRowWrap: { flexDirection: 'row', gap: 6 },
  classChip: {
    flex: 1,
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  classChipLabel: { fontSize: 10, fontWeight: '700', color: colors.textMuted },
  classChipVal: { fontSize: 11, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  ratesList: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rateName: { fontSize: 12, fontWeight: '800', color: colors.text },
  rateDup: { fontSize: 10, fontWeight: '600', color: colors.textMuted },
  ratePct: { fontSize: 12, fontWeight: '800', color: colors.primary, fontVariant: ['tabular-nums'] },
  ratePctZero: { color: colors.disabledText },
  dupRuleText: { fontSize: 11, lineHeight: 15, fontWeight: '600', color: colors.textMuted },
  blockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.error,
  },
  blockedText: { fontSize: 12, fontWeight: '700', color: colors.error, flex: 1 },
  errorText: { fontSize: 12, fontWeight: '700', color: colors.error, textAlign: 'center' },
  sheetActions: { gap: 8, marginTop: 4, width: '100%' },
  resultWrap: { alignItems: 'center', gap: 8 },
  resultOutcome: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.success, textAlign: 'center' },
});
