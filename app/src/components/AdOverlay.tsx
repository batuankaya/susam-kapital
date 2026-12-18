/**
 * Full-screen fake rewarded ad shown by the mock ad service (51_astra_uiux.md + 66 §3.4).
 *
 * Deliberately NOT a native `Modal`: the offer/offline windows are native Modals and iOS cannot
 * present a second one while the first is still dismissing (the lower window then lingers after the
 * ad closes). This is an ordinary absolutely positioned view at the app root, so it never competes
 * with a native window. Windows that start an ad hide themselves first (`busy`), and the overlay does
 * not depend on any fixed delay.
 * Hardware back / "Kapat" close the ad with one press and pay nothing.
 */
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { adService, watchedSec, type ActiveAd } from '../services/mockAds';
import { ClockIcon } from './Icons';
import { colors, radius } from './theme';
import { Button } from './ui';

/** Fallback texts; flows that know the real reward pass `rewardLabel` instead. */
const PLACEMENT_TEXT: Record<string, string> = {
  offline_x2: 'Dönüş kazancı bonusu',
  income_boost_x2: '10 dk ×2 gelir',
  offer_man: 'Ziyaretçi teklifi',
};

function secondsLeft(ad: ActiveAd): number {
  return Math.max(0, Math.ceil(ad.durationSec - watchedSec(ad)));
}

export function AdOverlay() {
  const [ad, setAd] = useState<ActiveAd | null>(null);
  const [left, setLeft] = useState(Number.POSITIVE_INFINITY);

  useEffect(
    () =>
      adService.subscribe((next) => {
        setAd(next);
        setLeft(next ? secondsLeft(next) : Number.POSITIVE_INFINITY);
      }),
    [],
  );

  useEffect(() => {
    if (!ad) return;
    const id = setInterval(() => setLeft(secondsLeft(ad)), 250);
    return () => clearInterval(id);
  }, [ad]);

  const adId = ad?.id ?? null;
  // Tell the flow when this ad's view has really left the screen (cleanup runs after the commit).
  useEffect(() => adService.registerOverlay(), []);
  useEffect(() => {
    if (adId === null) return;
    return () => adService.notifyClosed(adId);
  }, [adId]);
  useEffect(() => {
    if (adId === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      adService.finish(adId, false);
      return true;
    });
    return () => sub.remove();
  }, [adId]);

  if (!ad) return null;

  const done = left <= 0;
  const rewardLabel = ad.rewardLabel ?? PLACEMENT_TEXT[ad.placement] ?? '';

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <View style={styles.card}>
        <Text style={styles.tag}>TEST REKLAMI</Text>
        <View style={styles.iconCircle}>
          <ClockIcon size={28} color={colors.gold} />
        </View>
        <Text style={styles.title}>Ödüllü reklam oynatılıyor</Text>
        <Text style={styles.rewardLine}>Ödül: {rewardLabel}</Text>
        <Text style={styles.condition}>
          {done
            ? 'Süre tamamlandı. Ödülünü hemen alabilirsin.'
            : 'Ödül için sayaç bitene kadar bekle. Erken kapatırsan ödül verilmez.'}
        </Text>

        {done ? (
          <View style={styles.actions}>
            <Button
              noHaptic
              label="Ödülü al"
              variant="success"
              onPress={() => adService.finish(ad.id, true)}
            />
          </View>
        ) : (
          <>
            <Text
              style={styles.count}
              accessibilityLabel={`${Number.isFinite(left) ? left : 0} saniye kaldı`}
            >
              {Number.isFinite(left) ? `${left} sn` : ''}
            </Text>
            <View style={styles.actions}>
              <Button
                label="Kapat (ödül yok)"
                variant="ghost"
                onPress={() => adService.finish(ad.id, false)}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: '#21130D',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.sheet,
    borderWidth: 2,
    borderColor: colors.outline,
    padding: 20,
    alignItems: 'center',
  },
  tag: {
    color: colors.copper,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 10,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#2C1A12',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: { color: colors.text, fontSize: 18, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
  rewardLine: { color: colors.primary, fontSize: 14, lineHeight: 18, fontWeight: '800', marginTop: 6, textAlign: 'center' },
  condition: { color: colors.textMuted, fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 6, textAlign: 'center' },
  count: {
    color: colors.text,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '800',
    marginTop: 14,
    marginBottom: 4,
    fontVariant: ['tabular-nums'],
  },
  actions: { width: '100%', gap: 8, marginTop: 16 },
});
