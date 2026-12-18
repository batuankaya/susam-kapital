import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useGameStore } from '../store/useGameStore';
import { formatCurrency, formatDuration } from '../engine/format';
import { analytics } from '../services/analytics';
import {
  claimOfflineDurable,
  hasUnsettledOfflineClaim,
  trackAdOfferShown,
  watchAdForOfflineDoubleDetailed,
} from '../services/rewardFlow';
import { ClockIcon, CoinIcon } from './Icons';
import { colors, radius } from './theme';
import { Button, haptic, Sheet } from './ui';

type OfflineSummary = NonNullable<ReturnType<typeof useGameStore.getState>['pendingOffline']>;

export function OfflineModal() {
  const stored = useGameStore((s) => s.pendingOffline);
  const removeAds = useGameStore((s) => s.removeAds);
  const [busy, setBusy] = useState(false);
  // A claim whose write failed is already out of the store; keep its window to retry the SAME id.
  const [held, setHeld] = useState<OfflineSummary | null>(null);
  const [adNotice, setAdNotice] = useState<{ claimId: string; text: string; isError: boolean } | null>(null);
  const claimedRef = useRef<string | null>(null);
  const adInFlightRef = useRef(false);
  const summary = stored ?? held;

  // One impression per claim (the claim persists across restarts, the event per showing).
  useEffect(() => {
    if (!stored) return;
    analytics.track('offline_modal_shown', {
      claim_id: stored.claimId,
      elapsed_sec: Math.round(stored.elapsedSec),
      credited_sec: Math.round(stored.creditedSec),
      cap_sec: stored.capSec,
      base_cash: stored.baseEarned,
      capped: stored.wasCapped,
    });
    if (stored.adDoubledAvailable) trackAdOfferShown('offline_x2', 'offline_modal', false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored?.claimId]);

  if (!summary) return null;
  const unsettled = hasUnsettledOfflineClaim(summary.claimId) || held !== null;

  // `offline_claimed` is recorded once by the engine outbox through the durable claim; never track it here.
  const confirmClaim = (awarded: number) => {
    claimedRef.current = summary.claimId;
    setHeld(null);
    setAdNotice(null);
    haptic('success');
    AccessibilityInfo.announceForAccessibility(
      `Çevrimdışı kazanç kasaya eklendi: ${Math.floor(awarded).toLocaleString('tr-TR')} Türk Lirası.`,
    );
  };

  const holdForRetry = () => {
    setHeld(summary);
    setAdNotice({
      claimId: summary.claimId,
      text: 'Kaydı doğrulayamadık. Tekrar dene.',
      isError: true,
    });
  };

  const collect = async () => {
    if (adInFlightRef.current || busy || claimedRef.current === summary.claimId) return;
    adInFlightRef.current = true;
    setBusy(true);
    try {
      const res = await claimOfflineDurable(false, summary.claimId, 'offline_modal');
      if (res.ok) confirmClaim(res.awardedCash);
      else if (res.reason === 'busy' || res.reason === 'already_claimed_or_missing') return;
      else holdForRetry();
    } finally {
      adInFlightRef.current = false;
      setBusy(false);
    }
  };

  const watch = async () => {
    if (adInFlightRef.current || busy || claimedRef.current === summary.claimId) return;
    adInFlightRef.current = true;
    setBusy(true);
    setAdNotice(null);
    try {
      const outcome = await watchAdForOfflineDoubleDetailed('offline_modal', summary.claimId);
      if (outcome.status === 'granted') {
        confirmClaim(outcome.reward.cashAwarded ?? 0);
      } else if (outcome.status === 'failed' && outcome.reason === 'save_failed') {
        holdForRetry();
      } else if (outcome.status === 'cancelled') {
        // User cancel: never label as connection error; base claim remains primary.
        setAdNotice({
          claimId: summary.claimId,
          text: 'Reklam tamamlanmadı. Temel kazancını hemen toplayabilir veya tekrar deneyebilirsin.',
          isError: false,
        });
      } else if (outcome.status === 'unavailable' || outcome.status === 'failed') {
        setAdNotice({
          claimId: summary.claimId,
          text: 'Reklam açılamadı. Temel kazancını hemen toplayabilir veya tekrar deneyebilirsin.',
          isError: true,
        });
      }
    } finally {
      adInFlightRef.current = false;
      setBusy(false);
    }
  };

  const bonusTotal = summary.baseEarned + summary.adBonusCash;
  const hasNotice = adNotice !== null && adNotice.claimId === summary.claimId;

  return (
    // Reklam sürerken pencere gizlenir: reklam kökte düz görünümdür, iki yerel Modal aynı anda olmaz (95 #8).
    // İptal/hatada busy düşer, pencere asıl alacak ve "Topla" ile geri gelir.
    <Sheet visible={!busy} onClose={() => void collect()} dismissable={!busy}>
      <View style={styles.iconWrap}>
        <CoinIcon size={34} />
      </View>
      <Text style={styles.title}>Sen yokken dükkânlar çalıştı</Text>

      <View style={styles.metaRow}>
        <ClockIcon size={14} color={colors.textMuted} />
        <Text style={styles.sub}>
          {formatDuration(summary.elapsedSec)} uzaktaydın · {formatDuration(summary.creditedSec)} / {formatDuration(summary.capSec)} tavan
        </Text>
      </View>

      <View style={styles.amountBox}>
        <Text style={styles.amountLabel}>Net kazanç</Text>
        <Text
          style={styles.amount}
          accessibilityLabel={`Net kazanç ${formatCurrency(summary.baseEarned)}`}
        >
          {formatCurrency(summary.baseEarned)}
        </Text>
      </View>

      {summary.wasCapped ? (
        <Text style={styles.capHint}>
          Kasa {formatDuration(summary.capSec)} sınırına ulaştı. Kapasiteyi Dükkân&apos;dan büyütebilirsin.
        </Text>
      ) : null}

      {hasNotice ? (
        <Text style={[styles.notice, adNotice.isError && styles.noticeError]}>{adNotice.text}</Text>
      ) : null}

      {/* Primary: "Topla · tutar" (48 pt); Secondary: bonus total + ad condition (48 pt) per 51 + 66 §3.3/§3.4 */}
      <View style={styles.actions}>
        <Button
          noHaptic
          variant="primary"
          label={
            unsettled
              ? `Tekrar dene · ${formatCurrency(summary.baseEarned)}`
              : `Topla · ${formatCurrency(summary.baseEarned)}`
          }
          disabled={busy}
          onPress={() => void collect()}
        />
        {summary.adDoubledAvailable && !unsettled ? (
          <Button
            noHaptic
            variant="affordable"
            showArrow
            label={
              hasNotice && adNotice.isError
                ? `Tekrar dene · ${formatCurrency(bonusTotal)}`
                : removeAds
                  ? `Bonuslu al · ${formatCurrency(bonusTotal)}`
                  : `Reklam izle · ${formatCurrency(bonusTotal)}`
            }
            sublabel={
              removeAds
                ? `+${formatCurrency(summary.adBonusCash)} bonus · reklamsız`
                : `Kısa reklam karşılığı +${formatCurrency(summary.adBonusCash)} bonus`
            }
            disabled={busy}
            onPress={() => void watch()}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    marginTop: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 6,
  },
  sub: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted },
  amountBox: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.mint,
    borderWidth: 1.5,
    borderColor: colors.success,
    alignItems: 'center',
  },
  amountLabel: { fontSize: 12, fontWeight: '700', color: colors.success },
  amount: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '800',
    color: colors.success,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  capHint: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  notice: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  noticeError: {
    color: colors.error,
  },
  actions: { gap: 10, marginTop: 16 },
});
