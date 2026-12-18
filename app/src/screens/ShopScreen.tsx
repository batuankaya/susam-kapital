import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { flushSave, useGameStore } from '../store/useGameStore';
import { describeBalanceChange, rootTx } from '../components/presentation';
import type { DiamondShopItemConfig, IAPProductId } from '../store/types';
import type { IAPProduct } from '../services/types';
import { DIAMOND_SHOP_ITEMS, IAP_PRODUCT_MAP } from '../config/shop';
import { canDiamondSpend } from '../engine/economy';
import { getStarterPackRemainingSec, isStarterPackActive } from '../engine/offline';
import { formatCurrency, formatDuration, formatDiamonds } from '../engine/format';
import { analytics } from '../services/analytics';
import { iapService } from '../services/mockIAP';
import { buyProduct, spendDiamondsDurable } from '../services/rewardFlow';
import { BundleTabIcon, CheckIcon, ClockIcon, DiamondIcon, LockIcon } from '../components/Icons';
import { colors, radius } from '../components/theme';
import { Badge, Button, haptic, Sheet } from '../components/ui';
import {
  buildTimeWarpConfirmViewModel,
  type TimeWarpId,
  useTur3Actions,
  useTur3Snapshot,
} from '../components/tur3Contract';

interface ShopScreenProps {
  focusDiamondsReq?: number;
  getInitialScrollY?: () => number;
  onScrollY?: (y: number) => void;
}

/** First card when Starter Pack is active (51). */
function StarterPackCard({
  unlocked,
  onOpenDetail,
  onBuy,
  busy,
}: {
  unlocked: boolean;
  onOpenDetail: () => void;
  onBuy: (id: IAPProductId) => void;
  busy: boolean;
}) {
  const left = useGameStore((s) =>
    isStarterPackActive(s, Date.now()) ? Math.ceil(getStarterPackRemainingSec(s, Date.now())) : 0,
  );
  if (left <= 0) return null;
  const p = iapService.getProduct('starter_pack') ?? IAP_PRODUCT_MAP.starter_pack;

  return (
    <View style={[styles.card, styles.starter]}>
      <View style={styles.starterHead}>
        <View style={styles.titleRow}>
          <BundleTabIcon size={22} active />
          <Text style={styles.title} numberOfLines={1}>
            {p.title}
          </Text>
        </View>
        <Badge text={`${formatDuration(left)} kaldı`} variant="copper" />
      </View>

      <View style={styles.packContents}>
        {p.diamonds ? (
          <View style={styles.packLine}>
            <DiamondIcon size={14} />
            <Text style={styles.packItem}>{formatDiamonds(p.diamonds)} elmas</Text>
          </View>
        ) : null}
        {p.timeWarpSec ? (
          <View style={styles.packLine}>
            <ClockIcon size={14} color={colors.primary} />
            <Text style={styles.packItem}>{formatDuration(p.timeWarpSec)} zaman atlama</Text>
          </View>
        ) : null}
        {p.boostSec ? (
          <View style={styles.packLine}>
            <CheckIcon size={14} color={colors.success} />
            <Text style={styles.packItem}>{formatDuration(p.boostSec)} ×2 gelir desteği</Text>
          </View>
        ) : null}
      </View>

      {!unlocked ? (
        <View style={styles.lockRow}>
          <LockIcon size={13} color={colors.disabledText} />
          <Text style={styles.lock}>İkinci masayı aç veya ilk kez taşın</Text>
        </View>
      ) : null}

      <View style={styles.starterActions}>
        <Button
          noHaptic
          variant={unlocked ? 'affordable' : 'locked'}
          label={`Al · ${p.priceFormatted}`}
          disabled={busy || !unlocked}
          onPress={() => onBuy('starter_pack')}
          style={{ flex: 1 }}
        />
        <Button variant="ghost" label="Ayrıntı" onPress={onOpenDetail} style={{ width: 92 }} />
      </View>
    </View>
  );
}

/** 96 pt card: content and local price aligned on the same row (51). */
function IapRow({
  product,
  owned,
  busy,
  onBuy,
}: {
  product: IAPProduct;
  owned: boolean;
  busy: boolean;
  onBuy: (id: IAPProductId) => void;
}) {
  return (
    <View style={styles.rowCard}>
      <View style={styles.iconBox}>
        {product.removesAds ? (
          <CheckIcon size={22} color={colors.primary} />
        ) : (
          <DiamondIcon size={22} />
        )}
      </View>
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text style={styles.title} numberOfLines={1}>
            {product.title}
          </Text>
          {product.badge ? <Badge text={product.badge} /> : null}
        </View>
        <Text style={styles.desc} numberOfLines={2}>
          {product.description}
        </Text>
      </View>
      {owned ? (
        <Button
          noHaptic
          variant="completed"
          label="Alındı"
          onPress={() => {}}
          style={styles.priceBtn}
          accessibilityLabel={`${product.title} alındı`}
        />
      ) : (
        <Button
          noHaptic
          variant="primary"
          label="Al"
          sublabel={product.priceFormatted}
          disabled={busy}
          onPress={() => onBuy(product.id)}
          style={styles.priceBtn}
          accessibilityLabel={`${product.title}, ${product.priceFormatted}`}
        />
      )}
    </View>
  );
}
function PermanentDiamondRow({ item }: { item: DiamondShopItemConfig }) {
  const v = useGameStore(
    useShallow((s) => {
      const check = canDiamondSpend(s, item.id);
      return {
        diamonds: s.diamonds,
        can: check.ok,
        reason: check.reason ?? null,
        count:
          item.id === 'permanent_x2'
            ? s.permanentX2
              ? 1
              : 0
            : item.id === 'offline_cap_plus_2h'
              ? s.diamondOfflineCapUpgrades
              : 0,
      };
    }),
  );
  const max = item.maxPurchases;
  const soldOut = max !== undefined && v.count >= max;
  const capMaxed = v.reason === 'cap_already_max';
  const canAfford = v.diamonds >= item.costDiamonds;
  const missing = Math.max(0, item.costDiamonds - v.diamonds);

  const buy = async () => {
    // Başarı yalnız flushSave sonrası (services/rewardFlow tek uçuş kilidi + analitik).
    const before = useGameStore.getState().diamonds;
    const r = await spendDiamondsDurable(item.id);
    if (r.ok) {
      haptic('success');
      const after = useGameStore.getState().diamonds;
      AccessibilityInfo.announceForAccessibility(
        `${item.title} alındı. Elmas ${describeBalanceChange(before, after, 'diamond')}.`,
      );
    } else if (r.result?.success && r.reason) {
      // Mutasyon yapıldı ama yazma doğrulanamadı: tekrar harcama değil, yalnız yazmayı doğrula.
      rootTx.report({
        id: `diamond_${item.id}`,
        kind: 'diamond',
        status: 'unknown',
        reason: r.reason,
        retry: async () => {
          const again = await flushSave();
          return again.ok
            ? { status: 'verified' as const }
            : { status: 'unknown' as const, reason: again.error ?? 'save_failed' };
        },
      });
    }
  };

  return (
    <View style={[styles.rowCard, capMaxed && styles.rowLocked]}>
      <View style={styles.iconBox}>
        <DiamondIcon size={22} />
      </View>
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text style={styles.title} numberOfLines={1}>
            {item.title}
          </Text>
          {max !== undefined && max > 1 ? <Badge text={`${v.count}/${max}`} /> : null}
        </View>
        <Text style={styles.desc} numberOfLines={2}>
          {item.description}
        </Text>
        {capMaxed ? <Text style={styles.lock}>Kasa en yüksek kapasitede (8 saat)</Text> : null}
      </View>
      {soldOut ? (
        <Button
          noHaptic
          variant="completed"
          label="Alındı"
          onPress={() => {}}
          style={styles.priceBtn}
        />
      ) : capMaxed ? (
        <Button
          noHaptic
          variant="locked"
          label="Tavan dolu"
          sublabel={`${formatDiamonds(item.costDiamonds)} elmas`}
          onPress={() => {}}
          style={styles.priceBtn}
        />
      ) : canAfford && v.can ? (
        <Button
          noHaptic
          variant="diamond"
          label="Al"
          sublabel={`${formatDiamonds(item.costDiamonds)} elmas`}
          onPress={buy}
          style={styles.priceBtn}
          accessibilityLabel={`${item.title}, ${formatDiamonds(item.costDiamonds)} elmas`}
        />
      ) : (
        <Button
          noHaptic
          disabled
          label={`Al · ${formatDiamonds(item.costDiamonds)} elmas`}
          sublabel={`${formatDiamonds(missing)} eksik`}
          onPress={() => {}}
          style={styles.priceBtn}
        />
      )}
    </View>
  );
}

export function ShopScreen({ focusDiamondsReq = 0, getInitialScrollY, onScrollY }: ShopScreenProps) {
  const snap = useTur3Snapshot();
  const actions = useTur3Actions();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const diamondsSectionYRef = useRef<number | null>(null);
  const lastHandledReqRef = useRef(0);
  const warpInFlightRef = useRef(false);

  const { removeAds, purchased } = useGameStore(
    useShallow((s) => ({
      removeAds: s.removeAds,
      purchased: s.purchasedProducts,
    })),
  );
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState<readonly IAPProduct[]>(() => iapService.products);
  const [packDetailOpen, setPackDetailOpen] = useState(false);
  const [confirmWarpId, setConfirmWarpId] = useState<TimeWarpId | null>(null);
  const [warpNotice, setWarpNotice] = useState<string | null>(null);

  useEffect(() => {
    analytics.track('screen_view', { screen: 'shop' });
  }, []);

  useEffect(() => {
    const wantsDiamonds = focusDiamondsReq > 0 && focusDiamondsReq !== lastHandledReqRef.current;
    if (wantsDiamonds) {
      lastHandledReqRef.current = focusDiamondsReq;
      const timer = setTimeout(() => {
        const targetY = diamondsSectionYRef.current;
        if (targetY !== null) {
          scrollRef.current?.scrollTo({ y: Math.max(0, targetY - 8), animated: true });
        } else {
          scrollRef.current?.scrollToEnd({ animated: true });
        }
      }, 80);
      return () => clearTimeout(timer);
    }
    const savedY = getInitialScrollY?.() ?? 0;
    if (savedY > 0) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: savedY, animated: false });
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusDiamondsReq]);

  const reloadProducts = () => {
    setProducts([...iapService.products]);
  };

  const onBuy = async (id: IAPProductId) => {
    if (busy) return;
    setBusy(true);
    try {
      if (await buyProduct(id, 'shop')) {
        haptic('success');
        const p = iapService.getProduct(id) ?? IAP_PRODUCT_MAP[id];
        AccessibilityInfo.announceForAccessibility(`${p.title} satın alındı.`);
        setPackDetailOpen(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const warpConfirmVm = confirmWarpId ? buildTimeWarpConfirmViewModel(snap, confirmWarpId) : null;

  const onConfirmTimeWarp = async () => {
    if (!confirmWarpId || !warpConfirmVm || warpInFlightRef.current || busy) return;
    if (!warpConfirmVm.canConfirm) {
      setWarpNotice(warpConfirmVm.blockedReason ?? 'İşlem şu an yapılamıyor.');
      return;
    }
    warpInFlightRef.current = true;
    setBusy(true);
    setWarpNotice(null);
    try {
      const res = await actions.buyTimeWarp(confirmWarpId);
      if (res.ok) {
        haptic('success');
        AccessibilityInfo.announceForAccessibility(
          `${warpConfirmVm.config.title} alındı: ${formatCurrency(res.cashAwarded ?? warpConfirmVm.previewCash)}.`,
        );
        setConfirmWarpId(null);
      } else {
        setWarpNotice('Durum değişti veya elmas yetersiz; güncel fiyatla tekrar dene.');
      }
    } finally {
      warpInFlightRef.current = false;
      setBusy(false);
    }
  };

  const isOwned = (p: IAPProduct) =>
    p.oneTime && ((purchased[p.id] ?? 0) > 0 || (p.id === 'remove_ads' && removeAds));

  const starterProduct = iapService.getProduct('starter_pack') ?? IAP_PRODUCT_MAP.starter_pack;
  const starterLeft = useGameStore((s) =>
    isStarterPackActive(s, Date.now()) ? Math.ceil(getStarterPackRemainingSec(s, Date.now())) : 0,
  );
  const timeWarpUnlocked =
    snap.timeWarpUnlocked || snap.tablesUnlocked >= 2 || snap.totalMoves >= 1;
  const catalog = products.filter((p) => p.id !== 'starter_pack');
  const permanentDiamondItems = DIAMOND_SHOP_ITEMS.filter((i) => i.id !== 'time_warp_1h');

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        onScroll={(e) => onScrollY?.(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={64}
      >
        <View style={styles.balanceBar}>
          <DiamondIcon size={20} />
          <Text style={styles.balance} accessibilityLabel={`${formatDiamonds(snap.diamonds, true)} elmas`}>
            {formatDiamonds(snap.diamonds, false)} elmas
          </Text>
        </View>

        <StarterPackCard
          unlocked={timeWarpUnlocked}
          onOpenDetail={() => setPackDetailOpen(true)}
          onBuy={(id) => void onBuy(id)}
          busy={busy}
        />

        {/* Permanent Diamond Upgrades (Kalıcı ×2 and Çevrimdışı Kasa +2 Saat) */}
        <Text style={styles.section}>Kalıcı yükseltmeler</Text>
        {permanentDiamondItems.map((item) => (
          <PermanentDiamondRow key={item.id} item={item} />
        ))}

        <Text
          style={styles.section}
          onLayout={(e) => {
            diamondsSectionYRef.current = e.nativeEvent.layout.y;
          }}
        >
          Elmas ve paketler
        </Text>
        {catalog.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.desc}>Ürünler yüklenemedi.</Text>
            <Button variant="ghost" compact label="Tekrar dene" onPress={reloadProducts} />
          </View>
        ) : (
          catalog.map((p) => (
            <IapRow
              key={p.id}
              product={p}
              owned={isOwned(p)}
              busy={busy}
              onBuy={(id) => void onBuy(id)}
            />
          ))
        )}
        <Text style={styles.footnote}>Tüm ödemeler test işlemidir, gerçek para alınmaz.</Text>
      </ScrollView>

      {/* Time Warp Confirmation Sheet (73 §3: amount, price, balance, remaining, live repricing) */}
      <Sheet
        visible={warpConfirmVm !== null}
        onClose={() => setConfirmWarpId(null)}
        dismissable={!busy}
      >
        {warpConfirmVm ? (
          <>
            <Text style={styles.sheetTitle}>{warpConfirmVm.config.title}</Text>
            <Text style={styles.sheetSub}>
              Yalnızca nakit verir. Saati, çevrimdışı alacağı, görev teslim sayısını, teklif süresini ve kasa sonuçlarını ilerletmez.
            </Text>
            <View style={styles.warpBox}>
              <Text style={styles.warpLabel}>Alınacak nakit (kalıcı R)</Text>
              <Text style={styles.warpAmount}>+{formatCurrency(warpConfirmVm.previewCash)}</Text>
            </View>
            <View style={styles.balRow}>
              <Text style={styles.balLabel}>Fiyat</Text>
              <Text style={styles.balVal}>
                {formatDiamonds(warpConfirmVm.config.costDiamonds, true)} Elmas
              </Text>
            </View>
            <View style={styles.balRow}>
              <Text style={styles.balLabel}>Mevcut → Kalan elmas</Text>
              <Text style={styles.balVal}>
                {formatDiamonds(warpConfirmVm.currentDiamonds, true)} →{' '}
                {formatDiamonds(warpConfirmVm.remainingDiamonds, true)}
              </Text>
            </View>
            {warpConfirmVm.blockedReason ? (
              <Text style={styles.errorText}>{warpConfirmVm.blockedReason}</Text>
            ) : null}
            {warpNotice ? <Text style={styles.errorText}>{warpNotice}</Text> : null}
            <View style={styles.sheetActions}>
              <Button
                noHaptic
                variant="diamond"
                disabled={busy || !warpConfirmVm.canConfirm}
                label={`Onayla · ${formatDiamonds(warpConfirmVm.config.costDiamonds, true)} Elmas`}
                onPress={() => void onConfirmTimeWarp()}
              />
              <Button
                variant="ghost"
                disabled={busy}
                label="Vazgeç"
                onPress={() => setConfirmWarpId(null)}
              />
            </View>
          </>
        ) : null}
      </Sheet>

      {/* Starter Pack detail sheet with equal-access "Sonra" button (51) */}
      <Sheet
        visible={packDetailOpen && starterLeft > 0}
        onClose={() => setPackDetailOpen(false)}
        dismissable={!busy}
      >
        <Text style={styles.sheetTitle}>{starterProduct.title}</Text>
        <Text style={styles.sheetTimer}>
          Kalan süre: {formatDuration(starterLeft)} · tek seferlik teklif
        </Text>
        <View style={styles.sheetList}>
          {starterProduct.diamonds ? (
            <View style={styles.packLine}>
              <DiamondIcon size={16} />
              <Text style={styles.sheetItem}>{formatDiamonds(starterProduct.diamonds)} elmas</Text>
            </View>
          ) : null}
          {starterProduct.timeWarpSec ? (
            <View style={styles.packLine}>
              <ClockIcon size={16} color={colors.primary} />
              <Text style={styles.sheetItem}>
                {formatDuration(starterProduct.timeWarpSec)} zaman atlama (anında kazanç)
              </Text>
            </View>
          ) : null}
          {starterProduct.boostSec ? (
            <View style={styles.packLine}>
              <CheckIcon size={16} color={colors.success} />
              <Text style={styles.sheetItem}>
                {formatDuration(starterProduct.boostSec)} ×2 gelir desteği
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.sheetActions}>
          <Button
            noHaptic
            variant={timeWarpUnlocked ? 'affordable' : 'locked'}
            label={`Al · ${starterProduct.priceFormatted}`}
            disabled={busy || !timeWarpUnlocked}
            onPress={() => void onBuy('starter_pack')}
          />
          <Button
            variant="ghost"
            label="Sonra"
            disabled={busy}
            onPress={() => setPackDetailOpen(false)}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  content: { padding: 16, gap: 10, paddingBottom: 28 },
  balanceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  balance: { fontSize: 18, fontWeight: '800', color: colors.diamond, fontVariant: ['tabular-nums'] },
  section: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  card: {
    gap: 8,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  starter: { borderColor: colors.gold, borderWidth: 2, backgroundColor: colors.surface },
  starterHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  packContents: { gap: 4, paddingVertical: 2 },
  packLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  packItem: { fontSize: 13, lineHeight: 17, fontWeight: '700', color: colors.text },
  starterActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  rowCard: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  rowLocked: { backgroundColor: colors.surfaceAlt },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  title: { fontSize: 15, lineHeight: 19, fontWeight: '800', color: colors.text, flexShrink: 1 },
  desc: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted },
  preview: { fontSize: 12, lineHeight: 16, fontWeight: '800', color: colors.success, fontVariant: ['tabular-nums'] },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  lock: { fontSize: 12, lineHeight: 15, fontWeight: '700', color: colors.disabledText },
  priceBtn: { width: 104 },
  emptyBox: {
    alignItems: 'center',
    gap: 8,
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  footnote: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textAlign: 'center', marginTop: 4 },
  sheetTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  sheetSub: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted, textAlign: 'center', marginTop: 4 },
  sheetTimer: { fontSize: 12, fontWeight: '700', color: colors.copper, textAlign: 'center', marginTop: 4 },
  sheetList: { marginTop: 12, gap: 8 },
  sheetItem: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: colors.text, flex: 1 },
  warpBox: {
    marginTop: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.mint,
    borderWidth: 1.5,
    borderColor: colors.success,
    alignItems: 'center',
  },
  warpLabel: { fontSize: 12, fontWeight: '700', color: colors.success },
  warpAmount: { fontSize: 22, fontWeight: '800', color: colors.success, fontVariant: ['tabular-nums'] },
  balRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  balLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  balVal: { fontSize: 13, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  errorText: { fontSize: 12, fontWeight: '700', color: colors.error, textAlign: 'center', marginTop: 6 },
  sheetActions: { gap: 8, marginTop: 14 },
});
