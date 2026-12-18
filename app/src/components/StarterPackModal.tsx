import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useGameStore } from '../store/useGameStore';
import { IAP_PRODUCT_MAP } from '../config/shop';
import { formatDuration, formatDiamonds } from '../engine/format';
import { getStarterPackRemainingSec } from '../engine/offline';
import { analytics } from '../services/analytics';
import { buyProduct } from '../services/rewardFlow';
import { BundleTabIcon, CheckIcon, ClockIcon, DiamondIcon } from './Icons';
import { colors } from './theme';
import { Button, Sheet } from './ui';

export function StarterPackModal() {
  // Never stack on top of the offline modal.
  const visible = useGameStore((s) => s.starterPack.modalVisible && !s.pendingOffline);
  const left = useGameStore((s) => getStarterPackRemainingSec(s, Date.now()));
  const dismiss = useGameStore((s) => s.dismissStarterPackModal);
  const [busy, setBusy] = useState(false);
  const product = IAP_PRODUCT_MAP.starter_pack;

  useEffect(() => {
    if (!visible) return;
    const s = useGameStore.getState();
    analytics.track('starter_pack_offered', {
      play_time_sec: Math.round(s.totalPlayTimeSec),
      stalled_sec: Math.round(s.stalledSec),
    });
  }, [visible]);

  if (!visible) return null;

  const buy = async () => {
    if (busy) return; // one open purchase at a time
    setBusy(true);
    try {
      // Dismiss only after a confirmed grant; a cancel or failed write keeps the offer retryable.
      const ok = await buyProduct('starter_pack', 'starter_modal');
      if (ok) dismiss();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible onClose={dismiss} dismissable={!busy}>
      <View style={styles.iconWrap}>
        <BundleTabIcon size={32} active />
      </View>
      <Text style={styles.title}>{product.title}</Text>
      <Text style={styles.timer}>Yalnızca {formatDuration(left)} geçerli · tek seferlik</Text>
      <View style={styles.list}>
        {product.diamonds ? (
          <View style={styles.line}>
            <DiamondIcon size={16} />
            <Text style={styles.item}>{formatDiamonds(product.diamonds)} elmas</Text>
          </View>
        ) : null}
        {product.timeWarpSec ? (
          <View style={styles.line}>
            <ClockIcon size={16} color={colors.primary} />
            <Text style={styles.item}>{formatDuration(product.timeWarpSec)} zaman atlama (anında kazanç)</Text>
          </View>
        ) : null}
        {product.boostSec ? (
          <View style={styles.line}>
            <CheckIcon size={16} color={colors.success} />
            <Text style={styles.item}>{formatDuration(product.boostSec)} ×2 gelir desteği</Text>
          </View>
        ) : null}
      </View>
      {product.badge ? <Text style={styles.badge}>{product.badge}</Text> : null}
      <View style={{ gap: 8, marginTop: 14 }}>
        <Button noHaptic variant="affordable" label={`Al · ${product.priceFormatted}`} disabled={busy} onPress={() => void buy()} />
        <Button variant="ghost" label="Sonra" disabled={busy} onPress={dismiss} />
        <Text style={styles.later}>Teklif {formatDuration(left)} boyunca Dükkân&apos;da duracak.</Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  iconWrap: { alignSelf: 'center', marginBottom: 4 },
  title: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  timer: { fontSize: 12, color: colors.copper, textAlign: 'center', fontWeight: '700', marginTop: 4 },
  list: { marginTop: 12, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  item: { fontSize: 14, lineHeight: 18, color: colors.text, fontWeight: '600', flex: 1 },
  badge: { marginTop: 10, textAlign: 'center', color: colors.success, fontWeight: '800', fontSize: 13 },
  later: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
});
